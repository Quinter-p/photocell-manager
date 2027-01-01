// 旧工序页面按盘显示。盘上数字 ID 只用于导航，写入和跨设备定位始终使用稳定 ID。
import {fromTray,keyOf,canonical} from "./model.mjs";

// 老测次沿用首次封装快照。换壳只更新对应实物的当前值，不回写旧档案。
export function housingOf(view,id,test){
  if(test?.stage==="welded")return "";
  const original=view.get("assembly:"+id)?.row.cooler;
  const initial=original?.unrecorded?"":original?.["散热结构型号"]??"";
  return (test?test.housing:view.get("housing:"+id)?.row.name)??initial;
}

// 只供测试页与数据页使用，不向旧盘交接文件塞入新测次。
export function curvesFor(view,cell){
  const rows=Array.from(view.values(),v=>v.row);
  return rows.filter(t=>t.kind==="curve"&&t.cell===cell).sort((a,b)=>a.visit-b.visit).map(t=>{
    const points=rows.filter(p=>p.kind==="sample"&&p.test===t.id).sort((a,b)=>a.no-b.no)
      .map(p=>({...p,input:t.fixed.input,drive:t.fixed.drive,nominal:t.power,minute:t.mode==="stability"?Math.round(p.time):undefined}));
    const end=view.get("curveEnd:"+t.id)?.row;
    return {...t,points,open:!end,finishedAt:end?.at};
  });
}
export function workshopData(view, ids = new Map()) {
  const rows = Array.from(view.values(), entry=>entry.row);
  const all = kind=>rows.filter(r=>r.kind===kind);
  const get = (kind,id)=>view.get(kind+":"+id)?.row;
  const templates = all("template").filter(r=>!r.removed).map(r=>r.item);
  const cells = new Map(all("cell").map(c=>[c.die,c]));
  const trays = all("tray").map(t=>{
    if (!ids.has(t.id)) ids.set(t.id,ids.size+1);
    const allocations = all("board").filter(a=>a.tray===t.id).map(a=>{
      const {id,at,serial,material}=a, v=get("void",id);
      return {id,at,serial,material,...(v?{reason:v.reason,voidAt:v.at}:{})};
    });
    const items = all("die").filter(d=>d.tray===t.id).map(d=>{
      const checks = all("screen").filter(c=>c.die===d.id).sort((a,b)=>a.at.localeCompare(b.at));
      const last=checks.at(-1);
      const x={id:d.id,checks,tests:[]};
      const s={dieId:d.id,pos:d.pos,id:d.pos,batch:null,n:null,sub:"—",
        step:!last?0:last.result==="异常"?-1:1,voltage:last?String(last.voc):"",trace:x};
      const p=get("pick",d.id);
      if (!p) return s;
      const batch=get("batch",p.batch), board=get("board",p.board);
      x.batch={id:batch.id,no:batch.no,name:batch.name};
      x.allocation=board.id;
      x.pickedAt=p.at;
      x.loss=get("loss",d.id);
      Object.assign(s,{batch:batch.no,n:board.serial,
        id:batch.no+"-"+String(board.serial).padStart(2,"0"),step:x.loss?-1:1});
      const cell=cells.get(d.id);
      if (!cell) return s;
      x.cell={id:cell.id,code:cell.code,at:cell.at,allocation:cell.board,board:cell.model};
      const a=get("assembly",cell.id);
      if (a) x.assembly={at:a.at,cooler:a.cooler};
      x.tests=all("test").filter(m=>m.cell===cell.id).sort((a,b)=>a.visit-b.visit).map(m=>{
        const points=all("point").filter(p=>p.test===m.id).sort((a,b)=>a.no-b.no)
          .map(({nominal,input,output,drive,voc,vmpp,impp})=>({nominal,input:input??null,output:output??null,
            drive:drive??null,voc:voc??null,vmpp:vmpp??null,impp:impp??null}));
        const finish=get("finish",m.id);
        return {id:m.id,visit:m.visit,stage:m.stage,at:m.at,laser:m.laser,...(m.housing===undefined?{}:{housing:m.housing}),points,
          finishedAt:finish?.at,open:!finish,voided:!!get("testStatus",m.id)?.voided};
      });
      s.step=a?4:x.tests.some(m=>!m.voided && !m.open)?3:2;
      s.sub=cell.model["基板材质"] || board.material;
      return s;
    });
    return {id:ids.get(t.id),traceId:t.id,date:t.at,lot:t.lot||"",code:t.code,name:t.name,
      rows:t.rows,cols:t.cols,omit:t.omit,allocations,items};
  });
  return structuredClone({trays,templates});
}

// 仅提交本次操作产生的差异，不能让旧页面覆盖另一台终端刚写入的测试。
export function trayChange(before,after,view) {
  const convert = tray=>fromTray({format:"photocell-tray-1",tray});
  const previous = new Map(before?convert(before).map(r=>[keyOf(r),r]):[]);
  const rows=convert(after).filter(row=>canonical(previous.get(keyOf(row)))!==canonical(row));
  const op={id:crypto.randomUUID(),rows};
  if (!rows.length) throw Error("没有可保存的变更");
  if (rows.length===1 && previous.has(keyOf(rows[0]))) {
    op.base=view.get(keyOf(rows[0]))?.version;
    op.reason="更新蓝膜盘设置";
  }
  if (rows.some(r=>r.kind==="finish")) {
    op.versions=Object.fromEntries(rows.filter(r=>r.kind==="point").map(r=>[r.id,op.id]));
  }
  return op;
}

export function templateChange(before,after,view) {
  const item=after.find(t=>!before.some(v=>v.id===t.id && v.rev===t.rev));
  const removed=!item;
  const old=removed?before.find(t=>!after.some(v=>v.id===t.id)):before.find(t=>t.id===item.id);
  const value=item || {...old,rev:old.rev+1};
  const row={kind:"template",at:new Date().toISOString(),id:value.id,item:value,removed};
  return {id:crypto.randomUUID(),rows:[row],base:view.get(keyOf(row))?.version,
    reason:removed?"停用模板":"保存模板"};
}
