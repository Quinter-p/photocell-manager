"""将本机交接文件转换为独立 SQLite 快照。只创建新文件，不更新已有库。"""
import argparse
import json
import sqlite3
from pathlib import Path


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def insert_tray(db, payload):
    if payload["format"] != "photocell-tray-1" or not payload["tray"]["date"]:
        raise ValueError("只接受本地版非演示盘交接文件")
    t = payload["tray"]
    tid = t["traceId"]
    month = t["code"].split("-")[1]
    lot = encode([month, t["lot"] or tid])
    layout = {k: t[k] for k in ("rows", "cols", "omit", "date", "lot")}
    db.execute("INSERT INTO lot VALUES (?,?) ON CONFLICT(id) DO NOTHING", (lot, month))
    db.execute("INSERT INTO tray VALUES (?,?,?,?,?)", (tid, t["code"], t["name"], lot, encode(layout)))
    serials = {a["id"]: a["serial"] for a in t["allocations"]}
    for a in t["allocations"]:
        serial = a["serial"]
        db.execute("INSERT INTO allocation VALUES (?,?,?,?,?,?)",
                   (a["id"], tid, serial, a["material"], a["at"], a.get("reason")))
    for s in t["items"]:
        x = s.get("trace", {})
        die = s["dieId"]
        if x and x["id"] != die:
            raise ValueError("裸片 ID 不一致")
        db.execute("INSERT INTO die VALUES (?,?,?)", (die, tid, s["pos"]))
        for c in x.get("checks", []):
            db.execute("INSERT INTO screening VALUES (?,?,?,?,?,?,?)",
                       (c["id"], die, c["at"], c["light"], c["voc"], c["result"], c["note"]))
        if "batch" in x:
            b = x["batch"]
            db.execute("INSERT INTO packaging_batch VALUES (?,?,?) ON CONFLICT(id) DO NOTHING",
                       (b["id"], b["no"], b["name"]))
            row = db.execute("SELECT batch_no,name FROM packaging_batch WHERE id=?", (b["id"],)).fetchone()
            if row != (s["batch"], b["name"]) or b["no"] != s["batch"]:
                raise ValueError("跨盘取片批次不一致")
            allocation = x.get("allocation") or x.get("cell", {}).get("allocation")
            serial = serials.get(allocation)
            if not serial or s["n"] != serial or s["id"] not in (
                f"{b['no']}-{serial:02d}", f"{b['no']:02d}-{serial:02d}"
            ):
                raise ValueError("基板流水与片号不一致或缺少取片所用的基板，请核对原记录")
            db.execute("INSERT INTO pick VALUES (?,?,?,?,?)",
                       (die, b["id"], allocation, x["pickedAt"], x.get("loss", {}).get("reason")))
        elif s["n"] is not None or s["id"] != s["pos"]:
            raise ValueError("旧档案已有片号但缺少选板记录，请先核实来源")
        if "cell" not in x:
            if x.get("tests") or x.get("assembly"):
                raise ValueError("测试缺少绑定")
            continue
        cell = x["cell"]
        cid = cell["id"]
        db.execute("INSERT INTO cell VALUES (?,?,?,?,?,?,?)",
                   (cid, die, cell["allocation"], cell["code"], cell["board"]["基板型号"],
                    cell["at"], encode(cell["board"])))
        if "assembly" in x:
            a = x["assembly"]
            db.execute("INSERT INTO assembly VALUES (?,?,?,?)",
                       (cid, a["at"], a["cooler"]["散热结构型号"], encode(a["cooler"])))
        for m in x["tests"]:
            laser = m["laser"]
            db.execute("INSERT INTO measurement VALUES (?,?,?,?,?,?,?,?)",
                       (m["id"], cid, m["visit"], m["stage"], m["at"], laser["激光器编号"],
                        laser["波长 (nm)"], encode(laser)))
            if not m["points"]:
                raise ValueError("测试缺少测点")
            for number, point in enumerate(m["points"], 1):
                db.execute("INSERT INTO power_point VALUES (?,?,?,?,?,?,?,?,?)",
                           (m["id"], number, point["nominal"], point["input"], point["output"],
                            point["drive"], point["voc"], point["vmpp"], point["impp"]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("files", nargs="+", type=Path)
    args = parser.parse_args()
    db = sqlite3.connect(":memory:")
    try:
        db.executescript(Path(__file__).with_name("trace.sql").read_text("utf-8"))
        with db:
            for path in args.files:
                insert_tray(db, json.loads(path.read_text("utf-8-sig")))
        if db.execute("PRAGMA foreign_key_check").fetchall():
            raise ValueError("外键检查失败")
        content = db.serialize()
        with args.output.open("xb") as output:
            output.write(content)
        print("导入成功", len(args.files), "盘，实物", db.execute("SELECT count(*) FROM cell").fetchone()[0], "片")
    finally:
        db.close()


if __name__ == "__main__":
    main()
