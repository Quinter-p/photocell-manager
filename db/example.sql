-- 虚构示例。先登记六个格位。D6 暂未选板，只有格位，没有片号。
BEGIN;
INSERT INTO lot VALUES ('L1','2612'),('L2','2612'),('L3','2701');
INSERT INTO tray VALUES
 ('T1','TR-2612-01','第一盘','L1','{}'), ('T2','TR-2612-02','第二盘','L1','{}'),
 ('T3','TR-2612-03','同月另一来料','L2','{}'), ('T4','TR-2701-01','次月第一盘','L3','{}');
INSERT INTO die VALUES
 ('D1','T1','E4'),('D2','T2','F3'),('D3','T1','D2'),
 ('D4','T1','E5'),('D5','T1','D1'),('D6','T1','A4');
INSERT INTO packaging_batch VALUES ('B1',1,'第一炉'),('B2',2,'第二炉');
INSERT INTO allocation VALUES
 ('N1','T1',1,'Al','2026-12-26T08:00',NULL), ('N2','T1',2,'Al','2026-12-26T08:00',NULL),
 ('N3','T1',3,'Cer','2026-12-26T08:00',NULL), ('N4','T1',4,'Al','2026-12-26T08:00',NULL),
 ('M01','T2',1,'Cer','2026-12-26T08:00',NULL);
-- 第一盘按实际选板顺序，E4 选 001 得 1-01，D2 选 004 得 1-04。第二盘重新从 001 起。
INSERT INTO pick VALUES
 ('D1','B1','N1','2026-12-26T08:10',NULL), ('D4','B1','N2','2026-12-26T08:11',NULL),
 ('D5','B1','N3','2026-12-26T08:12',NULL), ('D3','B1','N4','2026-12-26T08:13',NULL),
 ('D2','B1','M01','2026-12-26T08:14',NULL);
INSERT INTO cell VALUES
 ('C1','D1','N1','PC-2612-01-Al-001','AL-A','2026-12-26T09:00','{}'),
 ('C2','D2','M01','PC-2612-02-Cer-001','CER-A','2026-12-26T09:00','{}'),
 ('C3','D4','N2','PC-2612-01-Al-002','AL-A','2026-12-26T09:00','{}'),
 ('C4','D5','N3','PC-2612-01-Cer-003','CER-A','2026-12-26T09:00','{}');
INSERT INTO measurement VALUES ('M1','C1',1,'welded','2026-12-26T10:00','Laser-A',1550,'{}');
INSERT INTO assembly VALUES
 ('C1','2026-12-26T11:00','S1','{}'),('C2','2026-12-26T11:00','S2','{}');
INSERT INTO measurement VALUES
 ('M2','C1',2,'assembled','2026-12-26T12:00','Laser-A',1550,'{}'),
 ('M3','C2',1,'assembled','2026-12-26T12:00','Laser-B',1550,'{}');
INSERT INTO power_point VALUES
 ('M1',1,10,9.95,3.70,NULL,NULL,NULL,NULL),
 ('M1',2,12,0,0,NULL,NULL,NULL,NULL),
 ('M1',3,14,NULL,NULL,NULL,NULL,NULL,NULL),
 ('M1',4,16,15.8,0,NULL,NULL,NULL,NULL);
COMMIT;

SELECT v.tray_code,v.position,v.display_code,v.batch_id,v.board_code,c.internal_code AS welded_code,
       (SELECT COUNT(*) FROM measurement m WHERE m.cell_id=c.id) AS visits
FROM tray_labels v LEFT JOIN cell c ON c.die_id=v.die_id ORDER BY v.die_id;
-- 下一基板号分别是 005、002、001、001。未选板格位不占号。
SELECT d.tray_id,d.suggested_seq,n.serial FROM tray_next d JOIN next_serial n USING(tray_id) ORDER BY d.tray_id;
-- 依次为 37.19、NULL、NULL、0。输入输出均以 W 计。
SELECT point_no,input_w,output_w,efficiency_percent FROM efficiencies ORDER BY point_no;
PRAGMA foreign_key_check;
