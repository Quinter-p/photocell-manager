import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { canonical, keyOf, plan, validId, requireValue as check } from "./model.mjs";

// 操作回执和历史版本同时落盘。current_records 给出每条记录的最新版本。
const schema = `
CREATE TABLE master (id TEXT PRIMARY KEY) STRICT;
CREATE TABLE receipts (
  seq INTEGER PRIMARY KEY, op TEXT NOT NULL UNIQUE, fingerprint TEXT NOT NULL,
  reason TEXT, received TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE revisions (
  key TEXT NOT NULL, seq INTEGER NOT NULL REFERENCES receipts(seq),
  body TEXT NOT NULL CHECK(json_valid(body)), PRIMARY KEY(key,seq)
) STRICT;
CREATE INDEX changes_by_seq ON revisions(seq);
CREATE VIEW current_records AS
  SELECT v.key, r.op AS version, v.body FROM revisions v JOIN receipts r USING(seq)
  JOIN (SELECT key, MAX(seq) AS seq FROM revisions GROUP BY key) USING(key,seq);
CREATE VIEW power_points AS
  SELECT key, version, body->>'test' AS test_id, body->>'no' AS point_no,
         body->>'nominal' AS nominal_w, body->>'input' AS input_w,
         body->>'output' AS output_w, body->>'vmpp' AS vmpp_v,
         CASE WHEN (body->>'input') > 0 THEN round(100.0*(body->>'output')/(body->>'input'),2) END AS efficiency_pct
  FROM current_records WHERE body->>'kind'='point';
PRAGMA user_version=1;`;

// 升级旧 P0 库时保留回执、版本及主库 ID。原型快照库没有 master 表，不可直接套用。
function migrate(db) {
  const version = db.prepare("PRAGMA user_version").get().user_version;
  check([1,2].includes(version) && db.prepare("SELECT id FROM master").get()?.id, "不支持的数据库版本");
  if (version === 1) transaction(db, () => db.exec(`
    ALTER TABLE receipts ADD COLUMN actor TEXT;
    ALTER TABLE receipts ADD COLUMN device TEXT;
    CREATE VIEW cell_index AS
      SELECT c.body->>'id' AS cell_id, c.body->>'code' AS code, t.body->>'code' AS tray_code,
        t.body->>'lot' AS lot, d.body->>'pos' AS position, p.body->>'batch' AS batch_id,
        c.body->>'$.model."基板型号"' AS board_model,
        a.key IS NOT NULL AS assembled
      FROM current_records c
      JOIN current_records d ON d.key='die:'||(c.body->>'die')
      JOIN current_records t ON t.key='tray:'||(d.body->>'tray')
      JOIN current_records p ON p.key='pick:'||(d.body->>'id')
      LEFT JOIN current_records a ON a.key='assembly:'||(c.body->>'id')
      WHERE c.body->>'kind'='cell';
    CREATE VIEW test_index AS
      SELECT t.body->>'id' AS test_id,t.body->>'cell' AS cell_id,t.body->>'visit' AS visit,
        t.body->>'stage' AS stage, f.key IS NOT NULL AS finished,
        COALESCE(s.body->>'voided',0) AS voided
      FROM current_records t
      LEFT JOIN current_records f ON f.key='finish:'||(t.body->>'id')
      LEFT JOIN current_records s ON s.key='testStatus:'||(t.body->>'id')
      WHERE t.body->>'kind'='test';
    PRAGMA user_version=2;`));
}

function transaction(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function openMaster(path) {
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000");
    if (!db.prepare("SELECT name FROM sqlite_master WHERE type='table'").get()) {
      transaction(db, () => {
        db.exec(schema);
        db.prepare("INSERT INTO master VALUES (?)").run(randomUUID());
      });
    }
    migrate(db);
    const id = db.prepare("SELECT id FROM master").get().id;
    db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL");
    const lookup = db.prepare("SELECT * FROM receipts WHERE op=?");
    const current = db.prepare("SELECT * FROM current_records");
    const revision = db.prepare("INSERT INTO revisions VALUES (?,?,?)");
    const insert = db.prepare("INSERT INTO receipts(op,fingerprint,reason,actor,device) VALUES (?,?,?,?,?)");
    const last = db.prepare("SELECT seq,op FROM receipts ORDER BY seq DESC LIMIT 1");

    function apply(op) {
      check(validId(op?.id), "操作 ID 无效");
      const hash = createHash("sha256").update(canonical(op)).digest("hex");
      return transaction(db, () => {
        const prior = lookup.get(op.id);
        if (prior) {
          check(prior.fingerprint === hash, "同一操作 ID 携带不同内容");
          return {seq:prior.seq, duplicate:true};
        }
        const state = new Map(current.all().map(v => [v.key,{row:JSON.parse(v.body),version:v.version}]));
        const {delta} = plan(state, op);
        check([op.reason,op.actor,op.device].every(s=>s==null || (typeof s==="string" && s.length<=500)), "操作信息异常");
        const seq = insert.run(op.id,hash,op.reason ?? null,op.actor ?? null,op.device ?? null).lastInsertRowid;
        for (const {row} of delta) revision.run(keyOf(row),seq,JSON.stringify(row));
        return {seq, changed:delta.length};
      });
    }

    // 游标同时包含最后一次操作标识，恢复旧备份或换库时避免静默跳过记录。
    function verify(cursor) {
      if (!cursor) return;
      check(cursor.master === id && (cursor.seq === 0 ||
        lookup.get(cursor.op)?.seq === cursor.seq), "主库或历史已变化，请先导出本机备份并核对");
    }
    function read(cursor) {
      verify(cursor);
      const end = last.get() || {seq:0,op:null};
      const rows = db.prepare(`SELECT c.body,c.version FROM current_records c
        JOIN receipts r ON r.op=c.version WHERE r.seq>? AND r.seq<=? ORDER BY r.seq,c.key`)
        .all(cursor?.seq ?? 0,end.seq).map(x => ({row:JSON.parse(x.body),version:x.version}));
      const seen = db.prepare("SELECT op FROM receipts WHERE seq>? AND seq<=?")
        .all(cursor?.seq ?? 0,end.seq).map(r=>r.op);
      return {cursor:{master:id,...end},rows,seen};
    }
    function query({kind,term="",cellId,key}) {
      if (kind==="cells") return db.prepare(`SELECT * FROM cell_index
        WHERE instr(code,?) OR instr(tray_code,?) OR instr(lot,?) OR batch_id=? ORDER BY code`).all(term,term,term,term);
      if (kind==="tests") return db.prepare(`SELECT t.*,p.*,v.body->>'drive' AS drive_a,
        h.body->>'$.laser."标定版本"' AS calibration FROM test_index t
        LEFT JOIN power_points p USING(test_id)
        LEFT JOIN current_records v ON v.key=p.key JOIN current_records h ON h.key='test:'||t.test_id WHERE cell_id=? ORDER BY visit,point_no`).all(cellId);
      if (kind==="history") return db.prepare(`SELECT r.seq,r.received,r.actor,r.device,r.reason,v.body
        FROM revisions v JOIN receipts r USING(seq) WHERE v.key=? ORDER BY seq DESC`).all(key)
        .map(({body,...meta})=>({...meta,row:JSON.parse(body)}));
      throw Error("未知查询");
    }
    return {db,apply,read,query,verify,close:()=>db.close()};
  } catch (e) {
    db.close();
    throw e;
  }
}
