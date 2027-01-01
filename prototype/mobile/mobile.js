// 独立打开时使用虚构数据。共享入口必须先连接本机工作区。
"use strict";
const $=id=>document.getElementById(id);
const app=$("app"),sheet=$("sheet");
const shared=!!document.body.dataset.shared;
let live,busy=false;
const storeKey="guangji-mobile-prototype-1";
const modes=["常规","I-V","稳定性"];
let batches=["01 盘 · 第 1 批","01 盘 · 第 2 批","02 盘 · 第 1 批"];
const devices=["20 W · 1550 nm","10 W · 808 nm","12 W · 1064 nm"];
const versions=["初次标定","第二次标定"];
const plans=["2–12 W · 步长 1 W","2–18 W · 步长 2 W","2、5、10 W"];
const boards={Al:"铝基板",Cer:"陶瓷基板",Cu:"薄铜陶瓷基板"};
let cells=[["Al-001","Al-002","Al-003","Cer-004","Cer-005","Cu-006"],["Al-007","Cer-008","Cu-009"],["Al-001","Cu-002","Cer-003"]];
const initial={config:{phase:1,batch:0,cell:2,mode:0,laser:0,version:1,plan:0,custom:[2,5,10],power:10,
  start:6.5,step:0.1,dual:false,ambient:"",note:""},sessions:[],current:null};
let state=initial,stored=true;
if(!shared)try{state=JSON.parse(localStorage.getItem(storeKey))||initial;}catch{stored=false;}
let c=state.config;
const current=()=>state.sessions.find(s=>s.id===state.current);
const code=s=>cells[s.batch][s.cell];
const board=s=>live?escapeText(live.cellFor(s).board["基板型号"]):boards[code(s).split("-")[0]];
const full=s=>live?live.cellFor(s).code:"PC-2612-"+(s.batch===2?"02":"01")+"-"+code(s);
const symbol={
  right:"M9 5l7 7-7 7",left:"M15 5l-7 7 7 7",arrow:"M3 12h17m-7-7 7 7-7 7",
  close:"M6 6l12 12M18 6 6 18",check:"m4 12 5 5L20 6",
  local:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6",
  time:"M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2",edit:"m4 16 12-12 4 4-12 12-5 1zM14 6l4 4",
  down:"m6 9 6 6 6-6"
};
const icon=id=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${symbol[id]}"/></svg>`;
const logo=`<div class="logo"><svg viewBox="0 0 40 28" aria-hidden="true"><g transform="skewX(-29)" fill="#245eea"><rect x="15" width="7" height="27" rx="2" fill="#87c0ff"/><rect x="24.5" width="7" height="27" rx="2" fill="#438bff"/><rect x="34" width="7" height="27" rx="2"/></g></svg>光电池管理系统</div>`;
const escapeText=x=>String(x??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
const fmt=(value,d=2)=>Number.isFinite(value)?value.toFixed(d):"—";
const num=x=>String(x??"").trim()===""?null:Number(x);
const round=x=>Math.round(x*1e6)/1e6;
const eta=p=>p.input>0 && p.output!=null?100*p.output/p.input:null;
const elapsed=s=>Math.max(0,(Date.now()-s.started)/60000);
const minutes=x=>Number(x.toFixed(2));
// 计时显示时分秒，曲线和明细按实际经过分钟显示。
function clockText(value){
  const seconds=Math.floor(value*60+1e-8);
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60]
    .map(x=>String(x).padStart(2,"0")).join(":");
}
function previousTests(s){
  return state.sessions.filter(x=>x.batch===s.batch&&x.cell===s.cell&&x.mode===s.mode&&x.phase===s.phase);
}
function recordsFor(s){
  const tests=previousTests(s);
  modal(code(s)+" · "+modes[s.mode]+"记录",tests.map((t,i)=>
    '<button class="choice" data-do="record:'+t.id+'"><span>第 '+(t.visit??tests.length-i)+' 次 · '+(t.finished?"已完成":"进行中")+
    '<small>'+new Date(t.started).toLocaleString("zh-CN")+(t.mode?" · "+t.fixed.input+" W":"")+
    '</small></span>'+t.points.length+' 个测点'+icon("right")+'</button>').join(""));
}
let timer;
function notify(msg){
  clearTimeout(timer); $("notice").textContent=msg; $("notice").hidden=false;
  timer=setTimeout(()=>$("notice").hidden=true,2100);
}
function persist(){
  try{if(live)live.remember(state);else localStorage.setItem(storeKey,JSON.stringify(state));stored=true;}
  catch{stored=false;notify("浏览器未能保存，关闭页面会丢失数据");}
  if($("status")) $("status").innerHTML=statusMark();
}
function statusMark(){return live?(stored?live.status:"草稿未保存"):stored?icon("local")+"仅本机":"仅当前页";}
function header(title="",back="home"){
  return `<header>${title?`<button class="nav" data-do="${back}">${icon("left")}${title}</button>`:logo}
    <span id="status" class="status">${statusMark()}</span></header>`;
}
const link=(label,act)=>`<button class="textlink" data-do="${act}">${label}${icon("right")}</button>`;
const row=(label,value,act)=>`<button class="row" data-do="${act}"><span>${label}</span><span class="value"><strong>${value}</strong>${icon("right")}</span></button>`;
const primary=(label,act)=>`<button class="primary" data-do="${act}">${label}${icon("arrow")}</button>`;
const segment=(options,i,act)=>`<div class="segment">${options.map((x,k)=>`<button data-do="${act}:${k}" aria-pressed="${i===k}" class="${i===k?"on":""}">${x}</button>`).join("")}</div>`;
function input(id,v="",placeholder="选填"){
  return `<input id="${id}" autocomplete="off" inputmode="decimal" enterkeyhint="next" placeholder="${placeholder}" value="${escapeText(v)}">`;
}
function field(label,id,unit,value="",placeholder){
  return `<label class="reading"><span>${label}</span>${input(id,value,placeholder)}<em>${unit}</em></label>`;
}
function display(html){
  sheet.close(); app.innerHTML=html; fit(); window.scrollTo(0,0);
}
let accept;
function modal(title,body,fn){
  accept=fn;
  sheet.innerHTML=`<div class="subhead"><h2 id="sheetTitle">${title}</h2><button class="square" aria-label="关闭" data-do="close">${icon("close")}</button></div>
    ${body}<p role="alert" class="error" id="modalError"></p>${fn?primary("确定","accept"):""}`;
  if(!sheet.open)sheet.showModal();
  sheet.scrollTop=0;
}
function check(ok,message){if(!ok)throw Error(message);}
function read(id,label,min=0,optional=false){
  const x=num($(id).value);
  if(x===null && optional)return null;
  check(Number.isFinite(x)&&x>=min,"请检查"+label);
  return x;
}
function choices(title,items,selected,fn,extra=""){
  modal(title,items.map((x,i)=>`<button class="choice ${selected===i?"on":""}" data-do="choose:${i}"><span>${x}</span>${selected===i?icon("check"):icon("right")}</button>`).join("")+extra);
  accept=fn;
}
// 示例标定表只用于演示，不向正式系统写入，也不对缺失档位插值。
const laserFor=s=>s.source||live?.lasers[s.laser];
const laserName=s=>live?(laserFor(s)?escapeText(laserFor(s)["激光器编号"]+" · "+laserFor(s)["波长 (nm)"]+" nm"):"请选择或新增"):escapeText(catalog[s.laser].name);
function calibrationName(s){
  if(!live)return escapeText(catalog[s.laser].list[s.version].name);
  const label=laserFor(s)?.["标定版本"]||"手动填写";
  const prefix=laserName(s)+" · ";
  return escapeText(label).startsWith(prefix)?escapeText(label).slice(prefix.length):escapeText(label);
}
function seedRef(s,n){
  if(live){
    const p=laserFor(s)?.["标定表"]?.find(a=>a.nominal===n);
    return {drive:p?.drive??null,input:p?.input??null};
  }
  const power=[2,3,4,5,6,7,8,9,10,11,12,14,16,18];
  const k=power.indexOf(n);
  if(k===-1||n>[18,10,12][s.laser])return {drive:null,input:null};
  const amps=[.75,1.10,1.46,1.83,2.18,2.54,2.9,3.25,3.6,3.96,4.33,5.06,5.8,6.58];
  const watts=[1.98,3.02,3.96,5.03,6.01,6.97,8.03,9.01,9.88,11.04,11.91,13.86,15.9,17.92];
  return {drive:round(amps[k]+s.laser*.22),input:round(watts[k]+(s.version?0:.07)-s.laser*.03)};
}
function plan(s){
  if(s.levels?.length)return s.levels;
  return [Array.from({length:11},(_,i)=>i+2),Array.from({length:9},(_,i)=>i*2+2),[2,5,10],s.custom][s.plan];
}
// 目录按编号和波长归组。测次仍引用具体模板修订，不能用显示顺序替代模板 ID。
let catalog=[],cursor=0,edition=0;
function buildCatalog(){
 if(!live){
   catalog=state.catalog??=devices.map((name,i)=>({name,list:versions.map((v,j)=>({name:v,
     rows:[2,3,4,5,6,7,8,9,10,11,12,14,16,18].map(n=>({n,...seedRef({laser:i,version:j},n)})).filter(p=>p.input!=null)
   }))}));
   return;
 }
 catalog=[];
 live.lasers.forEach((l,index)=>{
   const id=l["激光器编号"],wave=+l["波长 (nm)"],name=id+" · "+wave+" nm";
   let a=catalog.find(a=>a.id===id&&a.wave===wave);
   if(!a){a={id,wave,name,list:[]};catalog.push(a);}
   const label=l["标定版本"];
   a.list.push({index,name:label.startsWith(name+" · ")?label.slice(name.length+3):label,
     rows:(l["标定表"]||[]).map(p=>({n:p.nominal,drive:p.drive,input:p.input}))});
 });
}
const selectedDevice=()=>live?catalog.findIndex(a=>a.list.some(v=>v.index===c.laser)):c.laser;
const selectedVersion=()=>live?catalog[selectedDevice()]?.list.findIndex(v=>v.index===c.laser):c.version;
function useVersion(i,j){
 c.laser=live?catalog[i].list[j].index:i;c.version=j;setup();
}
function ref(s,n){
 if(live)return seedRef(s,n);
 const p=catalog[s.laser]?.list[s.version]?.rows.find(a=>a.n===n);
 return {input:p?.input??null,drive:p?.drive??null};
}
function pickLaser(version){
 const d=selectedDevice(),extra='<button class="choice" data-do="newLaser">＋ 新增激光器</button><button class="choice" data-do="catalog">管理激光器与标定 →</button>';
 if(version&&d>=0)return choices("标定版本",catalog[d].list.map(v=>escapeText(v.name)),selectedVersion(),k=>useVersion(d,k),extra);
 choices("激光器",catalog.map(a=>escapeText(a.name)),d,k=>useVersion(k,k===d?selectedVersion():catalog[k].list.length-1),extra);
}

const phase=["焊后","完整封装"];
const housingInfo=s=>phase[s.phase]+(s.phase?" · "+escapeText(s.housing||"外壳未填"):"");
const housing=()=>live?live.cellFor(c)?.housing:state.housings?.[full(c)];
const groupKey=s=>live?live.groups[s.batch].tray+"/"+live.groups[s.batch].id:batches[s.batch];
const previousHousing=()=>c.lastTray===groupKey(c)?c.lastHousing:"";
async function setHousing(name){
 busy=true;
 try{
   if(live){
     check(!state.sessions.some(s=>s.phase&&!s.finished&&s.batch===c.batch&&s.cell===c.cell&&s.housing!==name),
       "请先结束当前封装测试再换壳");
     await live.saveHousing(c,name);
   }
   else{
     (state.housings??={})[full(c)]=name;
     const models=state.models??=[];
     if(name&&!models.includes(name))models.unshift(name);
   }
   c.lastHousing=name;c.lastTray=groupKey(c);setup();
 }finally{busy=false;}
}
function caseField(){
 if(!c.phase)return "";
 const value=housing();
 const lastCase=previousHousing();
 if(!value&&lastCase)return `<div class="quickCase"><button data-do="case">外壳型号</button><button class="repeat" data-do="reuse">沿用 ${escapeText(lastCase)}</button><button data-do="case">选择 ${icon("right")}</button></div>`;
 return row("外壳型号",value?escapeText(value):"<small>选择或新增 · 选填</small>","case");
}
function chooseHousing(){
 const sel=housing(),models=live?[...live.models]:state.models||[];
 choices("外壳型号 · "+code(c),models.map(x=>escapeText(x)),models.indexOf(sel),k=>setHousing(models[k]),
 `<button class="choice textlink" data-do="customCase">＋ 新增外壳型号</button>
 ${sel?'<button class="choice" data-do="clearCase">清除此片的型号</button>':""}<p>仅用于当前电池，已有测试记录保持原值。</p>`);
}
const icon2=(d)=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const navEntries=[["home","性能测试","M2 12h5l3-8 4 16 3-8h5"],["history","测试记录","M4 6a10 10 0 1 1-1 9M3 2v6h6M12 7v6l4 2"],["catalog","激光器与标定","M3 7h8M15 7h6M3 17h3m4 0h11M15 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M10 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0"]];
function nav(section){
 const a=$("side");
 const sample=current()||c;
 a.innerHTML=`<div class="blocks">${navEntries.map(([k,title,d])=>`<button ${section===k?'class="on"':""} data-do="${k}">${icon2(d)}${title}</button>`).join("")}</div>`+
 (section==="catalog"?`<div class="sidebarTitle">激光器 <span>${catalog.length} 台</span></div>${catalog.map((item,i)=>`<button class="part ${i===cursor?"on":""}" data-do="device:${i}"><b>${escapeText(item.name)}</b><small>${item.list.length} 个标定版本</small></button>`).join("")}`:
 section==="history"?`<div class="sidebarTitle">全部记录 <span>${state.sessions.length} 次</span></div><p>按测试时间从新到旧排列。</p>`:
 !batches.length?"":`<div class="sidebarTitle">取片批次 <span>${cells[sample.batch].length} 片</span></div>
 <button class="batch" data-do="batch">${batches[sample.batch]}${icon("down")}</button>
 ${cells[sample.batch].map((id,i)=>`<button class="part ${sample.cell===i?"on":""}" data-do="part:${i}"><span><b>${id}</b><small>${board({...sample,cell:i})}</small></span>${sample.cell===i?icon('check'):""}</button>`).join("")}`);
 if(current())a.querySelectorAll(".batch,.part").forEach(btn=>btn.disabled=true);
}
function archiveUrl(s){
 return "/manage?cell="+encodeURIComponent(live.cellFor(s).id)+"&mode="+["regular","iv","stability"][s.mode];
}
function frame(where,html){
 const navLink=document.querySelector('#pcBar a[href^="/manage"]');
 const focus=where==="records"?dataSession:current()||c;
 if(navLink&&live)navLink.href=batches.length?archiveUrl(focus):"/manage";

 const section=where==="catalog"?"catalog":where==="history"||where==="records"?"history":"home";
 document.body.dataset.page=where;
 nav(section);
 display(html);
}
function tableOf(rows){
 return `<div class="gridTable"><table><thead><tr><th>名义档位 (W)</th><th>驱动电流 (A)</th><th>入射功率 (W)</th></tr></thead><tbody>${rows.map(p=>`<tr><td>${p.n}</td><td>${fmt(p.drive)}</td><td>${fmt(p.input)}</td></tr>`).join("")}</tbody></table></div>`;
}
function setup(){
 state.current=null;
 const assembled=live?.cellFor(c)?.stage==="assembled";
 if(assembled)c.phase=1;
 persist();
 if(!batches.length){
   frame("home",'<div class="empty">暂无已焊接电池，请在「取片与焊接」完成绑定并同步。<p><a href="/settings">设备配对与同步</a></p>'+link("激光器与标定","catalog")+'</div>');
   return;
 }
 const old=previousTests(c),u=old.find(t=>!t.finished);
 const powers=c.mode?[c.power]:plan(c);
 const points=powers.map(n=>({n,...ref(c,n)}));
 const missing=points.filter(p=>!p.input).map(p=>p.n);
 const gaps=missing.length>0;
 const warning=live&&!laserFor(c)?'<p class="warn">请先选择或新增激光器。</p>':gaps?'<p class="warn">'+missing.join("、")+' W 档缺少标定，请手动填写或更换版本。</p>':"";
 const change=assembled?"<strong>完整封装</strong>":segment(phase,c.phase,"phase");
 const actions=`${row("激光器",laserName(c),"laser")}${row("标定版本",calibrationName(c),"version")}
 ${c.mode?row("固定光功率",c.power+" W 档","power"):row("功率档位",plans[c.plan]||"自定义 · "+c.custom.length+" 档","plan")}
 ${c.mode===1?row("负载电压",c.start+" V · −"+c.step+" V","volts"):""}
 ${row("其他条件",[c.ambient!==""?c.ambient+" ℃":"",c.mode===2&&c.dual?"双探针":"",c.note?"已备注":""].filter(Boolean).join(" · ")||"<small>选填</small>","more")}`;
 const startButton=primary(u?"继续或重新测试":old.length?"查看记录或复测":"开始测试","begin");
 const head=`<div class="hero"><h1>${full(c)}</h1><small>${board(c)}　 /　${batches[c.batch]}</small></div>`;
 frame("home",`<div class="onlyPC top">${segment(["常规测试","I-V 测试","稳定性测试"],c.mode,"mode")}${live?'<a class="jump" href="'+archiveUrl(c)+'">查看单片档案 ›</a>':""}</div>
 <div class="onlyPC">${head}</div>
 <div class="onlyPhone"><div class="hero"><h1>测试准备</h1><small>封装与测试</small></div>
 <div class="subhead"><button class="textlink" data-do="history">${icon("time")}测试记录</button><button class="textlink" data-do="catalog">激光器与标定 ${icon("right")}</button></div>
 ${segment(modes,c.mode,"mode")}${row("取片批次",batches[c.batch],"batch")}${row("电池编号",code(c)+" <small>"+board(c)+"</small>","cell")}</div>
 <div class="columns"><div class="params">
 <div class="caption onlyPC"><h2>测试条件</h2>${old.length?link("已有 "+old.length+" 次","mine"):""}</div>
 <div class="phase"><span>测试阶段</span>${change}</div>${caseField()}${actions}
 ${warning}<div class="run">${startButton}</div><p class="preview">${live?'<button data-do="sync">同步并刷新 · <span id="status">'+statusMark()+'</span></button>':"虚构标定，仅供界面试用"}</p></div>
 <section class="rightCol onlyPC">
 <div class="caption"><h2>标定预览 <small>${points.length} 档</small></h2>${link("管理标定","catalog")}</div>
 ${tableOf(points)}<p class="explain">${gaps?"未标定的档位以横线表示。":"按标定电流调节激光器，实际入射功率可在录入时更正。"}</p>
 </section></div>`);
}
function openCatalog(){
 state.current=null;persist();cursor=Math.max(0,selectedDevice());edition=Math.max(0,selectedVersion()??0);drawCatalog();
}
function drawCatalog(){
 if(!catalog.length)return frame("catalog",header("激光器与标定")+'<p class="empty">暂无激光器，请添加第一台设备。</p>'+primary("新增激光器","fresh"));
 const a=catalog[cursor],v=a.list[edition];
 frame("catalog",`<div class="top"><button class="jump onlyPhone" data-do="home">${icon("left")}返回</button>
 <h2>激光器与标定</h2><button class="solid" data-do="fresh">＋ 新增激光器</button></div>
 <div class="onlyPhone">${row("激光器",escapeText(a.name),"browse")}</div>
 <div class="catContent">
 <div class="catHead"><div><h1>${escapeText(a.name)}</h1><p>历史测次沿用当时的标定值</p></div><button class="outline" data-do="calibrate">＋ 新增标定版本</button></div>
 <div class="catalogGrid"><div><h2>标定版本</h2>${a.list.map((v,i)=>`<button class="ver ${i===edition?"on":""}" data-do="edition:${i}"><b>${escapeText(v.name)} ${cursor===selectedDevice()&&i===selectedVersion()?'<small class="using">使用中</small>':""}</b><small>${v.rows.length} 个功率档位</small></button>`).reverse().join("")}</div>
 <div><div class="caption"><h2>电流与光功率对照表</h2><button class="textlink" data-do="apply">用于测试 ${icon('right')}</button></div>
 ${tableOf(v.rows)}</div></div></div>`);
}
function newCal(fresh,quick=false){
 const device=catalog[cursor];
 const label=fresh?"新增激光器":"新增标定版本";
 const defaultRows=fresh?"":device.list[edition].rows.map(p=>[p.n,p.drive,p.input].join("\t")).join("\n");
 modal(label,`<p>${fresh?"填写设备名称，标定表可稍后补充。":escapeText(device.name)+" · 已带入当前表格，请修改后保存。"}</p>
 ${fresh?'<label class="reading">设备名称<input id="laserId" maxlength="28" placeholder="例如 20 W"></label>'+field("波长","wave","nm",1550):""}
 <label class="reading">版本名称<input id="ver" required maxlength="32" placeholder="填写标定名称" value="${fresh?"初次标定":""}"></label>
 <p>从 Excel 粘贴三列，每行依次为名义档 W、驱动电流 A、实际光功率 W。</p>
 <textarea id="cal" rows="7" placeholder="2    0.75    1.98">${defaultRows}</textarea>`,async()=>{
 const name=$("ver").value.trim();check(name,"请填版本名称");
 const raw=$("cal").value.trim();
 const rows=!raw&&fresh?[]:raw.split(/\r?\n/).map(str=>{
   const n=str.trim().split(/[\s,，]+/).map(Number);
   check(n.length===3&&n.every(v=>Number.isFinite(v)&&v>0),"每行需要三个正数");
   return {n:n[0],drive:n[1],input:n[2]};
 });
 check(new Set(rows.map(p=>p.n)).size===rows.length,"同一档位不能重复");

 const id=fresh?$("laserId").value.trim():device.id,wave=fresh?read("wave","波长",1):device.wave;
 const label=id+" · "+wave+" nm";
 if(fresh){
   check(id,"请填写设备名称");
   check(!catalog.some(a=>a.name===label),"此激光器已存在，请添加新版本");
 }else check(!device.list.some(v=>v.name===name),"此版本名称已使用");
 busy=true;
 try{
   if(live){
     await live.addLaser(id,wave,rows.map(({n,drive,input})=>({nominal:n,drive,input})),name);
     buildCatalog();
     cursor=catalog.findIndex(a=>a.id===id&&a.wave===wave);
     edition=catalog[cursor].list.length-1;
   }else{
     if(fresh)cursor=catalog.push({id,wave,name:label,list:[]})-1;
     edition=catalog[cursor].list.push({name,rows})-1;
     persist();
   }
   if(quick)useVersion(cursor,edition);else drawCatalog();
 }finally{busy=false;}
 });
}

function selectCell(s,action){
  choices("选择电池 · "+batches[s.batch],cells[s.batch].map((x,i)=>
    x+"　"+board({...s,cell:i})+"<small>"+full({...s,cell:i})+"</small>"),s.cell,action);
}
function configure(key){
  const opts={batch:["取片批次",batches]};
  if(opts[key]){
    const [title,list]=opts[key];
    choices(title,list,c[key],i=>{c[key]=i;if(key==="batch")c.cell=0;setup();});
  }else if(key==="cell")selectCell(c,i=>{c.cell=i;setup();});
  else if(key==="plan")choices("功率档位",[...plans,"自定义 · "+c.custom.join(" / ")+" W"],c.plan,i=>{
    if(i!==3){c.plan=i;setup();return;}
    modal("自定义档位",`<p>按测试顺序填写名义功率（W），用逗号或空格分隔。</p>
    <label class="reading"><input id="powers" value="${c.custom.join(", ")}"></label>`,()=>{
      const ns=$("powers").value.trim().split(/[,，、\s]+/).map(Number);
      check(ns.length<=60&&ns.every(x=>Number.isFinite(x)&&x>0)&&ns.length===new Set(ns).size,"请输入不重复的正数，最多 60 档");
      c.custom=ns;c.plan=3;setup();
    });
  });
  else if(key==="power")modal("固定光功率",field("名义档位","fixed","W",c.power,"必填")+"<p>开始前可核对和修改实际入射光功率。</p>",()=>{
    c.power=read("fixed","功率",.000001);setup();
  });
  else if(key==="volts")modal("恒压模式",field("起始电压","start","V",c.start)+field("每步降低","step","V",c.step),()=>{
    const start=read("start","起始电压",.000001),step=read("step","步长",.000001);
    check(step<=start,"步长不能大于起始电压");Object.assign(c,{start,step});setup();
  });
  else modal("其他条件",field("环境温度","ambient","℃",c.ambient)+
    (c.mode===2?`<label class="reading">内外双温度探针<input type="checkbox" id="dual" class="checkbox" ${c.dual?"checked":""}></label>`:"")+
    `<label class="reading">备注<input type="text" id="note" maxlength="80" placeholder="选填" value="${escapeText(c.note)}" style="text-align:right"></label>`,()=>{
      c.ambient=read("ambient","环境温度",-273.15,true)??"";c.note=$("note").value.trim();
      if(c.mode===2)c.dual=$("dual").checked;setup();
    });
}
function begin(){
  const blocking=state.sessions.find(s=>!s.finished&&s.batch===c.batch&&s.cell===c.cell&&s.phase!==c.phase);
  if(blocking)return modal("请先结束已有测试",'<p>'+housingInfo(blocking)+" · "+modes[blocking.mode]+'测试</p>'+primary("继续原测试","resume:"+blocking.id));
  const tests=previousTests(c);
  const unfinished=tests.find(s=>!s.finished);
  if(unfinished){
    modal("已有未完成测试",`<p>${code(c)} · ${modes[c.mode]}测试 · ${unfinished.points.length} 个测点</p>
      <p>继续将沿用原来的测试条件和草稿。</p>${primary("继续原测试","resume:"+unfinished.id)}
      ${tests.length>1?link("查看全部测次","mine"):""}
      <button class="choice" data-do="finishOld:${unfinished.id}">结束原测试并使用新条件</button>`);
    return;
  }
  if(tests.length){
    const last=tests[0];
    modal(code(c)+" · 已有"+modes[c.mode]+"测试",
      "<p>"+batches[c.batch]+" · 最近一次 "+last.points.length+" 个测点</p>"+
      primary("查看上次数据","record:"+last.id)+
      (tests.length>1?'<button class="choice" data-do="mine">查看全部测次'+icon("right")+'</button>':"")+
      '<button class="choice" data-do="retest">新建复测'+icon("right")+'</button>');
    return;
  }
  beginNew();
}
function beginNew(){
  if(live&&!laserFor(c))return pickLaser(false);
  if(!c.mode)return startSession({});
  const r=ref(c,c.power);
  modal("核对固定光功率",`<p>${c.power} W 档 · ${laserName(c)} · ${calibrationName(c)}</p>`+
    field("驱动电流","amps","A",r.drive)+field("实际入射","watts","W",r.input,"必填")+
    (c.mode===2?"<p>确认后开始计时。可在记录时手动调整分钟数。</p>":""),()=>{
      startSession({drive:read("amps","驱动电流",0,true),input:read("watts","入射功率",.000001)});
    });
}
function startSession(fixed){
  const id=(state.sessions[0]?.id??0)+1;
  const s={...c,housing:c.phase?housing()||'':'',id,fixed,confirmedNew:true,started:Date.now(),points:[],pos:0,voltage:c.start,draft:{}};
  if(live)live.init(s,plan(c));
  if(s.housing){c.lastHousing=s.housing;c.lastTray=groupKey(c);}
  // 共享版 init 分配最终序号，历史记录按时间排列，首行不一定是最大序号。
  state.sessions.unshift(s);state.current=s.id;persist();measure();
}

function actual(s){return s.mode?s.fixed:{...ref(s,plan(s)[s.pos]),...s.override};}
function measure(focus=false){
  const s=current(), d=s.draft, n=plan(s)[s.pos], r=actual(s);
  const title=s.mode?s.power+" W 档 · "+r.input+" W":n+" W 档";
  const arrow=(act,disabled,t)=>`<button data-do="${act}" aria-label="${t}" ${disabled?"disabled":""}>${icon(act==="prev"?"left":"right")}</button>`;
  const metric=(name,val,u,change)=>`<div><small>${name}</small><button data-do="${change||"conditions"}"><b>${val}</b>${u}${change?icon("edit"):""}</button></div>`;
  const iv=s.mode===1, timed=s.mode===2;
  const last=s.points.at(-1);
  const previous=last ? (iv?last.voltage+" V · "+last.current+" A":timed?minutes(last.time)+" min · "+last.temp+" ℃":last.nominal+" W 档 · "+last.output+" W"):"";
  dataSession=s;frame("entry",header(phase[s.phase]+" · "+modes[s.mode]+"测试")+`<div class="cell"><b>${code(s)}</b><span>${board(s)} · ${batches[s.batch].split(" · ")[0]}</span>${link("切换","switch")}</div>
    <div class="fillGrid"><section><section class="panel">
      <div class="edge">
        ${s.mode?"<small>固定入射</small>":arrow("prev",!s.pos,"上一档")}
        <button aria-label="${s.mode?"查看测试条件":"选择功率档位"}" data-do="${s.mode?"conditions":"levels"}">${title}</button>
        ${s.mode?"<small>"+fmt(r.drive)+" A</small>":arrow("next",s.pos===plan(s).length-1,"下一档")}
      </div>
      <div class="metrics">
      ${iv?metric("负载电压",volts(s.voltage),"V","voltage")+metric("每步降低",s.step,"V","voltage"):
        timed?metric("已运行",'<span id="clock">'+clockText(elapsed(s))+'</span>',"","time")+metric("上次记录",s.points.length?clockText(s.points.at(-1).time):"—",""):
        metric("驱动电流",fmt(r.drive),"A","incident")+metric("入射光功率",r.input??"—","W","incident")}
      </div>
    </section>
    <form id="read" autocomplete="off">
      <label class="mainField">${iv?"输出电流":timed?"输出电功率":"最大输出功率"}
        <span class="entry">${input("reading",d.reading,"输入读数")}${iv?"A":"W"}</span></label>
      ${timed?field(s.dual?"外部温度":"电池温度","temp","℃",d.temp,"必填")+
        (s.dual?field("内部温度","inner","℃",d.inner,"必填"):"")+
        field("激光器温度","laserTemp","℃",d.laserTemp)+
        row("记录时间",d.time!=null?minutes(d.time)+" min":"自动","time"):
        iv?"":field("MPPV","vmpp","V",d.vmpp)}
      <div class="summary"><span>${iv?"输出电功率":"转换效率"}</span><strong id="result"></strong></div>
    </form>
    ${last?`<button class="previous" data-do="data"><span>上个测点</span><b>${previous}</b>${icon("right")}</button>`:""}
    <footer>${primary(saveLabel(s),"save")}
    <div class="buttons"><button data-do="data">已测数据</button><button data-do="finish">完成并换片</button></div>
    <button class="preview" data-do="conditions">${laserName(s)} · ${calibrationName(s)}${live?"":" · 试用"}</button></footer></section><section class="rightCol"><div class="caption"><h2>已测数据 <small>${s.points.length} 点</small></h2>${link("表格与曲线","data")}</div>${table(s)}</section></div>`);
  $("read").oninput=e=>{
    d[e.target.id]=e.target.value;
    if(timed&&d.time==null){d.time=elapsed(s);d.sampledAt=Date.now();$("read").querySelector(".value strong").textContent=minutes(d.time)+" min";}
    persist();result();
  };
  $("read").onsubmit=e=>{e.preventDefault();dispatch("save");};
  $("read").onkeydown=e=>{
    if(e.key!=="Enter")return;
    e.preventDefault();
    if(timed&&e.target.id==="reading")$("temp").focus();
    else if(timed&&s.dual&&e.target.id==="temp")$("inner").focus();
    else dispatch("save");
  };
  result();
  if(focus)$("reading").focus({preventScroll:true});
}
function result(){
  const s=current(), out=num($("reading").value);
  const value=s.mode===1?(out==null?null:s.voltage*out):eta({input:actual(s).input,output:out});
  $("result").textContent=Number.isFinite(value)&&value>=0?fmt(value,s.mode===1?3:2)+(s.mode===1?" W":"%"):"—";
}
function volts(v){return v===Number(v.toFixed(2))?fmt(v):v;}
function saveLabel(s){
  if(s.mode===2)return "保存本测点";
  if(s.mode===1)return s.voltage>0?"保存并进入 "+volts(Math.max(0,round(s.voltage-s.step)))+" V":"保存本测点";
  return nextLevel(s)===-1?"保存本档":"保存并进入下一档";
}
function nextLevel(s){
  return plan(s).findIndex((n,i)=>i>s.pos&&!s.points.some(p=>p.nominal===n));
}
function hasDraft(s){return Object.values(s.draft).some(v=>v!==""&&v!=null);}
function guard(s,fn){
  if(!hasDraft(s))return fn();
  modal("还有未保存的读数","<p>确认放弃当前输入？关闭此窗口可继续填写。</p>",()=>{
    s.draft={};persist();fn();
  });
}
function move(s,pos){
  if(pos===s.pos)return sheet.close();
  guard(s,()=>{s.pos=pos;s.override=null;persist();measure();});
}
function params(s,key){
  const r=actual(s);
  if(key==="conditions"){
    modal("本次条件",`<p>${full(s)} · ${batches[s.batch]} · ${housingInfo(s)}</p><p>${laserName(s)} · ${calibrationName(s)}</p>
      <p>${s.mode?s.power+" W 档 · "+s.fixed.input+" W 入射":plan(s).join(" / ")+" W"}</p>
      <p>${s.ambient!==""?"环境温度 "+s.ambient+" ℃":""} ${escapeText(s.note)}</p>
      <p>${live?"":"本页使用虚构标定，仅用于试用。"}返回准备页可切换条件，已开始的测试保留原配置。</p>`);
  }else if(key==="time"){
    modal("记录时间",field("经过时间","minutes","min",minutes(s.draft.time??elapsed(s)),"必填")+
      '<button class="textlink" data-do="auto">恢复自动计时</button><p>修改仅适用于本次读数，计时继续运行。</p>',()=>{
        s.draft.time=read("minutes","经过时间");s.draft.sampledAt??=Date.now();persist();measure();
      });
  }else if(key==="voltage"){
    modal("调整负载电压",field("当前电压","v","V",s.voltage)+field("步长","step","V",s.step),()=>{
      const v=read("v","当前电压"),step=read("step","步长",.000001);
      s.voltage=v;s.step=step;persist();measure();
    });
  }else{
    modal("本档实测条件",field("驱动电流","amps","A",r.drive)+field("实际入射","watts","W",r.input)+
      "<p>仅修改当前档位。缺少实际入射功率时不计算效率。</p>",()=>{
        s.override={drive:read("amps","驱动电流",0,true),input:read("watts","入射功率",0,true)};
        persist();measure();
      });
  }
}
async function commit(s,points=[],end=false){
  if(!live)return;
  busy=true;
  try{await live.commit(s,points,end);}
  finally{busy=false;}
}
async function savePoint(s){
  const r=actual(s), at=Date.now(), p={...r,at};
  const value=read("reading",s.mode===1?"输出电流":"输出功率");
  if(!s.mode)Object.assign(p,{nominal:plan(s)[s.pos],output:value,vmpp:read("vmpp","MPPV",0,true)});
  if(s.mode===1)Object.assign(p,{voltage:s.voltage,current:value});
  if(s.mode===2)Object.assign(p,{time:s.draft.time??elapsed(s),output:value,
    sampledAt:s.draft.sampledAt??at,temp:read("temp","电池温度",-273.15),inner:s.dual?read("inner","内部温度",-273.15):null,
    laserTemp:read("laserTemp","激光器温度",-273.15,true)});
  const axis=["nominal","voltage","time"][s.mode];
  const old=s.points.findIndex(q=>q[axis]===p[axis]);
  async function write(){
    const prev=live?null:structuredClone(s);
    if(old>=0)p.no=s.points[old].no;
    await commit(s,[p]);
    if(old>=0)s.points[old]=p;else s.points.push(p);
    const next=nextLevel(s),end=!s.mode?next===-1:s.mode===1?s.voltage===0:false;
    if(!s.mode&&next!==-1)s.pos=next;
    if(s.mode===1)s.voltage=Math.max(0,round(s.voltage-s.step));
    s.draft={};s.override=null;persist();
    if(!live&&!stored){Object.assign(s,prev);sheet.close();return;}
    measure(!end);
    notify(end?"已存本机，可查看数据或换片":"已存本机");
  }
  if(old>=0)modal("该测点已有读数","<p>要用当前读数替换原值吗？</p>",write);
  else await write();
}
function historyPage(){
  state.current=null;persist();
  frame("history",header("测试记录")+`<p class="info">${live?"本机与主库同步记录 · "+live.status:"仅保存在当前浏览器 · 试用数据"}</p>`+
    (state.sessions.map(s=>`<button class="choice" data-do="record:${s.id}"><span>${code(s)} · ${modes[s.mode]}测试 · ${housingInfo(s)}
      <small>${laserName(s)} · ${calibrationName(s)} · ${batches[s.batch]} · ${new Date(s.started).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})}</small></span>
      <small>${s.finished?"已结束":"进行中"} · ${s.points.length} 点</small>${icon("right")}</button>`).join("")||'<div class="empty">还没有测试记录</div>'));
}
function finish(s,change=false){
  guard(s,()=>{
    if(change){persist();selectCell(s,i=>{
      c={...c,batch:s.batch,cell:i};state.config=c;
      if(i===s.cell)return measure();
      if(!s.points.length)state.sessions=state.sessions.filter(x=>x!==s);
      setup();if(previousTests(c).length)begin();
    });return;}
    modal("完成本次测试",`<p>${code(s)} · ${modes[s.mode]} · ${s.points.length} 个测点</p>
      <p>${s.points.length?"已测数据将保留在测试记录中。下一片沿用测试条件，外壳按单片确认。":"尚无测点，结束后不保留空白测试。"}</p>
      ${primary("完成并选择下一片","another")}
      <button class="choice" data-do="done">结束并返回测试准备</button>`);
  });
}
async function complete(s,another){
  if(s.points.length)await commit(s,[],true);
  if(s.points.length)s.finished=Date.now();
  else state.sessions=state.sessions.filter(x=>x!==s);
  for(const key of Object.keys(c))if(key!=="lastHousing"&&key!=="lastTray")c[key]=s[key];
  if(s.housing){c.lastHousing=s.housing;c.lastTray=groupKey(s);}
  setup();
  if(another)selectCell(c,i=>{c.cell=i;setup();if(!c.phase||housing())begin();});
}

// 曲线用名义档位、设定电压或实际经过分钟。
const names={nominal:"档位 W",input:"入射 W",output:"输出 W",vmpp:"MPPV V",eta:"效率 %",voltage:"电压 V",
  current:"电流 A",time:"时间 min",temp:"电池 ℃",inner:"内部 ℃",laserTemp:"激光器 ℃",delta:"温差 ℃",drive:"电流 A"};
const val=(p,k)=>k==="eta"?eta(p):k==="delta"?(p.inner==null?null:p.inner-p.temp):p[k];
const columns=s=>[["nominal","input","output","vmpp","eta"],["voltage","current"],
  ["time","temp",...(s.dual?["inner","delta"]:[]),"output","eta","laserTemp"]][s.mode];
function table(s){
  const cols=columns(s);
  const rows=s.points.map((p,i)=>`<tr>${cols.map(k=>{
    const v=val(p,k);
    return `<td>${k==="time"?minuteLabel(v):["eta","delta"].includes(k)?fmt(v):v??"—"}</td>`;
  }).join("")}<td><button data-do="edit:${i}">更正</button></td></tr>`).join("");
  return `<div class="data"><table><thead><tr>${cols.map(k=>`<th>${names[k]}</th>`).join("")}<th></th></tr></thead>
    <tbody>${rows}</tbody></table>${rows?"":'<p class="empty">尚无已保存的测点</p>'}</div>`;
}
function chart(s,k){
  const xKey=["nominal","voltage","time"][s.mode];
  const pts=s.points.map(p=>[p[xKey],val(p,k)]).filter(a=>a.every(Number.isFinite)).sort((a,b)=>a[0]-b[0]);
  if(!pts.length)return '<p class="empty">暂无可绘制的数据</p>';
  const x0=pts[0][0],x1=pts.at(-1)[0],ys=pts.map(p=>p[1]),lo=Math.min(...ys),hi=Math.max(...ys);
  const rawStep=(hi-lo||Math.max(.04,Math.abs(hi)*.12))/4;
  const factor=10**Math.floor(Math.log10(rawStep));
  const step=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*factor>=rawStep)*factor;
  const bottom=Math.floor(lo/step)*step-(lo===hi?2*step:0),top=bottom+step*Math.max(4,Math.ceil((hi-bottom)/step));
  const x=v=>54+296*linearFraction(v,x0,x1),y=v=>192-158*(v-bottom)/(top-bottom);
  const label=v=>Math.abs(v)<1e-9?0:Number(v.toPrecision(5));
  const divisions=Math.round((top-bottom)/step);
  const grid=Array.from({length:divisions+1},(_,i)=>{
    const yy=bottom+i*step;

    return `<path d="M54 ${y(yy)} H350" stroke="#dce7e8" stroke-dasharray="4 3"/>
      <text x="47" y="${y(yy)+4}" text-anchor="end">${label(yy)}</text>
      `;
  }).join("");
  const marks=s.mode===2?minuteTicks(x0,x1):pts
    .filter((p,i)=>i===pts.length-1||(!(i%Math.ceil(pts.length/7))&&x1!==x0&&x(x1)-x(p[0])>=36))
    .map(p=>p[0]);
  const labels=marks.map(v=>`<text x="${x(v)}" y="211" text-anchor="middle">${s.mode===2&&x0===x1?minuteLabel(v):v}</text>`).join("");
  const path=pts.map(([a,b])=>x(a)+","+y(b)).join(" ");
  const cursor=pts.at(-1);
  return `<svg class="plot" viewBox="0 0 378 252" font-size="11" fill="#4c6978" role="img" aria-label="${names[k]}随${names[xKey]}变化">
    <defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="#317afe" stop-opacity=".23"/><stop offset="1" stop-color="#317afe" stop-opacity=".01"/></linearGradient></defs>
    <text x="4" y="15" font-size="13">${names[k]}</text>${grid}${labels}
    <polygon points="${x(x0)},192 ${path} ${x(x1)},192" fill="url(#wash)"/>
    <polyline points="${path}" stroke="#245eea" stroke-width="2.4" stroke-linejoin="round" fill="none"/>
    ${pts.map(([a,b],index)=>`<circle class="dot" data-index="${index}" cx="${x(a)}" cy="${y(b)}" r="3.8" stroke="#fff" stroke-width="1.5" fill="#245eea"><title>${s.mode===2?minuteLabel(a):label(a)} · ${label(b)}</title></circle>`).join("")}
    <text x="202" y="238" font-size="13" text-anchor="middle">${names[xKey]}</text></svg>
    <div class="inspect"><small>选中测点</small><b id="cursor">${describe(cursor,k,xKey)}</b></div>`;
}
function describe([x,y],k,xKey){
  const units=key=>names[key].split(" ")[1];
  return (xKey==="time"?minuteLabel(x):x)+" "+units(xKey)+"　·　"+(k==="eta"?fmt(y):round(y))+" "+units(k);
}
function bindPlot(s,k){
  const svg=app.querySelector(".plot");
  if(!svg)return;
  const key=["nominal","voltage","time"][s.mode];
  const dots=[...svg.querySelectorAll(".dot")];
  const list=s.points.map(p=>[p[key],val(p,k)]).filter(a=>a.every(Number.isFinite)).sort((a,b)=>a[0]-b[0]);
  function select(dot){
    for(const d of dots)d.classList.toggle("active",d===dot);
    $("cursor").textContent=describe(list[dot.dataset.index],k,key);
  }
  select(dots.at(-1));
  svg.onpointerdown=svg.onpointermove=e=>{
    if(e.type==="pointermove"&&e.pointerType!=="mouse"&&!e.buttons)return;
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const dist=d=>Math.hypot(p.x-d.cx.baseVal.value,p.y-d.cy.baseVal.value);
    select(dots.reduce((near,d)=>dist(d)<dist(near)?d:near));
  };
}
let dataSession,tab=0,metric="";
function dataView(s,which=0){
  dataSession=s;tab=which;
  const keys=[["eta"],["current"],["temp","eta","output","laserTemp",...(s.dual?["inner","delta"]:[])]][s.mode];
  if(!keys.includes(metric))metric=keys[0];
  const detail=tab?`<div class="data"><select aria-label="曲线指标" class="metric" id="metric" ${keys.length===1?"hidden":""}>${keys.map(k=>`<option value="${k}" ${k===metric?"selected":""}>${names[k]}</option>`).join("")}</select>
     ${chart(s,metric)}<p class="preview">${s.points.length} 个测点 · ${s.mode===2?"按实际经过时间绘制":"仅绘制有效值"}</p></div>`:"";
  frame("records",header("已测数据",current()?"return":"history")+
    `<h2>${code(s)} · ${modes[s.mode]}测试</h2><p class="info">${housingInfo(s)} · ${calibrationName(s)}</p><p class="info">${batches[s.batch]} · ${s.mode?s.fixed.input+" W 入射":laserName(s)} · ${s.finished?"已结束":"进行中"}</p>
    ${previousTests(s).length>1?link("切换测次 · 第 "+previousTests(s).slice(previousTests(s).indexOf(s)).length+" 次","past"):""}
    ${segment(["测点表格","曲线"],tab,"tab")}
    ${tab?detail:table(s)}
    <footer>${!tab&&!s.finished?'<button class="secondary" data-do="add">表格录入</button>':""}
    ${s.finished?primary("返回测试准备","home")+link("全部测试记录","history"):primary("继续测试","resume:"+s.id)}</footer>`);
  if(tab)bindPlot(s,metric);
  if($("metric"))$("metric").onchange=e=>{metric=e.target.value;dataView(s,1);};
}
// 常规表格整批录入未测档位，空行直接跳过，整表校验成功后才写入。
function bulk(s){
  if(s.mode)return editRow(s,-1);
  const rows=plan(s).filter(n=>!s.points.some(q=>q.nominal===n));
  if(!rows.length)return notify("档位已测完，请在测点表格中更正");
  modal("表格录入",`<p>仅列未测档位，可跨行填写，输出留空的行会跳过。</p>
    <div class="data"><table><thead><tr><th>档位 W</th><th>入射 W</th><th>输出 W</th><th>MPPV V</th></tr></thead><tbody>
    ${rows.map((n,i)=>`<tr><td>${n}</td><td>${input("in"+i,ref(s,n).input,"—")}</td>
      <td>${input("out"+i,"","填写")}</td><td>${input("mp"+i,"","—")}</td></tr>`).join("")}</tbody></table></div>`,async()=>{
    const additions=[];
    rows.forEach((n,i)=>{
      if(!$("out"+i).value.trim())return;
      additions.push({at:Date.now(),nominal:n,drive:ref(s,n).drive,input:read("in"+i,"入射功率",0,true),
        output:read("out"+i,"输出功率"),vmpp:read("mp"+i,"MPPV",0,true)});
    });
    check(additions.length,"请至少填写一项输出功率");
    await commit(s,additions);
    s.points.push(...additions);s.points.sort((a,b)=>plan(s).indexOf(a.nominal)-plan(s).indexOf(b.nominal));
    const pos=plan(s).findIndex(n=>!s.points.some(p=>p.nominal===n));
    if(pos>=0)s.pos=pos;
    s.override=null;persist();dataView(s);
  });
}
function editRow(s,index){
  const p=s.points[index]??{...s.fixed,at:Date.now(),voltage:s.voltage,time:elapsed(s)};
  const keys=columns(s).filter(k=>!["nominal","delta","eta"].includes(k));
  const fields=keys.map(k=>{
    const [label,unit]=names[k].split(" ");
    return field(label,k,unit,k==="time"?minutes(p.time):p[k],["input","laserTemp","vmpp"].includes(k)?"选填":"必填");
  }).join("");
  modal((index<0?"新增":"更正")+"测点"+(!s.mode?" · "+p.nominal+" W":""),fields,async()=>{
    const updated={...p};
    for(const k of keys){
      if(k==="time"&&$("time").value===String(minutes(p.time)))continue;
      updated[k]=read(k,names[k],["temp","laserTemp","inner"].includes(k)?-273.15:0,["input","laserTemp","vmpp"].includes(k));
    }
    const axis=["nominal","voltage","time"][s.mode];
    check(!s.points.some((q,i)=>i!==index&&q[axis]===updated[axis]),"该测点已经存在，请更正原记录");
    await commit(s,[updated]);
    if(index<0){
      s.points.push(updated);
      if(s.mode===1)s.voltage=Math.max(0,round(updated.voltage-s.step));
    }else s.points[index]=updated;
    persist();dataView(s);
  });
}
async function dispatch(key){
  if(busy)return;
  const [act,arg]=key.split(":"),i=Number(arg),s=current();
  try{
    switch(act){
      case "close":sheet.close();return;
      case "accept":case "choose":await accept(i);return;
      case "sync":await live.sync();
        if(live.status==="已同步")location.reload();
        else notify(live.status+" · 请在系统设置中检查同步状态");return;
      case "case":chooseHousing();return;
      case "reuse":await setHousing(previousHousing());return;
      case "clearCase":await setHousing("");return;
      case "customCase":modal("新增外壳型号",'<label class="reading">型号<input id="model" maxlength="80" placeholder="填写外壳型号"></label>',()=>{const x=$("model").value.trim();check(x,"请填写型号");return setHousing(x);});return;
      case "phase":c.phase=i;setup();return;
      case "part":c.cell=i;setup();return;
      case "catalog":openCatalog();return;
      case "device":cursor=i;edition=catalog[i].list.length-1;drawCatalog();return;
      case "edition":edition=i;drawCatalog();return;
      case "fresh":newCal(true);return;
      case "calibrate":newCal(false);return;
      case "apply":useVersion(cursor,edition);return;
      case "browse":choices("激光器",catalog.map(a=>escapeText(a.name)),cursor,k=>{cursor=k;edition=catalog[k].list.length-1;drawCatalog();});return;
      case "newLaser":newCal(true,true);return;
      case "laser":case "version":pickLaser(act==="version");return;
      case "home":setup();return;
      case "history":historyPage();return;
      case "mode":c.mode=i;setup();return;
      case "begin":begin();return;
      case "mine":recordsFor(c);return;
      case "retest":beginNew();return;
      case "past":recordsFor(dataSession);return;
      case "finishOld":{
        const old=state.sessions.find(x=>x.id===i);
        if(hasDraft(old)&&!confirm("结束后会放弃未保存的草稿，继续吗？"))return;
        if(old.points.length){await commit(old,[],true);old.finished=Date.now();}
        else state.sessions=state.sessions.filter(x=>x!==old);
        old.draft={};persist();beginNew();return;
      }
      case "resume":state.current=i;persist();measure();return;
      case "return":measure();return;
      case "levels":choices("选择名义档位",plan(s).map(n=>n+" W　<small>"+(s.points.some(p=>p.nominal===n)?"已测":ref(s,n).drive==null?"无标定，手动填写":ref(s,n).drive+" A")+"</small>"),s.pos,j=>move(s,j));return;
      case "next":case "prev":move(s,s.pos+(act==="next"?1:-1));return;
      case "time":case "voltage":case "incident":case "conditions":params(s,act);return;
      case "auto":delete s.draft.time;delete s.draft.sampledAt;persist();measure();return;
      case "save":await savePoint(s);return;
      case "switch":finish(s,true);return;
      case "finish":finish(s);return;
      case "another":case "done":await complete(s,act==="another");return;
      case "record":metric="";dataView(state.sessions.find(x=>x.id===i));return;
      case "data":metric="";dataView(s);return;
      case "tab":dataView(dataSession,i);return;
      case "edit":editRow(dataSession,i);return;
      case "add":check(!hasDraft(dataSession),"请先保存当前单档读数再进行表格录入");bulk(dataSession);return;
      default:configure(act);
    }
  }catch(e){if(sheet.open)$("modalError").textContent=e.message;else notify(e.message);}
}
document.addEventListener("click",e=>{
  const button=e.target.closest("button[data-do]");
  if(button&&!button.disabled){e.preventDefault();dispatch(button.dataset.do);}
});
setInterval(()=>{if($("clock")&&current())$("clock").textContent=clockText(elapsed(current()));},1000);
function fit(){
  const height=window.visualViewport?.height||innerHeight;
  document.body.classList.toggle("compact",height<535&&!!$("read"));
  document.body.style.setProperty("--visible",height+"px");
}
window.visualViewport?.addEventListener("resize",fit);
window.addEventListener("resize",fit);
async function start(){
  if(shared){
    app.textContent="读取本机记录…";
    if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>notify("离线页面缓存失败"));
    const {connect}=await import("/testing.mjs");
    live=await connect(initial.config,label=>{if($("status"))$("status").textContent=label;});
    batches=live.groups.map(g=>escapeText(g.name));
    cells=live.groups.map(g=>g.items.map(x=>x.code.split("-").slice(-2).join("-")));
    state=live.ui;c=state.config;
    if(live.orphan.length)notify("有草稿与当前记录不一致，已隔离保留，请核对");
  }
  buildCatalog();
  c.phase??=1;
  for(const s of state.sessions)s.phase??=1;
  if(shared&&new URLSearchParams(location.search).has("cell"))history.replaceState(null,"","/testing");
  restoreScreen();
}
function restoreScreen(){
// 兼容早先版本换片后已生成的空白复测。旧测点保留在原测试里。
if(current()&&!current().confirmedNew&&!current().points.length&&!hasDraft(current())&&previousTests(current()).length>1){
  const open=current();
  Object.assign(c,Object.fromEntries(Object.keys(c).map(k=>[k,open[k]])));
  setup();recordsFor(c);
}else if(current())measure();else setup();
fit();
}
start().catch(e=>{app.innerHTML='<a href="/settings">配对与同步</a>';app.append(" 无法读取工作区："+e.message);});
