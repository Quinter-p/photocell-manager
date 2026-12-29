"""在空白 SQLite 内存库复核示例和冲突。运行 python db/test_trace.py。"""
import sqlite3
from pathlib import Path

root = Path(__file__).parent
db = sqlite3.connect(":memory:")
for name in ("trace.sql", "example.sql"):
    db.executescript((root / name).read_text("utf-8"))
assert db.execute("PRAGMA foreign_key_check").fetchall() == []
assert db.execute("SELECT count(*) FROM tray_labels WHERE display_code='1-01' AND batch_id='B1'").fetchone() == (2,)
assert db.execute("SELECT suggested_seq,serial FROM tray_next JOIN next_serial USING(tray_id) ORDER BY tray_id").fetchall() == [
    (5, 5), (2, 2), (1, 1), (1, 1)]
assert db.execute("SELECT display_code,board_code FROM tray_labels WHERE die_id='D3'").fetchone() == (
    "1-04", "PC-2612-01-Al-004")
assert db.execute("SELECT display_code,board_code FROM tray_labels WHERE die_id='D6'").fetchone() == (None, None)
assert db.execute("SELECT efficiency_percent FROM efficiencies ORDER BY point_no").fetchall() == [
    (37.19,), (None,), (None,), (0,)]
assert db.execute("SELECT cell_id,count(*) FROM measurement GROUP BY cell_id ORDER BY cell_id").fetchall() == [
    ("C1", 2), ("C2", 1)]
db.execute("INSERT INTO allocation VALUES ('X','T1',5,'Cu','now',NULL)")
db.execute("INSERT INTO allocation VALUES ('Y','T2',2,'Al','now',NULL)")
db.execute("INSERT INTO allocation VALUES ('Z','T1',6,'Cer','now','void')")
assert db.execute("SELECT serial FROM next_serial WHERE tray_id='T1'").fetchone() == (7,)
invalid = [
    "INSERT INTO tray VALUES('T9','TR-2612-01','test','L1','{}')",
    "INSERT INTO tray VALUES('T9','TR-2613-09','test','L1','{}')",
    "INSERT INTO die VALUES('D9','T1','A0')",
    "INSERT INTO die VALUES('D9','T1','e4')",
    "INSERT INTO die VALUES('D9','T1','E4')",
    "INSERT INTO pick VALUES('D1','B2','X','now',NULL)",
    "INSERT INTO pick VALUES('D6','B2','N4','now',NULL)",
    "INSERT INTO pick VALUES('D6','B2','Y','now',NULL)",
    "INSERT INTO pick VALUES('D6','B2','Z','now',NULL)",
    "INSERT INTO cell VALUES ('C9','D3','X','PC-2612-01-Cu-005','M','now','{}')",
    "UPDATE packaging_batch SET batch_no=9 WHERE id='B1'",
    "DELETE FROM pick WHERE die_id='D3'",
    "INSERT INTO allocation VALUES ('NX','T1',1,'Cer','now',NULL)",
    "INSERT INTO cell VALUES ('C9','D3','X','PC-2612-01-Al-004','M','now','{}')",
    "INSERT INTO cell VALUES ('C9','D3','Y','PC-2612-02-Al-002','M','now','{}')",
    "INSERT INTO cell VALUES ('C9','D3','Z','PC-2612-01-Cer-006','M','now','{}')",
    "INSERT INTO cell VALUES ('C9','D6','X','PC-2612-01-Cu-005','M','now','{}')",
    "INSERT INTO cell VALUES ('C9','D1','X','PC-2612-01-Cu-005','M','now','{}')",
    "INSERT INTO measurement VALUES ('M9','C3',1,'assembled','now','A',1550,'{}')",
    "INSERT INTO measurement VALUES ('M9','C1',2.5,'assembled','now','A',1550,'{}')",
    "INSERT INTO measurement VALUES ('M9','C1',5,'assembled','now','A',1550,'{}')",
    "INSERT INTO measurement VALUES ('M9','C1',3,'welded','now','A',1550,'{}')",
    "INSERT INTO power_point VALUES ('M1',5,10,'abc',0,NULL,NULL,NULL,NULL)",
    "INSERT INTO power_point VALUES ('M1',-1,10,10,0,NULL,NULL,NULL,NULL)",
    "UPDATE cell SET internal_code='bad' WHERE id='C1'",
    "DELETE FROM allocation WHERE id='Z'",
]
for sql in invalid:
    try:
        db.execute(sql)
    except sqlite3.IntegrityError:
        continue
    raise AssertionError(sql)
db.execute("INSERT INTO pick VALUES('D6','B2','X','now',NULL)")
assert db.execute("SELECT display_code FROM tray_labels WHERE die_id='D6'").fetchone() == ("2-05",)
print("PASS: valid examples and", len(invalid), "rejected conflicts")
db.close()
