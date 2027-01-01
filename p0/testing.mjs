// 正式现场页与旧入口共享 IndexedDB、版本检查、回执及离线补传队列。
// 页面上的序号仅用于渲染。存储、续测和更正一律使用主库实物 ID 和测次 ID。
import {openLocal,project,enqueue,synchronize} from "./offline.mjs";
import {workshopData,curvesFor,housingOf} from "./records.mjs";
import {requireValue as check,canonical} from "./model.mjs";
const uuid=()=>crypto.randomUUID();
const iso=ms=>new Date(ms).toISOString();
const types=["regular","iv","stability"];

export async function connect(defaults,showStatus){
  const local=await openLocal();
  let syncing=false,retry=false,status="";
  function mark(state,ok){
    status=state.conflicts.length?"需核对 "+state.conflicts.length:state.pending.length?
      "待同步 "+state.pending.length:ok?"已同步":"离线";
    showStatus(status);
  }
  async function sync(){
    if(syncing){retry=true;return;}
    syncing=true;
    try{
      await synchronize(local,s=>mark(s,true));
      mark((await local()).state,true);
    }catch{mark((await local()).state,false);}
    finally{syncing=false;if(retry){retry=false;void sync();}}
  }
  if(navigator.onLine)await sync();
  const state=(await local()).state,view=project(state);
  mark(state,status==="已同步");
  window.addEventListener("online",sync);
  window.addEventListener("offline",async()=>mark((await local()).state,false));
  setInterval(()=>{if(!document.hidden&&navigator.onLine)void sync();},30000);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)void sync();});

  const {trays,templates}=workshopData(view);
  const lasers=templates.filter(t=>t.kind==="laser"&&t.values["激光器编号"]&&+t.values["波长 (nm)"]>0)
    .map(t=>({"激光器编号":t.values["激光器编号"],"波长 (nm)":t.values["波长 (nm)"],
      "标定版本":t.name+" · r"+t.rev,template:t.id+":"+t.rev,"预设档位":t.powers,"标定表":t.calibration}));
  const groups=[],catalog=[],sessions=[];
  const models=new Set(templates.filter(t=>t.kind==="cooler").map(t=>t.values["散热结构型号"]||t.name));
  const requested=new URLSearchParams(location.search).get("cell");
  const cellFor=s=>groups[s.batch]?.items[s.cell];
  const storageKey="pc-testing-"+state.cursor?.master;
  const saved=JSON.parse(localStorage.getItem(storageKey)||"{}");
  const laserIndex=s=>lasers.findIndex(t=>t.template===s?.template);
  const config={...defaults,batch:0,cell:0,version:0,laser:-1,...saved.config};
  const targetMode=types.indexOf(new URLSearchParams(location.search).get("mode"));
  if(requested&&targetMode>=0)config.mode=targetMode;
  config.laser=laserIndex(saved.config);
  if(config.laser<0&&!saved.config?.template&&lasers.length)config.laser=0;
  let seq=0;
  for(const tray of trays){
    for(const {trace:x} of tray.items){
      if(!x.cell)continue;
      let group=groups.find(g=>g.id===x.batch.id&&g.tray===tray.code);
      if(!group){
        group={id:x.batch.id,tray:tray.code,name:tray.code+" · "+x.batch.name,items:[]};
        groups.push(group);
      }
      const batch=groups.indexOf(group),cell=group.items.length;
      const all=[...x.tests,...curvesFor(view,x.cell.id)];
      const housing=housingOf(view,x.cell.id);
      if(housing)models.add(housing);
      const item={...x.cell,batch,cell,housing,housingVersion:view.get("housing:"+x.cell.id)?.version,stage:x.assembly?"assembled":"welded",tests:all};
      catalog.push(item);group.items.push(item);
      if(item.id===(requested||saved.cell))Object.assign(config,{batch,cell});
      for(const t of all){
        if(t.voided)continue;
        const mode=types.indexOf(t.mode||"regular");
        const row=view.get((mode?"curve:":"test:")+t.id).row;
        const points=[],versions={};
        const nodes=Array.from(view.values()).filter(v=>v.row.test===t.id&&v.row.kind===(mode?"sample":"point"))
          .sort((a,b)=>a.row.no-b.row.no);
        for(const {row:p,version} of nodes){
          points.push({...p,...(mode?{input:t.fixed.input,drive:t.fixed.drive}:{}),at:Date.parse(p.at)});
          versions[p.id]=version;
        }
        const raw=row.levels||t.laser["预设档位"];
        const powers=Array.isArray(raw)?raw.filter(n=>Number.isFinite(n)&&n>0):[];
        const step=row.step??.1;
        const s={...defaults,mode,batch,cell,id:++seq,uid:t.id,confirmedNew:true,source:t.laser,deviceId:x.cell.id,
          stage:t.stage,phase:+(t.stage==="assembled"),housing:housingOf(view,x.cell.id,t),visit:t.visit,laser:laserIndex(t.laser),started:Date.parse(t.at),points,versions,
          finished:t.open?null:Date.parse(t.finishedAt)||1,fixed:t.fixed||{},power:t.power??10,
          ambient:row.ambient??"",note:row.note||"",dual:!!row.dual,start:row.start??6.5,step,
          draft:{},voltage:Math.max(0,+((points.at(-1)?.voltage??(row.start??6.5)+step)-step).toFixed(6)),
          plan:powers?.length?3:0,custom:powers?.length?powers:defaults.custom,pos:0};
        const levels=powers?.length?powers:Array.from({length:11},(_,i)=>i+2);
        s.pos=Math.max(0,levels.findIndex(n=>!points.some(p=>p.nominal===n)));
        sessions.push(s);
      }
    }
  }
  // 未保存的输入与实测记录分开。模板修订、排序变化均不能把草稿移到别的设备或电池。
  const orphan=[];
  for(const d of saved.drafts||[]){
    const item=catalog.find(a=>a.id===d.deviceId);
    let s=sessions.find(t=>t.uid===d.uid);
    if(!s&&item&&d.empty&&(d.stage===item.stage||d.empty.phase===1&&item.stage==="welded")&&!item.tests.some(t=>t.id===d.uid)){
      s={...d.empty,batch:item.batch,cell:item.cell,id:++seq,phase:+(d.stage==='assembled'),housing:d.empty.housing??(d.stage==="assembled"?item.housing:""),laser:laserIndex(d.empty.source)};
      sessions.push(s);
    }
    if(s&&!s.finished&&canonical(s.versions)===canonical(d.versions))Object.assign(s,d.fields);
    else if(Object.values(d.fields.draft).some(v=>v!=null&&v!==""))orphan.push(d);
  }
  if(requested&&!catalog.some(item=>item.id===requested))throw Error("未找到指定电池，请同步后重新进入");
  if(!cellFor(config))Object.assign(config,{batch:0,cell:0});
  sessions.sort((a,b)=>b.started-a.started||b.visit-a.visit);
  function remember(ui){
    if(!state.cursor)return;
    const drafts=ui.sessions.filter(s=>!s.finished).map(s=>({
      uid:s.uid,deviceId:s.deviceId,stage:s.stage,versions:s.versions,empty:s.points.length?undefined:s,
      fields:{draft:s.draft,pos:s.pos,voltage:s.voltage,step:s.step,override:s.override}
    }));
    const pref={...ui.config,template:lasers[ui.config.laser]?.template};
    localStorage.setItem(storageKey,JSON.stringify({config:pref,cell:cellFor(pref)?.id,
      current:ui.sessions.find(s=>s.id===ui.current)?.uid,drafts:[...drafts,...orphan]}));
  }
  function init(s,levels){
    const a=cellFor(s),source=lasers[s.laser];
    check(source,"请先选择激光器");
    s.id=++seq;
    Object.assign(s,{uid:uuid(),deviceId:a.id,stage:s.phase?"assembled":"welded",housing:s.phase?a.housing:"",source,versions:{},levels});
  }
  // 首测和首点原子入队，版本不一致时不替换任何读数。
  async function commit(s,changed,end=false){
    const m=s.mode,kind=m?"curve":"test",point=m?"sample":"point";
    const op={id:uuid(),rows:[]},uid=s.uid;
    const {state:next,value}=await local(db=>{
      const v=project(db),exists=v.has(kind+":"+uid);
      const versions=Object.fromEntries(Array.from(v.values()).filter(x=>x.row.kind===point&&x.row.test===uid)
        .map(x=>[x.row.id,x.version]));
      check(canonical(versions)===canonical(s.versions),"测点已变更，保留输入并刷新核对");
      check(!v.has((m?"curveEnd:":"finish:")+uid)||s.finished,"页面测次已结束，请刷新核对");
      if(!exists){
        const assembly=v.get("assembly:"+s.deviceId);
        if(s.stage==="assembled"){
          check(s.housing===housingOf(v,s.deviceId),"外壳已变更，请核对后重新测试");
          // 没有独立封装表单。首点与首次封装一起提交，取消空测次不改变阶段。
          if(!assembly)op.rows.push({kind:"assembly",id:s.deviceId,at:iso(s.started),
            cooler:s.housing?{"散热结构型号":s.housing}:{"散热结构型号":"未登记",unrecorded:true}});
        }
        const current=v.get("template:"+s.source.template?.split(":")[0])?.row;
        check(current&&!current.removed&&current.item.id+":"+current.item.rev===s.source.template,
          "激光器模板已更新，请先核对本次读数并重新选择标定");
        const visit=1+Array.from(v.values()).filter(({row:r})=>r.kind===kind&&r.cell===s.deviceId&&(!m||r.mode===types[m])).length;
        op.rows.push({kind,id:uid,at:iso(s.started),visit,cell:s.deviceId,stage:s.stage,housing:s.housing,laser:s.source,
          note:s.note,ambient:s.ambient===""?null:s.ambient,...(m?{mode:types[m],fixed:s.fixed,power:s.power,
            dual:s.dual,start:s.start,step:s.step}:{levels:s.levels})});
      }
      let no=Math.max(0,...Object.keys(versions).map(k=>Number(k.split(".").pop())));
      for(const p of changed){
        p.no??=++no;
        const id=uid+"."+p.no;
        const prev=v.get(point+":"+id);
        if(prev){op.base=prev.version;op.reason="现场测点更正";}
        const row={kind:point,id,test:uid,no:p.no,at:prev?.row.at||iso(p.at)};
        if(!m)Object.assign(row,{nominal:p.nominal,input:p.input,drive:p.drive,output:p.output,vmpp:p.vmpp,
          voc:prev?.row.voc,impp:prev?.row.impp});
        else if(m===1)Object.assign(row,{voltage:p.voltage,current:p.current});
        else Object.assign(row,{time:p.time,sampledAt:p.sampledAt??p.at,output:p.output,temp:p.temp,inner:p.inner,laserTemp:p.laserTemp});
        op.rows.push(row);
      }
      if(end){
        op.rows.push({kind:m?"curveEnd":"finish",id:uid,at:iso(Date.now())});
        op.versions=versions;
      }
      enqueue(db,op,s.deviceId);
      const after=project(db);
      for(const p of changed){
        const id=uid+"."+p.no;
        versions[id]=after.get(point+":"+id).version;
      }
      return {versions,visit:after.get(kind+":"+uid).row.visit};
    });
    Object.assign(s,value);
    if(s.stage==="assembled")cellFor(s).stage="assembled";
    mark(next,false);void sync();
  }
  async function saveHousing(config,name){
    const item=cellFor(config);
    if(item.housing===name)return;
    const op={id:uuid(),rows:[{kind:"housing",id:item.id,name,at:iso(Date.now())}],
      base:item.housingVersion,reason:"登记或更换外壳"};
    const result=await local(db=>{
      const v=project(db);
      check(v.get("housing:"+item.id)?.version===item.housingVersion&&housingOf(v,item.id)===item.housing,
        "外壳已有更新，请同步刷新");
      enqueue(db,op,item.id);
      // 复用散热结构模板，换壳或清空当前片后仍可选旧型号。
      if(name&&!models.has(name)){
        const id=uuid();
        const record={id,name,kind:"cooler",rev:1,powers:[],condition:"",values:{"散热结构型号":name}};
        enqueue(db,{id:uuid(),rows:[{kind:"template",id,at:iso(Date.now()),item:record}]});
      }
    });
    item.housingVersion=op.id;item.housing=name;
    if(name)models.add(name);
    mark(result.state,false);void sync();
  }
  async function addLaser(name,wave,calibration,version){
    check(state.cursor,"请先在系统设置中配对并同步一次");
    const label=version?name+" · "+wave+" nm · "+version:name;
    const id=uuid(),item={id,name:label,kind:"laser",values:{"激光器编号":name,"波长 (nm)":String(wave)},
      powers:calibration.map(p=>p.nominal),rev:1,condition:"",...(calibration.length?{calibration}:{})};
    const op={id:uuid(),rows:[{kind:"template",id,at:iso(Date.now()),item}]};
    const result=await local(db=>enqueue(db,op));
    lasers.push({"激光器编号":name,"波长 (nm)":String(wave),template:id+":1","预设档位":item.powers,
      "标定版本":label+" · r1","标定表":item.calibration});
    mark(result.state,false);void sync();
  }
  return {groups,lasers,init,cellFor,commit,remember,sync,addLaser,models,saveHousing,orphan,
    get status(){return status;},ui:{config,sessions,current:!requested&&sessions.find(s=>s.uid===saved.current&&!s.finished)?.id}};
}
