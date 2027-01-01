// 仅由本机服务加载。独立 index.html 继续采用原来的本地存储。
import { openLocal, project, enqueue, synchronize, configure, identity } from "./offline.mjs";
import { workshopData, trayChange, templateChange } from "./records.mjs";
import { canonical } from "./model.mjs";

const ids=new Map();
let local, view=new Map(), fingerprint, syncing=false, again=false, saving=false, delayed=false;
let status="载入中", counts="";
const empty={id:0,name:"暂无蓝膜盘",date:"",items:[],rows:1,cols:1,omit:[]};
function displayStatus() {
  if ($("syncStatus")) {
    $("syncStatus").textContent=status+counts;
    $("syncStatus").title="点击立即同步，待核对内容可在系统设置中查看";
  }
}
function update(state,force=false,focus=null) {
  counts=(state.pending.length?" · 待传 "+state.pending.length:"")+
    (state.conflicts.length?" · 待核对 "+state.conflicts.length:"");
  displayStatus();
  const next=project(state);
  const hash=canonical([...next].map(([k,v])=>[k,v.version]).sort());
  if (!force && hash===fingerprint) return;
  if (!force && (saving || modal.open || document.activeElement?.closest("input,textarea,select"))) {
    delayed=true;
    return;
  }
  delayed=false;
  const data=workshopData(next,ids);
  if (!force) saveDraft();
  const wanted=focus?.id || tray.traceId || localStorage.getItem("pc-last-tray");
  const pos=focus?.pos || sample()?.pos || localStorage.getItem("pc-last-pos");
  const target=data.trays.find(v=>v.traceId===wanted) || data.trays[0] || empty;
  store.trays=data.trays;
  library.items=data.templates;
  tray=target;
  samples=tray.items;
  current=samples.find(s=>s.pos===pos)?.id || samples[0]?.id || "";
  if (filter && sample()?.batch!==filter) filter=0;
  view=next;
  fingerprint=hash;
  render();
}
async function sync() {
  if (syncing) { again=true; return; }
  syncing=true;
  status="同步中";
  displayStatus();
  try {
    await synchronize(local, s=>update(s));
    const {state}=await local();
    update(state);
    status=state.pending.length?"本机已存":"已同步";
  } catch (e) {
    status=e instanceof TypeError || e.name==="TimeoutError"?"离线 · 本机保存":e.message;
  } finally {
    syncing=false;
    displayStatus();
    if (again) { again=false; void sync(); }
  }
}
async function write(op) {
  if (saving) throw Error("正在保存，请稍候");
  saving=true;
  try {
    const {state}=await local(s=>enqueue(s,op));
    status="本机已存";
    counts=" · 待传 "+state.pending.length;
    displayStatus();
    return state;
  } finally { saving=false; }
}
function remember() {
  if (!tray.traceId) return;
  localStorage.setItem("pc-last-tray",tray.traceId);
  localStorage.setItem("pc-last-pos",sample()?.pos||"");
}
// 只整理共享版入口。蓝膜和焊接页面仍由原版 render 生成。
function wireNavigation(selected){
  const url=path=>path+"?cell="+encodeURIComponent(selected);
  const nav=$("nav");
  for(const label of nav.querySelectorAll(".navLabel")){
    if(label.textContent==="报告管理")label.remove();
    if(label.textContent==="封装与测试")label.textContent="取片与焊接";
  }
  for(const i of [4,5,6]){
    nav.querySelector('[data-act="page:'+i+'"]')?.remove();
    for(const button of $("main").querySelectorAll('[data-act="page:'+i+'"]')){
      if(button.classList.contains("step")||!selected){button.remove();continue;}
      button.removeAttribute("data-act");
      button.textContent=i===6?"查看测试数据":"进入封装与测试";
      button.onclick=()=>{saveDraft();location.assign(url(i===6?"/manage":"/testing"));};
    }
  }
  if(!selected||page===LIST||page===LIBRARY)return "";
  return '<a class="btn primary" href="'+url("/testing")+'">封装与测试</a><a class="btn" href="'+url("/manage")+'">查看测试数据</a>';
}
const hub={
  remember,
  async saveTray(before,after,pos) {
    const state=await write(trayChange(before,after,view));
    saveDraft();
    update(state,true,{id:after.traceId,pos});
    remember();
    void sync();
  },
  async saveLibrary(items) {
    const state=await write(templateChange(library.items,items,view));
    view=project(state);
    library.items=items;
    void sync();
  },
  mount() {
    const tools=$("toolbar").querySelector(".tools");
    $("foot").querySelector("small").textContent=document.body.dataset.demo?"试用库":"共享版";
    const selected=sample()?.trace?.cell?.id;
    tools.innerHTML=wireNavigation(selected)+
      '<button class="btn" id="syncStatus"></button><button class="btn" id="pairDevice"></button>';
    $("pairDevice").textContent=location.protocol==="https:"?"设备配对":identity().actor;
    $("pairDevice").onclick=async()=>{
      saveDraft();
      try { await configure(sync); render(); } catch(e) {notify(e.message);}
    };
    $("syncStatus").onclick=sync;
    displayStatus();
    document.querySelectorAll('[data-act="page:0"],[data-act="page:1"],[data-act="page:2"],[data-act="page:3"],[data-act="page:4"],[data-act="page:5"],[data-act="page:6"]').forEach(b=>b.disabled=!store.trays.length);
    const old=$("main").querySelector(".localNote");
    if (old) old.textContent="本机先保存，联网后自动同步。模板修改不改变历史快照。";
    if ($("transfer")) $("transfer").previousElementSibling.hidden=true;
    if (document.body.dataset.demo) {
      document.querySelectorAll('[data-act^="handoff:"]').forEach(b=>b.hidden=true);
      $("main").insertAdjacentHTML("afterbegin",'<div class="hint">独立试用库 · 请使用虚构数据</div>');
    }
    if ($("traceRows")) {
      const hint=$("main").querySelector(".hint");
      if (hint) hint.textContent="同一盘一次只用一台设备发号。测试和工序自动同步，可从数据管理查看结果，在系统设置中备份。";
    }
    if ($("draft")) {
      $("draft").addEventListener("input",saveDraft);
      $("draft").addEventListener("change",saveDraft);
    }
  }
};

try {
  local=await openLocal();
  window.hub=hub;
  page=LIST;
  update((await local()).state,true);
  await sync();
  const target=new URLSearchParams(location.search).get("cell");
  if(target){
    const t=store.trays.find(t=>t.items.some(i=>i.trace?.cell?.id===target));
    if(t){
      page=0;
      filter=0;
      update((await local()).state,true,{id:t.traceId,pos:t.items.find(i=>i.trace?.cell?.id===target).pos});
      remember();
    }else notify("未找到对应电池，请先同步");
    history.replaceState(null,"","/workshop");
  }
  modal.addEventListener("close",()=>{ if (delayed) void sync(); });
  window.addEventListener("online",sync);
  window.addEventListener("pageshow",e=>{ if (e.persisted) void sync(); });
  document.addEventListener("visibilitychange",()=>{if (!document.hidden) void sync();});
  setInterval(()=>{if (!document.hidden) void sync();},15000);
  await navigator.serviceWorker.register("/sw.js");
} catch (e) {
  $("main").textContent="工作区未能载入，请检查浏览器存储或安全连接。"+e.message;
}
