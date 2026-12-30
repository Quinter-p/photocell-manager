import { DatabaseSync } from "node:sqlite";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultDB } from "./server.mjs";

// 使用独立只读连接读取一致快照，包括 WAL 中已提交的数据。目标文件必须不存在。
export function snapshot(source, target) {
  const db = new DatabaseSync(source,{readOnly:true});
  try {
    db.exec("BEGIN");
    if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
        db.prepare("PRAGMA foreign_key_check").get() || !db.prepare("SELECT id FROM master").get()?.id ||
        ![1,2].includes(db.prepare("PRAGMA user_version").get().user_version))
      throw Error("主库校验失败");
    db.prepare("SELECT * FROM current_records LIMIT 1").get();
    const bytes = db.serialize();
    mkdirSync(dirname(target),{recursive:true});
    writeFileSync(target,bytes,{flag:"wx",mode:0o600});
  } finally { db.close(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , action, file, dest] = process.argv;
  if (action === "backup" && file) snapshot(defaultDB,file);
  else if (action === "restore" && file && dest) snapshot(file,dest);
  else throw Error("用法 backup 新备份路径 或 restore 备份路径 新库路径");
  console.log("快照已写入", action === "backup" ? file : dest);
}
