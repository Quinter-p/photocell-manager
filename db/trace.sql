-- 光电池追溯 v0.2 复核样例。仅对空白 SQLite 内存库运行，全部为虚构数据。
-- 不包含现有档案导入、设备同步、工艺判定或真实设备数据。每个连接均须开启外键。
PRAGMA foreign_keys = ON;
BEGIN;

CREATE TABLE lot (
  id TEXT PRIMARY KEY,
  arrival_yymm TEXT NOT NULL CHECK (
    arrival_yymm GLOB '[0-9][0-9][0-9][0-9]' AND substr(arrival_yymm,3,2) BETWEEN '01' AND '12'
  )
) STRICT;
CREATE TABLE tray (
  id TEXT PRIMARY KEY,
  tray_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  lot_id TEXT NOT NULL REFERENCES lot(id),
  layout_json TEXT NOT NULL
) STRICT;
CREATE TABLE die (
  id TEXT PRIMARY KEY,
  tray_id TEXT NOT NULL REFERENCES tray(id),
  -- 初筛只登记格位，片号来自取片时选定的基板。
  -- 使用当前界面的 A1 到 P16 坐标。实际盘尺寸和缺角仍须按各盘校验。
  position TEXT NOT NULL CHECK (position GLOB '[A-P][1-9]' OR position GLOB '[A-P]1[0-6]'),
  UNIQUE(tray_id,position)
) STRICT;
CREATE TABLE packaging_batch (
  id TEXT PRIMARY KEY,
  batch_no INTEGER NOT NULL CHECK (batch_no BETWEEN 1 AND 99), name TEXT NOT NULL
) STRICT;
CREATE TRIGGER check_tray BEFORE INSERT ON tray
WHEN NOT EXISTS (
  SELECT 1 FROM lot WHERE id=NEW.lot_id AND
  NEW.tray_code=printf('TR-%s-%02d',arrival_yymm,CAST(substr(NEW.tray_code,9) AS INTEGER))
  AND CAST(substr(NEW.tray_code,9) AS INTEGER) BETWEEN 1 AND 9999
)
BEGIN SELECT RAISE(ABORT,'盘号与来料年月或盘序不符'); END;

CREATE TABLE screening (
  id TEXT PRIMARY KEY, die_id TEXT NOT NULL REFERENCES die(id), at TEXT NOT NULL,
  light_w REAL CHECK(light_w>=0), voc_v REAL,
  result TEXT NOT NULL CHECK(result IN ('正常','异常')), note TEXT NOT NULL
) STRICT;

-- 预留号在绑定前就占流水，作废留痕。物料代码只参与显示，不参与分配。
CREATE TABLE allocation (
  id TEXT PRIMARY KEY,
  tray_id TEXT NOT NULL REFERENCES tray(id),
  serial INTEGER NOT NULL CHECK(serial>0),
  material TEXT NOT NULL CHECK(material IN ('Al','Cer','Cu')),
  issued_at TEXT NOT NULL, void_reason TEXT CHECK(length(trim(void_reason))>0),
  UNIQUE(tray_id,serial), UNIQUE(id,tray_id)
) STRICT;
CREATE VIEW issued_codes AS
SELECT a.*,printf('PC-%s-%s-%03d',substr(t.tray_code,4),a.material,a.serial) AS internal_code
FROM allocation a JOIN tray t ON a.tray_id=t.id;
CREATE VIEW next_serial AS
SELECT t.id AS tray_id,COALESCE(MAX(a.serial),0)+1 AS serial
FROM tray t LEFT JOIN allocation a ON t.id=a.tray_id GROUP BY t.id;

-- 准备封装时选定基板，取片损耗仍保留已用流水。
CREATE TABLE pick (
  die_id TEXT PRIMARY KEY REFERENCES die(id),
  batch_id TEXT NOT NULL REFERENCES packaging_batch(id),
  allocation_id TEXT UNIQUE NOT NULL REFERENCES allocation(id),
  picked_at TEXT NOT NULL,
  lost_reason TEXT CHECK(length(trim(lost_reason))>0)
) STRICT;
CREATE TRIGGER check_pick BEFORE INSERT ON pick
WHEN NOT EXISTS (
  SELECT 1 FROM die d JOIN allocation a ON a.tray_id=d.tray_id
  WHERE d.id=NEW.die_id AND a.id=NEW.allocation_id AND a.void_reason IS NULL
)
BEGIN SELECT RAISE(ABORT,'只能选本盘未作废的基板号'); END;
CREATE VIEW tray_labels AS
SELECT d.id AS die_id,t.tray_code,d.position,a.serial AS tray_seq,p.batch_id,b.batch_no,
       CASE WHEN p.die_id IS NOT NULL THEN printf('%d-%02d',b.batch_no,a.serial) END AS display_code,
       a.internal_code AS board_code
FROM die d JOIN tray t ON t.id=d.tray_id
LEFT JOIN pick p ON p.die_id=d.id LEFT JOIN packaging_batch b ON b.id=p.batch_id
LEFT JOIN issued_codes a ON a.id=p.allocation_id;
CREATE VIEW tray_next AS SELECT tray_id,serial AS suggested_seq FROM next_serial;

CREATE TABLE cell (
  id TEXT PRIMARY KEY, die_id TEXT NOT NULL UNIQUE REFERENCES pick(die_id),
  allocation_id TEXT NOT NULL UNIQUE REFERENCES allocation(id),
  internal_code TEXT NOT NULL UNIQUE, board_model TEXT NOT NULL CHECK(length(trim(board_model))>0),
  welded_at TEXT NOT NULL, board_json TEXT NOT NULL
) STRICT;
CREATE TRIGGER check_cell BEFORE INSERT ON cell
WHEN NOT EXISTS (
  SELECT 1 FROM pick p JOIN die d ON d.id=p.die_id
  JOIN issued_codes a ON a.tray_id=d.tray_id
  WHERE p.die_id=NEW.die_id AND p.lost_reason IS NULL AND a.void_reason IS NULL
    AND a.id=p.allocation_id AND a.id=NEW.allocation_id AND a.internal_code=NEW.internal_code
)
BEGIN SELECT RAISE(ABORT,'取片来源、预留号或状态不匹配'); END;
-- 绑定本身即焊接记录，后续封装独立关联，不重复发号。
CREATE TABLE assembly (
  cell_id TEXT PRIMARY KEY REFERENCES cell(id), at TEXT NOT NULL,
  cooler_model TEXT NOT NULL CHECK(length(trim(cooler_model))>0), cooler_json TEXT NOT NULL
) STRICT;
CREATE VIEW process_record AS
SELECT id AS cell_id,'board_welding' AS step,welded_at AS at,board_json AS detail FROM cell
UNION ALL SELECT cell_id,'final_packaging',at,cooler_json FROM assembly;

CREATE TABLE measurement (
  id TEXT PRIMARY KEY, cell_id TEXT NOT NULL REFERENCES cell(id),
  visit INTEGER NOT NULL CHECK(visit>=1),
  stage TEXT NOT NULL CHECK(stage IN ('welded','assembled')),
  at TEXT NOT NULL, laser_code_at_test TEXT NOT NULL CHECK(length(trim(laser_code_at_test))>0),
  wavelength_nm REAL NOT NULL CHECK(wavelength_nm>0), details_json TEXT NOT NULL,
  UNIQUE(cell_id,visit)
) STRICT;
CREATE TRIGGER check_visit BEFORE INSERT ON measurement
WHEN NEW.visit<>(SELECT COUNT(*)+1 FROM measurement WHERE cell_id=NEW.cell_id)
  OR (NEW.stage='assembled' AND NOT EXISTS(SELECT 1 FROM assembly WHERE cell_id=NEW.cell_id))
  OR (NEW.stage='welded' AND EXISTS(SELECT 1 FROM measurement WHERE cell_id=NEW.cell_id AND stage='assembled'))
BEGIN SELECT RAISE(ABORT,'次数不连续或阶段不符'); END;
CREATE TABLE power_point (
  measurement_id TEXT NOT NULL REFERENCES measurement(id),
  point_no INTEGER NOT NULL CHECK(point_no>=1), nominal_w REAL NOT NULL CHECK(nominal_w>0),
  input_w REAL CHECK(input_w>=0), output_w REAL CHECK(output_w>=0),
  drive_a REAL, voc_v REAL, vmpp_v REAL, impp_a REAL,
  PRIMARY KEY(measurement_id,point_no)
) STRICT;
CREATE VIEW efficiencies AS
SELECT *,CASE WHEN input_w>0 AND output_w IS NOT NULL THEN ROUND(100.0*output_w/input_w,2) END AS efficiency_percent
FROM power_point;

-- 快照中的来源、已分配流水和绑定关系仅允许追加，不能直接改写。
CREATE TRIGGER fixed_tray BEFORE UPDATE ON tray BEGIN SELECT RAISE(ABORT,'不能改写来源盘'); END;
CREATE TRIGGER fixed_die BEFORE UPDATE ON die BEGIN SELECT RAISE(ABORT,'不能改写来源片'); END;
CREATE TRIGGER fixed_batch BEFORE UPDATE OF batch_no ON packaging_batch BEGIN SELECT RAISE(ABORT,'不能改写批次号'); END;
CREATE TRIGGER keep_pick BEFORE DELETE ON pick BEGIN SELECT RAISE(ABORT,'不能清除已用流水'); END;
CREATE TRIGGER fixed_pick BEFORE UPDATE ON pick BEGIN SELECT RAISE(ABORT,'不能改写取片记录'); END;
CREATE TRIGGER fixed_code BEFORE UPDATE ON allocation BEGIN SELECT RAISE(ABORT,'不能改写发号记录'); END;
CREATE TRIGGER keep_code BEFORE DELETE ON allocation BEGIN SELECT RAISE(ABORT,'不能回收流水号'); END;
CREATE TRIGGER fixed_cell BEFORE UPDATE ON cell BEGIN SELECT RAISE(ABORT,'不能改写绑定'); END;
COMMIT;
