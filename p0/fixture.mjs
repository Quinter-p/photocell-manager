// 虚构数据，供隔离测试库使用。对应 V0.3.1 的非演示交接格式。
export function fixture() {
  const at="2026-12-29T08:00:00.000Z";
  const t={id:2,date:"2026-12-29",name:"虚构验证盘",lot:"SIM",traceId:crypto.randomUUID(),
    code:"TR-2612-01",rows:8,cols:5,omit:[],items:[],allocations:[]};
  const batch={id:crypto.randomUUID(),no:1,name:"第一批"};
  const a={id:crypto.randomUUID(),serial:1,material:"Al",at};
  t.allocations.push(a);
  const dieId=crypto.randomUUID();
  t.items.push({id:"1-01",pos:"E4",n:1,batch:1,step:2,voltage:"",sub:"铝",dieId,trace:{
    id:dieId,checks:[],tests:[],batch,allocation:a.id,pickedAt:at,
    cell:{id:crypto.randomUUID(),at,allocation:a.id,code:"PC-2612-01-Al-001",board:{"基板型号":"Al-A"}}
  }});
  return {format:"photocell-tray-1",exported:at,tray:t};
}
export function reserve(file) {
  const next=structuredClone(file);
  next.tray.allocations.push({id:crypto.randomUUID(),serial:2,material:"Cer",at:file.exported});
  return next;
}
