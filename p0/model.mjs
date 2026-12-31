// 终端和主库共用。所有检查在临时副本执行，整笔通过后再交给存储层。
export function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}
const check = requireValue;
const integer = n => Number.isSafeInteger(n) && n > 0;
const nonnegative = n => Number.isFinite(n) && n >= 0;
const text = s => typeof s === "string" && s.trim().length > 0 && s.length <= 500;
export const validId = s => typeof s === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(s);
export const keyOf = r => r.kind + ":" + r.id;
export const efficiency = p => p.input > 0 && p.output != null
  ? (100 * p.output / p.input).toFixed(2) + "%" : "—";

export function canonical(x) {
  if (Array.isArray(x)) return "[" + x.map(canonical).join(",") + "]";
  if (x && typeof x === "object") return "{" + Object.keys(x).filter(k => x[k] !== undefined).sort().map(
    k => JSON.stringify(k) + ":" + canonical(x[k])).join(",") + "}";
  return JSON.stringify(x);
}

// 实际光功率与名义档分开保存，只按档位精确查表。
function validateCalibration(rows,powers) {
  if (rows===undefined) return;
  check(Array.isArray(rows) && rows.length && Array.isArray(powers) &&
    new Set(powers).size===powers.length && rows.length===powers.length &&
    rows.every((p,i)=>p && p.nominal===powers[i] &&
      [p.nominal,p.drive,p.input].every(n=>Number.isFinite(n) && n>0)),
    "标定表需按档位逐行填写正数，档位不得重复");
}

function validatePoint(p) {
  check(integer(p.no) && nonnegative(p.nominal) && p.nominal > 0, "档位或测点序号无效");
  for (const k of ["input", "output", "drive"]) {
    check(p[k] == null || nonnegative(p[k]), "光功率、最大输出和驱动电流必须是非负数");
  }
  for (const k of ["voc", "vmpp", "impp"]) {
    check(p[k] == null || Number.isFinite(p[k]), "电压或电流必须是数字");
  }
  check([p.output, p.voc, p.vmpp, p.impp].some(Number.isFinite), "缺少电测值");
}

// 曲线与常规功率点分开，避免旧工序页把一次扫描当成多个相同的功率档。
function validateLaser(laser){
  check(text(laser?.["激光器编号"]) && Number.isFinite(+laser["波长 (nm)"]) &&
    +laser["波长 (nm)"]>0,"激光器或波长无效");
  if(laser["标定表"]!==undefined){
    check(text(laser["标定版本"]) && text(laser.template),"请保留标定来源");
    validateCalibration(laser["标定表"],laser["预设档位"]);
  }
}
function validate(r, get, list, prior) {
  const need = (k, id) => {
    const row = get(k, id);
    check(row, "缺少关联记录 " + k + " / " + id);
    return row;
  };
  const unique = (ok, msg) => check(!list(r.kind).some(ok), msg);
  check(text(r.at), "缺少记录时间");
  if(["test","curve"].includes(r.kind)){
    if(r.housing!==undefined){
      const original=get("assembly",r.cell)?.cooler;
      const expected=get("housing",r.cell)?.name??(original?.unrecorded?"":original?.["散热结构型号"]??"");
      check(r.housing===(r.stage==="assembled"?expected:""),"外壳已变更，请核对后重新测试");
    }
    if(r.ambient!=null)check(Number.isFinite(r.ambient)&&r.ambient>=-273.15,"环境温度无效");
    if(r.note!=null)check(typeof r.note==="string"&&r.note.length<=500,"测试备注无效");
  }
  switch (r.kind) {
    case "tray": {
      const disk = Number(r.code?.slice(8));
      check(/^TR-\d{2}(0[1-9]|1[0-2])-\d{2,4}$/.test(r.code) && disk > 0 &&
        r.code.slice(8) === String(disk).padStart(2, "0"), "盘号无效");
      check(text(r.name) && integer(r.rows) && integer(r.cols) && r.rows <= 16 && r.cols <= 16 &&
        Array.isArray(r.omit), "盘布局无效");
      check(!prior || (r.code === prior.code && r.lot === prior.lot && r.at === prior.at),"来料来源不可更改");
      check(list("die").filter(d=>d.tray===r.id).every(d=>d.pos.charCodeAt(0)-65 < r.rows &&
        +d.pos.slice(1)<=r.cols && !r.omit.includes(d.pos)), "盘布局不能移除已登记的格位");
      unique(x => x.id !== r.id && x.code === r.code, "盘号已被其他盘使用");
      break;
    }
    case "template": {
      const t = r.item;
      check(t && t.id === r.id && /^[a-z0-9-]+$/.test(t.id) &&
        ["board","laser","cooler"].includes(t.kind) && text(t.name) && integer(t.rev) &&
        t.rev === (prior?.item.rev || 0)+1 && typeof t.condition === "string" &&
        Array.isArray(t.powers) && t.powers.every(n=>Number.isFinite(n) && n>0) &&
        t.values && Object.values(t.values).every(s=>typeof s==="string"),"模板或修订号无效");
      if (t.calibration!==undefined) {
        check(t.kind==="laser" && text(t.values["激光器编号"]) && Number.isFinite(+t.values["波长 (nm)"]) &&
          +t.values["波长 (nm)"]>0,"标定表需要激光器编号和波长");
        validateCalibration(t.calibration,t.powers);
      }
      check(!prior || prior.item.kind === t.kind, "不可更改模板类型");
      if (!r.removed) unique(x=>x.id!==r.id && !x.removed && x.item.kind===t.kind &&
        x.item.name.toLowerCase()===t.name.toLowerCase(),"同类模板已重名");
      break;
    }
    case "testStatus":
      need("finish",r.id);
      check(typeof r.voided==="boolean","作废状态无效");
      break;
    case "die": {
      const t = need("tray", r.tray);
      check(/^[A-P]([1-9]|1[0-6])$/.test(r.pos) && r.pos.charCodeAt(0) - 65 < t.rows &&
        +r.pos.slice(1) <= t.cols && !t.omit.includes(r.pos), "无效格位");
      unique(x => x.tray === r.tray && x.pos === r.pos, "盘内格位重复");
      break;
    }
    case "screen":
      need("die", r.die);
      check(!get("pick", r.die) && ["正常","异常"].includes(r.result) && Number.isFinite(r.voc)
        && (r.light == null || nonnegative(r.light)), "初筛值异常或已取片");
      break;
    case "batch":
      check(integer(r.no) && r.no <= 99 && text(r.name), "取片批次无效");
      break;
    case "board":
      need("tray", r.tray);
      check(integer(r.serial) && ["Al","Cer","Cu"].includes(r.material), "基板流水或材质异常");
      unique(x => x.tray === r.tray && x.serial === r.serial, "本盘流水已占用");
      break;
    case "void":
      need("board", r.id);
      check(text(r.reason) && !list("pick").some(x => x.board === r.id), "已用号不可作废或缺少原因");
      break;
    case "pick": {
      const d = need("die", r.id), a = need("board", r.board);
      const latest=list("screen").filter(x=>x.die===d.id).sort((a,b)=>a.at.localeCompare(b.at)).at(-1);
      check(latest?.result!=="异常","初筛异常，请复查后再取片");
      need("batch", r.batch);
      check(d.tray === a.tray && !get("void", a.id), "基板跨盘或已作废");
      unique(x => x.board === a.id, "基板已被另一片占用");
      break;
    }
    case "loss":
      need("pick", r.id);
      check(text(r.reason) && !list("cell").some(x => x.die === r.id), "缺少损耗原因或已焊接");
      break;
    case "cell": {
      const pick = need("pick", r.die), a = need("board", pick.board), t = need("tray", a.tray);
      const code = "PC-" + t.code.slice(3) + "-" + a.material + "-" + String(a.serial).padStart(3, "0");
      check(r.board === a.id && r.code === code && !get("loss", r.die) && text(r.model?.["基板型号"]),
        "实物号、基板或来源不一致");
      unique(x => x.die === r.die || x.code === code, "重复焊接绑定");
      break;
    }
    case "housing":
      need("cell",r.id);
      check(typeof r.name==="string" && r.name===r.name.trim() && r.name.length<=80,"外壳型号无效");
      check(!list("test").some(t=>t.cell===r.id&&t.stage==="assembled"&&!get("finish",t.id)) &&
        !list("curve").some(t=>t.cell===r.id&&t.stage==="assembled"&&!get("curveEnd",t.id)),"请先结束当前封装测试再换壳");
      break;
    case "assembly":
      need("cell", r.id);
      check(text(r.cooler?.["散热结构型号"]), "请填散热结构型号");
      check(!list("test").some(x => x.cell === r.id && !get("finish",x.id)) &&
        !list("curve").some(x=>x.cell===r.id&&!get("curveEnd",x.id)), "请先结束焊后测试");
      break;
    case "test": {
      need("cell", r.cell);
      const previous = list("test").filter(x => x.cell === r.cell);
      check(r.visit === previous.length + 1 && previous.every(x => get("finish", x.id)), "已有进行中的测试或测次冲突");
      check(r.stage === (get("assembly", r.cell) ? "assembled" : "welded"), "测试与封装阶段不符");
      validateLaser(r.laser);
      if(r.levels!==undefined)check(Array.isArray(r.levels)&&r.levels.length>0&&r.levels.length<=60&&
        new Set(r.levels).size===r.levels.length&&r.levels.every(n=>nonnegative(n)&&n>0),"自定义功率档位无效");
      check(!get("curve",r.id),"测试编号已被占用");
      break;
    }
    case "curve": {
      need("cell",r.cell);
      check(!get("test",r.id)&&["iv","stability"].includes(r.mode),"曲线类型或编号无效");
      check(r.stage===(get("assembly",r.cell)?"assembled":"welded"),"测试与封装阶段不符");
      const previous=list("curve").filter(x=>x.cell===r.cell&&x.mode===r.mode);
      check(r.visit===previous.length+1&&previous.every(x=>get("curveEnd",x.id)),"请先结束之前的同类测试");
      validateLaser(r.laser);
      check([r.power,r.fixed?.input].every(n=>nonnegative(n)&&n>0)&&
        (r.fixed.drive==null||nonnegative(r.fixed.drive)),"请核对固定入射功率与驱动电流");
      if(r.mode==="iv")check([r.start,r.step].every(n=>nonnegative(n)&&n>0),"起始电压及步长须为正数");
      else check(typeof r.dual==="boolean","请指定探针模式");
      break;
    }
    case "sample": {
      const t=need("curve",r.test);
      check(integer(r.no)&&(prior||!get("curveEnd",r.test)),"不能向已完成的曲线追加测点");
      const key=t.mode==="iv"?"voltage":"time";
      unique(x=>x.id!==r.id&&x.test===r.test&&x[key]===r[key],"同一曲线的采样点重复");
      const fields=t.mode==="iv"?["voltage","current"]:["time","temp","inner","laserTemp","output","sampledAt"];
      check(Object.keys(r).every(k=>["kind","id","test","no","at",...fields].includes(k)),"曲线测点字段不符");
      if(t.mode==="iv")check(nonnegative(r.voltage)&&nonnegative(r.current),"电压和电流须为非负数");
      else {
        const temp=n=>Number.isFinite(n)&&n>=-273.15;
        check(nonnegative(r.time)&&Number.isSafeInteger(r.sampledAt)&&Number.isFinite(new Date(r.sampledAt).getTime())&&
          nonnegative(r.output)&&temp(r.temp)&&(t.dual?temp(r.inner):r.inner==null)&&
          (r.laserTemp==null||temp(r.laserTemp)),"请核对采样时间、温度及输出功率");
      }
      break;
    }
    case "curveEnd":
      need("curve",r.id);
      check(list("sample").some(p=>p.test===r.id),"空曲线不能结束");
      break;
    case "point":
      need("test", r.test);
      check(r.id === r.test + "." + r.no && (prior || !get("finish", r.test)), "不能给已结束测试新增测点");
      check(!get("testStatus",r.test)?.voided,"请先恢复已作废的测试");
      validatePoint(r);
      break;
    case "finish":
      need("test", r.id);
      check(list("point").some(x => x.test === r.id), "空测试不能结束");
      break;
    default: throw new Error("未知记录类型");
  }
}

// 只读接收 V0.3.1 的非演示交接文件。盘名、选中项和界面顺序不决定实物身份。
export function fromTray(file, existing) {
  const t = file?.tray;
  check(file?.format === "photocell-tray-1" && t?.date && validId(t.traceId)
    && Array.isArray(t.items) && Array.isArray(t.allocations), "请使用 V0.3.1 非演示盘的交接文件");
  const tray = t.traceId, rows = [], add = (kind,id,at,fields) => rows.push({...fields,kind,id,at});
  add("tray",tray,t.date,{code:t.code,name:t.name,lot:t.lot,rows:t.rows,cols:t.cols,omit:t.omit});
  const boards = new Map();
  for (const a of t.allocations) {
    check(!boards.has(a.id), "发号 ID 重复");
    boards.set(a.id,a);
    add("board",a.id,a.at,{tray,serial:a.serial,material:a.material});
    if (a.reason != null) add("void",a.id,a.voidAt || a.at,{reason:a.reason});
  }
  const seen = new Set();
  for (const s of t.items) {
    const d = s.dieId, x = s.trace;
    check(!seen.has(d) && (!x || x.id === d), "裸片 ID 重复或不符");
    seen.add(d);
    add("die",d,t.date,{tray,pos:s.pos});
    for (const a of x?.checks || []) add("screen",a.id,a.at,{die:d,light:a.light,voc:a.voc,result:a.result,note:a.note});
    if (!x?.batch) {
      check(s.n == null && s.id === s.pos && !x?.allocation && !x?.loss && !x?.cell &&
        !x?.assembly && !x?.tests?.length, "旧档案缺少取片关系，请核对");
      continue;
    }
    const b = x.batch, c = x.cell, board = x.allocation || c?.allocation;
    const serial = boards.get(board)?.serial;
    check(serial && serial === s.n && b.no === s.batch &&
      [b.no,String(b.no).padStart(2,"0")].some(n => s.id === n + "-" + String(serial).padStart(2,"0")),
      "标签和基板流水不一致");
    // 批次可跨盘，时间不取各片的取片时间。
    add("batch",b.id,b.at || "未记录",{no:b.no,name:b.name});
    add("pick",d,x.pickedAt,{board,batch:b.id});
    if (x.loss) add("loss",d,x.loss.at,{reason:x.loss.reason});
    if (!c) {
      check(!x.assembly && !x.tests?.length,"缺少焊接记录");
      continue;
    }
    add("cell",c.id,c.at,{die:d,board:c.allocation,code:c.code,model:c.board});
    let assembled = false;
    function assemble() {
      if (x.assembly && !assembled) {
        add("assembly",c.id,x.assembly.at,{cooler:x.assembly.cooler});
        assembled = true;
      }
    }
    for (const m of x.tests) {
      if (m.stage === "assembled") assemble();
      add("test",m.id,m.at,{cell:c.id,stage:m.stage,visit:m.visit,laser:m.laser,housing:m.housing});
      m.points.forEach((p,i) => add("point",m.id+"."+(i+1),m.at,{...p,test:m.id,no:i+1}));
      // 旧文件没有结束时刻。已有测次保留原值，首次导入才沿用旧版的开始时刻。
      const ended=m.finishedAt ?? existing?.get("finish:"+m.id)?.row.at ?? m.at;
      add("finish",m.id,ended,{});
    }
    assemble();
  }
  return rows;
}

// 更正引用用户实际看到的版本。已结束的测试只能修订已有点，不能追加新点。
export function plan(state, op) {
  check(validId(op.id), "操作 ID 无效");
  const importing = op.file != null;
  check(!(importing && (op.rows || op.base)), "操作内容混用");
  const rows = importing ? fromTray(op.file,state) : op.rows;
  check(Array.isArray(rows) && rows.length > 0, "没有可保存的记录");
  const next = new Map(state), delta = [], changed = new Set();
  const get = (kind,id) => next.get(kind + ":" + id)?.row;
  const list = kind => Array.from(next.values(), x => x.row).filter(r => r.kind === kind);
  for (const row of rows) {
    check(["point","sample"].includes(row.kind) ? validId(row.test) && row.id === row.test + "." + row.no : validId(row.id),
      "记录 ID 无效");
    const key = keyOf(row), old = next.get(key);
    if (changed.has(key)) check(canonical(old.row)===canonical(row),"同一操作包含矛盾记录");
    if (old) {
      if (canonical(old.row) === canonical(row)) continue;
      // 旧版交接只有整次测试的时间，没有逐档时刻；只核对真实读数，不用它覆盖主库。
      if (importing && row.kind === "point" &&
          ["nominal","input","output","drive","voc","vmpp","impp"].every(k=>(row[k]??null)===(old.row[k]??null))) continue;
      if (importing && row.kind === "tray" && canonical({...row,name:old.row.name}) === canonical(old.row)) continue;
      check(!importing && rows.length === 1 && ["point","sample","tray","template","testStatus","housing"].includes(row.kind) && op.base === old.version &&
        text(op.reason), "记录有差异，请核对 " + key);
    } else check(!op.base, "找不到待更正的原值");
    if (["finish","curveEnd"].includes(row.kind) && !importing) {
      const versions = Object.fromEntries(list(row.kind==="finish"?"point":"sample").filter(p => p.test === row.id)
        .map(p => [p.id,next.get(keyOf(p)).version]));
      check(canonical(op.versions) === canonical(versions), "测点有变化，请核对后结束测试");
    }
    validate(row,get,list,old?.row);
    const item = {row,version:op.id};
    delta.push(item);
    changed.add(key);
    next.set(key,item);
  }
  return {next,delta};
}
