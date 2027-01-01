import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { fixture,reserve } from "./fixture.mjs";
import { workshopData,housingOf } from "./records.mjs";
import { keyOf } from "./model.mjs";
import { openMaster } from "./store.mjs";
import { snapshot } from "./backup.mjs";
import { service } from "./server.mjs";
import { fresh,project,enqueue,reconcile,archive,restore } from "./offline.mjs";

const file=fixture(), cell=file.tray.items[0].trace.cell.id, at=file.exported;
const start={id:"start",file};
const head={kind:"test",id:"T1",cell,stage:"assembled",visit:1,at,laser:{"激光器编号":"L1","波长 (nm)":1550}};
const assembly={kind:"assembly",id:cell,at,cooler:{"散热结构型号":"S1"}};
const p={kind:"point",id:"T1.1",test:"T1",no:1,nominal:10,input:9.95,output:3.70,vmpp:null,at};
const measure={id:"measure",rows:[assembly,head,p]};
const edit={id:"edit",rows:[{...p,output:3.8}],base:measure.id,reason:"更正输入"};
function temp(t) {
  const dir=mkdtempSync(join(tmpdir(),"photocell-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function master(t) {
  const m=openMaster(":memory:");
  t.after(m.close);
  return m;
}
test("同盘预留 002，接收 001 的首测，重传、回执丢失及旧游标",t=>{
  const m=master(t);
  m.apply(start);
  const {cursor}=m.read();
  m.apply({id:"board",file:reserve(file)});
  const receipt=m.apply(measure);
  assert.deepEqual(m.apply(measure),{seq:receipt.seq,duplicate:true});
  assert.throws(()=>m.apply({...measure,rows:[head]}),/操作 ID/);
  assert.equal(m.apply({id:"fileRetry",file:start.file}).changed,0);
  assert.deepEqual(m.read(cursor).rows.map(v=>v.row.kind).sort(),["assembly","board","point","test"]);
  assert.throws(()=>m.verify({...cursor,master:"other"}),/主库/);
  assert.throws(()=>m.verify({...cursor,seq:99}),/历史/);
  const point=m.db.prepare("SELECT * FROM power_points").get();
  assert.equal(point.efficiency_pct,37.19);assert.equal(point.vmpp_v,null);
});
test("未绑定、跨盘、流水重用、旧标签及演示盘均不入库",t=>{
  const m=master(t);
  assert.throws(()=>m.apply(measure),/缺少/);
  for (const fn of [
    t=>{ t.date=""; },t=>{t.items[0].id="1-05";},t=>{t.items[0].trace.cell.code="PC-2612-02-Al-001";},
    t=>{t.allocations[0].reason="作废";},t=>{t.items[0].pos="P16";},
    t=>{t.allocations.push({...t.allocations[0],id:"other",material:"Cu"});}
  ]) {
    const bad=structuredClone(file);fn(bad.tray);
    assert.throws(()=>m.apply({id:"invalid",file:bad}));
    assert.equal(m.read().rows.length,0);
  }
  m.apply(start);
  assert.throws(()=>m.apply({id:"other",file:fixture()}),/盘号/);
  assert.throws(()=>m.apply({id:"bad",rows:[head]}),/阶段/);
  assert.throws(()=>m.apply({id:"bad",rows:[assembly,head,{...p,output:"abc"}]}),/非负/);
  assert.equal(m.read().rows.some(v=>v.row.kind==="assembly"),false);
});
test("先焊后测再复测，功率零值、缺值及结束后保护",t=>{
  const m=master(t);
  const incoming=structuredClone(file), x=incoming.tray.items[0].trace;
  x.assembly={at,cooler:assembly.cooler};
  x.tests=["welded","assembled"].map((stage,i)=>({
    id:"H"+i,visit:i+1,stage,laser:head.laser,at,
    points:[{nominal:2,input:0,output:0},{nominal:3,input:null,output:0},{nominal:4,input:4,output:0}]
  }));
  m.apply({id:"history",file:incoming});
  assert.equal(m.apply({id:"replay",file:incoming}).changed,0);
  const rows=m.db.prepare("SELECT * FROM power_points ORDER BY key").all();
  assert.deepEqual(rows.map(r=>r.efficiency_pct),[null,null,0,null,null,0]);
  const change={id:"change",actor:"测试员",rows:[{...p,id:"H1.1",test:"H1"}],base:"history",reason:"更正"};
  m.apply(change);
  assert.throws(()=>m.apply({...change,id:"late",rows:[{...change.rows[0],output:2}]}),/差异/);
  assert.throws(()=>m.apply({id:"extra",rows:[{...p,id:"H1.4",test:"H1",no:4}]}),/已结束/);
  const history=m.query({kind:"history",key:"point:H1.1"});
  assert.equal(history[0].actor,"测试员");
  assert.deepEqual(history.map(x=>x.row.output),[3.7,0]);
  const status={kind:"testStatus",id:"H1",at,voided:true};
  m.apply({id:"void",rows:[status]});
  assert.equal(m.query({kind:"tests",cellId:cell}).at(-1).voided,1);
  m.apply({id:"restore",rows:[{...status,voided:false}],base:"void",reason:"恢复"});
  assert.equal(m.query({kind:"tests",cellId:cell}).at(-1).voided,0);
  assert.equal(m.query({kind:"cells",term:"2612"})[0].cell_id,cell);
});
test("断网、重启、备份还原、同一测点并发更正与无关片继续排队",t=>{
  const m=master(t);m.apply(start);
  const local=fresh();reconcile(local,null,m.read());
  enqueue(local,measure,cell);enqueue(local,edit,cell);
  const restored=fresh();
  restore(restored,JSON.parse(JSON.stringify(archive(local))));
  assert.equal(restored.selected,cell);
  assert.equal(project(restored).get("point:T1.1").row.output,3.8);
  const ack=m.apply(measure);
  m.apply({...edit,id:"competing",rows:[{...p,output:3.6}]});
  enqueue(restored,{id:"board",file:reserve(file)});
  reconcile(restored,measure,{...m.read(restored.cursor),ack:{...ack,id:measure.id}});
  assert.equal(restored.conflicts[0].op.id,"edit");
  assert.equal(restored.pending[0].id,"board");
  assert.equal(project(restored).get("point:T1.1").row.output,3.6);
  assert.throws(()=>m.apply(edit),/差异/);
  assert.equal(m.db.prepare("SELECT count(*) AS n FROM revisions WHERE key='point:T1.1'").get().n,2);
});
test("主库持久化、运行中备份和恢复至新路径，拒绝覆盖",t=>{
  const dir=temp(t), path=join(dir,"test.sqlite"), copy=join(dir,"copy.sqlite"), dest=join(dir,"restored.sqlite");
  const m=openMaster(path);
  try { m.apply(start);m.apply(measure);snapshot(path,copy); } finally {m.close();}
  assert.throws(()=>snapshot(path,copy),/EEXIST/);
  snapshot(copy,dest);
  for (const f of [path,dest]) {
    const db=openMaster(f);
    try {assert.equal(db.apply(measure).duplicate,true);assert.equal(db.read().rows.length,9);}
    finally {db.close();}
  }
});
test("同源接口、游标回执和冲突响应",async t=>{
  const server=service(join(temp(t),"master.sqlite"));
  server.listen(0,"127.0.0.1"); await once(server,"listening");
  try {
    const url="http://127.0.0.1:"+server.address().port;
    const post=(body,headers={})=>fetch(url+"/api/v1/sync",{method:"POST",
      headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)});
    assert.equal((await post({},{origin:"http://other.invalid"})).status,403);
    assert.equal((await fetch(url+"/data/photocell.sqlite")).status,404);
    assert.equal((await post({op:measure})).status,409);
    const {cursor,ack}=await (await post({op:start})).json();
    assert.equal(ack.id,start.id);
    assert.deepEqual((await (await post({cursor})).json()).rows,[]);
    assert.equal((await (await post({cursor:{...cursor,master:"X"},op:measure})).json()).conflict,false);
  } finally {server.close();await once(server,"close");}
});
test("测试未结束时允许带原因更正，不能用旧清单结束测试",t=>{
  const m=master(t);m.apply(start);m.apply(measure);
  m.apply(edit);
  const done={id:"finish",versions:{"T1.1":"measure"},rows:[{kind:"finish",id:"T1",at}]};
  assert.throws(()=>m.apply(done),/测点有变化/);
  m.apply({...done,versions:{"T1.1":"edit"}});
  assert.equal(m.apply(edit).duplicate,true);
  assert.equal(m.db.prepare("SELECT output_w FROM power_points").get().output_w,3.8);
});

test("模板停用、修改留痕和盘名更新，盘布局不可抹去已取片格位",t=>{
  const db=master(t);db.apply(start);
  const tray=db.read().rows.find(x=>x.row.kind==="tray").row;
  const rename={id:"rename",base:"start",reason:"改名",rows:[{...tray,name:"第一盘"}]};
  db.apply(rename);
  assert.throws(()=>db.apply({...rename,id:"layout",base:"rename",rows:[{...tray,omit:["E4"]}]}),/移除/);
  const item={kind:"laser",id:"a-1",name:"激光器",rev:1,powers:[2],condition:"",values:{"激光器编号":"L1","波长 (nm)":"1550"}};
  const first={kind:"template",id:item.id,item,at};
  db.apply({id:"tpl",rows:[first]});
  db.apply({id:"edit",base:"tpl",reason:"修改",rows:[{...first,item:{...item,rev:2,powers:[3]}}]});
  db.apply({id:"hide",base:"edit",reason:"停用",rows:[{...first,item:{...item,rev:3,powers:[3]},removed:true}]});
  assert.deepEqual(db.query({kind:"history",key:"template:a-1"}).map(v=>v.row.item.rev),[3,2,1]);
});
test("局域网 HTTPS 配对、拒绝未配对读写及错误口令",{
  skip: !process.env.PC_TEST_CERT || !process.env.PC_TEST_KEY
}, async()=>{
  const {request}=await import("node:https");
  const {readFileSync}=await import("node:fs");
  const cert=readFileSync(process.env.PC_TEST_CERT);
  const key=readFileSync(process.env.PC_TEST_KEY);
  const secret=crypto.randomUUID();
  const server=service(":memory:",null,{ip:"127.0.0.1",cert,key,secret});
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const call=(api,data,cookie="")=>new Promise((resolve,reject)=>{
    const req=request({hostname:"127.0.0.1",port:server.address().port,ca:cert,path:"/api/v1/"+api,method:"POST",
      headers:{"Content-Type":"application/json",cookie}},res=>{
      res.resume();res.on("end",()=>resolve(res));
    });
    req.on("error",reject);req.end(JSON.stringify(data));
  });
  try {
    assert.equal((await call("sync",{op:start})).statusCode,401);
    assert.equal((await call("query",{kind:"cells"})).statusCode,401);
    assert.equal((await call("pair",{secret:"wrong"})).statusCode,401);
    const paired=await call("pair",{secret});
    assert.equal(paired.statusCode,200);
    const header=paired.headers["set-cookie"][0];
    assert.match(header,/HttpOnly; Secure/);
    const cookie=header.split(";")[0];
    assert.equal((await call("sync",{op:start},cookie)).statusCode,200);
    assert.equal((await call("query",{kind:"cells"},cookie)).statusCode,200);
  } finally { server.close(); await once(server,"close"); }
});

test("共享接口拒绝初筛异常后直接取片，复查正常后允许继续",t=>{
  const db=master(t), f=structuredClone(file);
  const s=f.tray.items[0].trace;
  s.checks.push({id:"fail",at,voc:1,light:null,note:"",result:"异常"});
  assert.throws(()=>db.apply({id:"a",file:f}),/初筛异常/);
  s.checks.push({id:"pass",at:"2026-12-29T08:01:00Z",voc:5,light:null,note:"",result:"正常"});
  db.apply({id:"b",file:f});
  assert.equal(db.query({kind:"cells"}).length,1);
});

test("旧 P0 主库升级保留回执、测点和游标",async t=>{
  const {DatabaseSync}=await import("node:sqlite");
  const path=join(temp(t),"old.sqlite");
  const old=openMaster(path);
  old.apply(start);
  old.apply(measure);
  const {cursor}=old.read();
  old.close();
  const legacy=new DatabaseSync(path);
  legacy.exec(`DROP VIEW cell_index; DROP VIEW test_index;
    ALTER TABLE receipts DROP COLUMN device;
    ALTER TABLE receipts DROP COLUMN actor;
    PRAGMA user_version=1;`);
  legacy.close();
  const upgraded=openMaster(path);
  try {
    assert.equal(upgraded.apply(measure).duplicate,true);
    assert.deepEqual(upgraded.read(cursor).rows,[]);
    assert.equal(upgraded.query({kind:"tests",cellId:cell})[0].output_w,3.7);
  } finally { upgraded.close(); }
});

test("标定版随测次保存，重新标定不改历史，拒绝空白电流和重复档位",t=>{
  const db=master(t);
  db.apply(start);
  const item={kind:"laser",id:"laser-a",name:"台架一",values:head.laser,condition:"",powers:[10],
    calibration:[{nominal:10,drive:3.6,input:9.88}],rev:1};
  item.values={...head.laser,"波长 (nm)":"1550"};
  const save=item=>({kind:"template",at,id:item.id,item,removed:false});
  for (const bad of [{...item,calibration:[{...item.calibration[0],drive:null}]},
    {...item,powers:[10,10],calibration:[...item.calibration,...item.calibration]}]) {
    assert.throws(()=>db.apply({id:"bad",rows:[save(bad)]}),/标定表/);
  }
  db.apply({id:"v1",rows:[save(item)]});
  const laser={...head.laser,template:"laser-a:1","标定版本":"台架一 · r1","标定表":item.calibration,"预设档位":item.powers};
  db.apply({...measure,rows:[assembly,{...head,laser},{...p,drive:3.6}]});
  db.apply({id:"v2",base:"v1",reason:"重新标定",
    rows:[save({...item,rev:2,calibration:[{nominal:10,drive:3.8,input:10}]})]});
  const [result]=db.query({kind:"tests",cellId:cell});
  assert.equal(result.calibration,"台架一 · r1");
  assert.equal(result.drive_a,3.6);
  assert.equal(result.input_w,p.input);
  assert.equal(db.query({kind:"history",key:"test:T1"})[0].row.laser["标定表"][0].input,9.88);
});

test("工序交接保留结束时间，旧文件可增量回传，真实差异仍拦截",t=>{
  const db=master(t), finishedAt="2026-12-29T08:01:00.000Z";
  db.apply(start);
  db.apply(measure);
  db.apply({id:"done",versions:{"T1.1":"measure"},rows:[{kind:"finish",id:"T1",at:finishedAt}]});
  const view=new Map(db.read().rows.map(v=>[keyOf(v.row),v]));
  const copy={...file,tray:workshopData(view).trays[0]};
  const testOf=f=>f.tray.items[0].trace.tests[0];
  const finishOf=m=>m.read().rows.find(v=>v.row.kind==="finish").row.at;
  assert.equal(testOf(copy).finishedAt,finishedAt);
  assert.equal(db.apply({id:"same",file:copy}).changed,0);
  const other=master(t);
  other.apply({id:"new",file:copy});
  assert.equal(finishOf(other),finishedAt);
  const bad=structuredClone(copy);
  testOf(bad).finishedAt=at;
  assert.throws(()=>db.apply({id:"bad-time",file:bad}),/finish:T1/);
  const old=structuredClone(copy);
  delete testOf(old).finishedAt;
  assert.equal(db.apply({id:"old",file:old}).changed,0);
  const next=reserve(old), conflict=structuredClone(next);
  testOf(conflict).points[0].output=3.8;
  assert.throws(()=>db.apply({id:"bad-point",file:conflict}),/point:T1.1/);
  assert.equal(db.apply({id:"add",file:next}).changed,1);
  assert.equal(db.apply({id:"again",file:next}).changed,0);
  assert.equal(finishOf(db),finishedAt);
});

test("换壳保留旧测次，测量期间和过期更改不能覆盖当前外壳",t=>{
  const m=master(t);
  m.apply(start);m.apply(measure);
  const swap={id:"choose",rows:[{kind:"housing",id:cell,name:"B",at}]};
  assert.throws(()=>m.apply(swap),/结束当前/);
  m.apply({id:"end",versions:{"T1.1":measure.id},rows:[{kind:"finish",id:"T1",at}]});
  m.apply(swap);
  const view=new Map(m.read().rows.map(v=>[keyOf(v.row),v]));
  assert.equal(housingOf(view,cell,head),"S1");
  assert.equal(housingOf(view,cell),"B");
  assert.equal(housingOf(view,cell,{stage:"welded"}),"");
  assert.throws(()=>m.apply({id:"old",rows:[{...head,id:"T2",visit:2,housing:"S1"}]}),/外壳已变更/);
  assert.throws(()=>m.apply({id:"race",base:"outdated",reason:"换壳",rows:[{...swap.rows[0],name:"C"}]}),/差异/);
  m.apply({id:"second",rows:[{...head,id:"T2",visit:2,housing:"B"}]});
  assert.equal(m.query({kind:"history",key:"test:T2"})[0].row.housing,"B");
});
