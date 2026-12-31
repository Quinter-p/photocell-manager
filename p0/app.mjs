import {efficiency,requireValue as check} from "./model.mjs";
import {identity,configure,archive,packet,receivePacket,restore,enqueue,project,openLocal,synchronize} from "./offline.mjs";

const $ = id => document.getElementById(id);
const uuid = () => crypto.randomUUID();
const txt = (id,value) => { $(id).textContent = value; };
const pointFields = ["nominal","input","output","vmpp","drive"];
const number = id => $(id).value === "" ? null : $(id).valueAsNumber;
const updateEff = () => txt("eff",efficiency({input:number("input"),output:number("output")}));
let local, state, view, cell, active, edit, saving = false, busy = false, rerun = false, dirty = false;
let selectedTemplate=null, suggestedContext=null, draftOrigin=null, beforeEdit=null;
const records = kind => Array.from(view.values(),v=>v.row).filter(r=>r.kind===kind);
const find = (kind,id) => view.get(kind+":"+id)?.row;
const points = id => records("point").filter(p=>p.test===id).sort((a,b)=>a.no-b.no);
function action(fn) {
  return async event => {
    event?.preventDefault();
    txt("warning",""); txt("message","");
    try { await fn(event); }
    catch (e) { txt("warning",e.message || "操作失败，输入未清空"); }
  };
}
// 未提交的新读数仅在此浏览器保留。换片、换测次、完成封装后均不可套用旧草稿。
function draftKey() { return "pc-point-"+cell.id; }
// 沿用旧草稿的格式，实物 ID 由草稿键标识。在首次填档时固定，后续同步不能改写来源。
function contextId(source=view,id=cell.id) {
  const rows=Array.from(source.values(),v=>v.row);
  const tests=rows.filter(t=>t.kind==="test" && t.cell===id);
  const current=tests.find(t=>!source.has("finish:"+t.id));
  return JSON.stringify([current?.id,source.has("assembly:"+id),tests.length,
    current ? rows.filter(r=>r.kind==="point" && r.test===current.id).length : 0]);
}
function matchesDraft(origin,source=view) {
  return !origin || (origin.id===cell?.id && source.has("cell:"+origin.id) &&
    origin.context===contextId(source,origin.id));
}
const staleHint="实物、封装阶段或测次已变化。原输入已保留，请核对并抄存后清空本档，重新录入。";
function discardDraft() {
  draftOrigin=null;
  suggestedContext=null;
  if (cell && !edit) localStorage.removeItem(draftKey());
  txt("draftHint","");
}
function rememberDraft(suggested=false) {
  if (edit || !cell) return;
  if (draftOrigin && !matchesDraft(draftOrigin)) return;
  if (dirty) draftOrigin??={id:cell.id,context:contextId()};
  suggestedContext=suggested ? contextId() : null;
  try {
    if (!dirty && !suggested) return discardDraft();
    const values=Object.fromEntries(["laser","wave",...pointFields].map(k=>[k,$(k).value]));
    localStorage.setItem(draftKey(),JSON.stringify({context:draftOrigin?.context??suggestedContext,values,suggested,preset:$("preset").value,selectedTemplate}));
    if (!suggested) txt("draftHint","本档草稿仅存本机，点保存后同步");
  } catch { txt("draftHint","草稿未能保存，请尽快保存本档"); }
}
function restoreDraft() {
  const raw=localStorage.getItem(draftKey());
  if (!raw) {
    // 旧页面没有保存下一档，或在另一设备续测。只在没有草稿时按本次测试的顺序续接。
    const last=active && points(active.id).at(-1);
    if (last) afterPointSaved(active.id,last.nominal,true);
    return;
  }
  const draft=JSON.parse(raw);
  if (draft.suggested && draft.context!==contextId()) return discardDraft();
  for (const k of ["laser","wave",...pointFields]) $(k).value=draft.values[k];
  const t=draft.selectedTemplate;
  if (!active && t && t.values["激光器编号"]===draft.values.laser && String(t.values["波长 (nm)"])===draft.values.wave) {
    selectedTemplate=t;
    $("preset").value=t.id;
  }
  dirty=!(draft.suggested && active && !hasElectricalReading() && !hasManualConditions(number("nominal")));
  if (dirty) draftOrigin={id:cell.id,context:draft.context};
  else suggestedContext=draft.context;
  updateEff();
  txt("draftHint",dirty ? "已恢复本机草稿，核对后请保存本档" : "继续测量 "+number("nominal")+" W，尚未记录本档。");
}
function calibration() {
  if (edit) return find("test",edit.row.test)?.laser["标定表"];
  return active ? active.laser["标定表"] : selectedTemplate?.calibration;
}
function hasElectricalReading() {
  return ["output","vmpp"].some(k=>$(k).value!=="" || $(k).validity.badInput);
}
function hasManualConditions(nominal) {
  const ref=calibration()?.find(p=>p.nominal===nominal);
  return ["input","drive"].some(k=>$(k).validity.badInput ||
    ($(k).value!=="" && number(k)!==ref?.[k]));
}
// 只有电流为零且尚无任何其他读数时，允许用选中的标定行直接替换它。
// 功率或电压即使为零也属于已输入的测量值。
function canSwitch(next,what) {
  txt("switchHint","");
  if (hasElectricalReading()) {
    txt("switchHint","已填写最大输出或 MPPV，请先保存或清空本档再"+what+"。");
    return false;
  }
  if (!hasManualConditions(number("nominal"))) return true;
  if (next && number("drive")===0 && $("input").value==="" && !$("input").validity.badInput) return true;
  if (confirm(what+"会替换手填的入射功率或驱动电流。继续吗？")) return true;
  txt("switchHint","已保留手填数据，未"+what+"。");
  return false;
}
function syncQuick() {
  const n=number("nominal");
  $("quick").value=n!=null && [...$("quick").options].some(o=>o.value===String(n)) ? String(n) : "";
}
function reference(fill=false) {
  $("nominal").dataset.previous=$("nominal").value;
  syncQuick();
  const rows=calibration();
  $("clearPoint").hidden=!!edit || !dirty;
  $("reference").hidden=!rows?.length;
  if (!rows?.length) return;
  const laser=edit ? find("test",edit.row.test)?.laser : active?.laser;
  const name=laser?.["标定版本"] || selectedTemplate.name+" · r"+selectedTemplate.rev;
  const p=rows.find(x=>x.nominal===number("nominal"));
  txt("referenceName",name+" · "+rows.length+" 档");
  txt("referenceValue",p ? p.nominal+" W 档 · 标定电流 "+p.drive+" A　光功率 "+p.input+" W"
    : $("nominal").value ? "该档无标定，请手动填写" : "选档后显示电流和光功率");
  $("referenceRows").replaceChildren();
  for (const point of rows) {
    const row=$("referenceRows").insertRow();
    if (point===p) row.className="selected";
    for (const k of ["nominal","drive","input"]) row.insertCell().textContent=point[k];
  }
  if (fill && !edit) {
    for (const k of ["input","drive"]) $(k).value=p?.[k]??"";
    updateEff();
  }
}
function showPowers() {
  reference();
  const laser=active?.laser;
  const template=selectedTemplate;
  const powers=laser ? laser["预设档位"] : template?.powers;
  $("quickRow").hidden=true;
  if (edit || !Array.isArray(powers) || !powers.length) return;
  const used=new Set(active ? points(active.id).map(p=>p.nominal) : []);
  $("quick").replaceChildren(new Option("选填名义档，或手动输入",""),
    ...powers.filter(n=>Number.isFinite(n) && n>0).map(n=>new Option(n+" W"+(calibration()?.find(p=>p.nominal===n)?"　"+calibration().find(p=>p.nominal===n).drive+" A":"")+(used.has(n)?" · 已测":""),n)));
  syncQuick();
  $("quickRow").hidden=false;
}
function resetPoint() {
  txt("switchHint","");
  discardDraft();
  if (beforeEdit) {
    $("laser").value=beforeEdit.laser;
    $("wave").value=beforeEdit.wave;
    selectedTemplate=beforeEdit.template;
    beforeEdit=null;
  }
  edit = null;
  dirty = false;
  for (const name of [...pointFields,"reason"]) $(name).value = "";
  $("cancel").hidden = $("correction").hidden = true;
  $("reason").required = false;
  $("clearPoint").hidden=true;
  txt("save","保存本档");
  updateEff();
}
function editPoint(p) {
  if (dirty && !confirm("放弃当前未保存的输入？")) return;
  discardDraft();
  // 连续切换历史测点时只保留进入更正前的设备。
  beforeEdit??={laser:$("laser").value,wave:$("wave").value,template:selectedTemplate};
  edit = view.get("point:"+p.id);
  dirty=true;
  render(state);
  for (const name of pointFields) $(name).value = p[name] ?? "";
  $("cancel").hidden = $("correction").hidden = false;
  $("reason").value="";
  $("reason").required = false;
  $("finish").hidden = true;
  txt("save","保存更正");
  reference();
  $("output").focus();
  updateEff();
}
function showHistory(tests) {
  const results = $("results");
  results.replaceChildren();
  $("history").hidden = !tests.length;
  for (const m of tests.slice().reverse()) {
    const title = document.createElement("p");
    title.textContent = "第 "+m.visit+" 次 · "+(m.stage==="welded"?"焊后":"完整封装后")+" · "+
      m.laser["激光器编号"]+" · "+m.laser["波长 (nm)"]+" nm · "+(find("finish",m.id)?"已结束":"进行中");
    if (m.laser["标定版本"]) title.textContent+=" · "+m.laser["标定版本"];
    const status = view.get("testStatus:"+m.id);
    if (find("finish",m.id)) {
      const button = document.createElement("button");
      button.className = "quiet";
      button.textContent = status?.row.voided ? "已作废 · 恢复" : "作废";
      button.onclick = action(async()=>{
        if (!confirm("确定"+button.textContent+"第 "+m.visit+" 次测试？历史会保留。")) return;
        const row = {kind:"testStatus",id:m.id,at:new Date().toISOString(),voided:!status?.row.voided};
        await save({rows:[row],base:status?.version,reason:button.textContent},"测试状态");
      });
      title.append(button);
    }
    const box = document.createElement("div");
    box.className = "scroll";
    const table = document.createElement("table");
    const head = table.createTHead().insertRow();
    for (const label of ["档位 W","入射 W","输出 W","驱动 A","MPPV V","效率",""]) {
      const th = document.createElement("th"); th.textContent=label; head.append(th);
    }
    const body = table.createTBody();
    for (const p of points(m.id)) {
      const row = body.insertRow();
      for (const v of [p.nominal,p.input,p.output,p.drive,p.vmpp,efficiency(p)]) row.insertCell().textContent=v??"—";
      if (!status?.row.voided) {
        const button = document.createElement("button");
        button.className="quiet"; button.textContent="更正"; button.onclick=()=>editPoint(p);
        const tools = row.insertCell();
        tools.append(button);
        if (find("finish",m.id)) {
          const log = document.createElement("button");
          log.className="quiet"; log.textContent="历史";
          log.onclick=action(async()=>{
            const response=await fetch("/api/v1/query",{method:"POST",
              headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"history",key:"point:"+p.id})});
            const history=await response.json();
            check(response.ok,history.error);
            alert(history.map(v=>[v.received+" UTC",v.actor||"未登记",
              "输入 "+(v.row.input??"—")+" W","输出 "+(v.row.output??"—")+" W",
              "MPPV "+(v.row.vmpp??"—")+" V",v.reason||"首次保存"].join(" · ")).join("\n") || "尚未同步至主库");
          });
          tools.append(log);
        }
      }
    }
    box.append(table); results.append(title,box);
  }
}
function render(s) {
  const was = cell?.id;
  state=s; view=project(s);
  const templates=records("template").filter(t=>!t.removed && t.item.kind==="laser");
  if (selectedTemplate && !dirty && !templates.some(t=>t.id===selectedTemplate.id && t.item.rev===selectedTemplate.rev))
    selectedTemplate=null;
  const choice=selectedTemplate?.id;
  $("preset").replaceChildren(new Option("手动填写",""),...templates.map(t=>new Option(t.item.name,t.id)));
  if (templates.some(t=>t.id===choice)) $("preset").value=choice;
  $("presetRow").hidden=!templates.length;
  const target=new URLSearchParams(location.search).get("cell");
  const cells=records("cell").sort((a,b)=>a.code.localeCompare(b.code));
  const bad=s.conflicts.length;
  txt("status","本机已存 · 待传 "+s.pending.length+" · 待核对 "+bad);
  txt("counts",records("tray").length+" 盘 · "+cells.length+" 片已焊 · "+(records("test").length+records("curve").length)+" 次测试 · "+(records("point").length+records("sample").length)+" 个测点");
  $("conflicts").hidden=!bad;
  $("issues").replaceChildren(...s.conflicts.map(c=>{
    const p=document.createElement("pre");
    p.textContent=c.error+"\n"+JSON.stringify(c.op,null,2);
    return p;
  }));
  if(document.body.dataset.settings)return;
  cell = find("cell",was) || find("cell",target) || find("cell",s.selected) || cells[0];
  if (target && find("cell",target)) {
    cell=find("cell",target);
    history.replaceState(null,"","/legacy");
  }
  $("cells").replaceChildren(...cells.map(c=>new Option(c.code,c.id)));
  $("empty").hidden=!!cell;
  $("measure").hidden=$("cells").hidden=!cell;
  $("assembly").hidden=$("history").hidden=true;
  txt("identity","");
  if (!cell) return;
  $("cells").value=cell.id;
  const die=find("die",cell.die), assembly=find("assembly",cell.id);
  const tests=records("test").filter(t=>t.cell===cell.id).sort((a,b)=>a.visit-b.visit);
  active=tests.find(t=>!find("finish",t.id));
  if (suggestedContext && !dirty && suggestedContext!==contextId()) resetPoint();
  txt("identity",find("tray",die.tray).code+" · "+die.pos+" · "+cell.model["基板型号"]+
    (assembly?" · "+((find("housing",cell.id)?.name??assembly.cooler["散热结构型号"])||"外壳未登记"):" · 已焊接"));
  $("assembly").hidden=!!assembly || !!active;
  $("finish").hidden=!active || !!edit;
  const shown = edit ? find("test",edit.row.test) : active;
  txt("stage",edit?(shown.stage==="assembled"?"更正封装后读数":"更正焊后读数"):assembly?"完整封装后测试":"焊后测试（可跳过）");
  txt("number","第 "+(shown?.visit??tests.length+1)+" 次 · 已存 "+(shown?points(shown.id).length:0)+" 档");
  if (!was && !dirty && !edit) restoreDraft();
  // 先检查再回填设备，避免新测次的激光器覆盖旧草稿。刷新后也只允许核对和清空。
  const stale=!matchesDraft(draftOrigin);
  $("save").disabled=stale;
  for (const id of ["laser","wave",...pointFields]) $(id).readOnly=stale;
  if (stale) {
    const [test,assembled,count]=JSON.parse(draftOrigin.context);
    txt("stage",assembled?"封装后草稿待核对":"焊后草稿待核对");
    txt("number","原第 "+(test ? count : count+1)+" 次");
    txt("draftHint",staleHint);
    $("presetRow").hidden=$("quickRow").hidden=$("reference").hidden=$("finish").hidden=true;
    $("clearPoint").hidden=false;
    showHistory(tests);
    return;
  }
  $("presetRow").hidden ||= !!shown;
  $("laser").disabled=$("wave").disabled=!!shown;
  if (shown) { $("preset").value=""; selectedTemplate=null; }
  if (shown) {
    $("laser").value=shown.laser["激光器编号"];
    $("wave").value=shown.laser["波长 (nm)"];
  }
  showPowers();
  showHistory(tests);
}
async function sync() {
  if (busy) { rerun=true; return; }
  busy=true;
  try {
    txt("link","同步中");
    await synchronize(local, render);
    render((await local()).state);
    txt("link",state.conflicts.length?"有记录待核对":state.pending.length?"等待上传":"已同步");
  } catch (err) {
    txt("link",err instanceof TypeError || err.name==="TimeoutError"?"离线 · 将自动重试":err.message);
  } finally {
    busy=false;
    if (rerun) { rerun=false; void sync(); }
  }
}
async function save(change, message, done=()=>{}, origin=null) {
  if (saving) return;
  saving=true;
  const op={id:uuid(),...change}, selected=cell?.id;
  try {
    const result=await local(s=>{
      // 同一浏览器的另一标签页可能已更新本机库，事务内再检查一次。
      if (origin) check(matchesDraft(origin,project(s)),staleHint);
      return enqueue(s,op,selected);
    });
    done();
    render(result.state);
    txt("message",result.value?message+"，已存本机":"记录已存在，没有重复写入");
    void sync();
    return result.value;
  } finally { saving=false; }
}
// 只按本测次的预设顺序向后找。跳过已测档，不折返，也不生成实测记录。
function afterPointSaved(test,nominal,resuming=false) {
  if (active?.id!==test) return;
  const plan=active.laser["预设档位"];
  const index=Array.isArray(plan) ? plan.indexOf(nominal) : -1;
  if (!$("autoNext").checked || index<0) {
    if (!resuming) $("nominal").focus();
    return;
  }
  const used=new Set(points(test).map(p=>p.nominal));
  const next=plan.slice(index+1).find(n=>Number.isFinite(n) && n>0 && !used.has(n));
  if (next===undefined) {
    const remaining=plan.filter(n=>!used.has(n)).length;
    txt("draftHint",nominal+" W 已保存。"+(remaining ? "前面还有 "+remaining+" 档未测，可手选补测或结束。" : "预设档位已测完，可结束本次测试。"));
    if (!resuming) $("finish").focus();
    return;
  }
  $("nominal").value=next;
  reference(true);
  const calibrated=calibration()?.find(p=>p.nominal===next);
  txt("draftHint",nominal+" W 已保存，下一档 "+next+" W"+(calibrated ? " · "+calibrated.drive+" A" : ""));
  // 预填只是提示。没有输入读数时可以直接结束，离线重开仍可接着测。
  rememberDraft(true);
  if (!resuming) $(calibrated?"output":"input").focus();
}
function bind() {
  $("autoNext").onchange=()=>localStorage.setItem("pc-auto-next",$("autoNext").checked?"on":"off");
  $("sync").onclick=sync;
  const profile=()=>txt("profile",identity().actor+" · "+(location.protocol==="https:"?"配对":"操作人"));
  profile();
  $("profile").onclick=action(async()=>{await configure(sync);profile();});
  $("import").onclick=()=>$("file").click();
  $("file").onchange=action(async()=>{
    const file=$("file").files[0];
    $("file").value="";
    if (!file) return;
    const data=JSON.parse(await file.text());
    if (data.format==="photocell-pending-1") {
      check(!dirty,"请先保存本档");
      if (!confirm("将待传记录逐笔写入当前主库，请核对文件来源。")) return;
      await receivePacket(local,data,render);
      txt("message","待传文件已核对并入库");
      void sync();
    } else if (data.format==="photocell-local-1") {
      const result=await local(s=>restore(s,data));
      render(result.state); void sync();
    } else {
      check(file.size<5000000,"交接文件超过预览版限制");
      check(!dirty,"请先保存本档");
      await save({file:data},"已接收交接文件");
    }
  });
  for (const id of ["export","packet"]) $(id).onclick=action(async()=>{
    const serialize=id==="packet" ? packet : archive;
    const blob=new Blob([JSON.stringify(serialize((await local()).state))],{type:"application/json"});
    const a=document.createElement("a"); a.href=URL.createObjectURL(blob);
    a.download="photocell-"+id+"-"+Date.now()+".json"; a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  });
  $("cells").onchange=action(async()=>{
    if (dirty && !confirm("放弃当前未保存的输入？")) { $("cells").value=cell.id; return; }
    const id=$("cells").value;
    const result=await local(s=>{s.selected=id;});
    resetPoint(); $("cooler").value=""; cell=null;
    render(result.state);
  });
  $("assembly").onsubmit=action(async()=>{
    check(!dirty,"有未保存的焊后读数，请先保存或清空");
    const row={kind:"assembly",id:cell.id,at:new Date().toISOString(),cooler:{"散热结构型号":$("cooler").value.trim()}};
    if (confirm("确认 "+cell.code+" 已完成后续封装？")) await save({rows:[row]},"封装记录");
  });
  $("clearPoint").onclick=()=>{
    if (confirm("清空当前未保存的读数？")) {resetPoint();render(state);txt("warning","");}
  };
  $("quick").onchange=()=>{
    const value=$("quick").value;
    if (!value) { syncQuick(); $("nominal").focus(); return; }
    const next=calibration()?.find(p=>p.nominal===+value);
    if (!canSwitch(next,"换档")) { syncQuick(); return; }
    if (!calibration()) $("input").value=$("drive").value="";
    $("nominal").value=value;
    dirty=true;
    reference(true);
    rememberDraft();
    $(calibration()?"output":"input").focus();
  };
  $("preset").onchange=()=>{
    const template=find("template",$("preset").value)?.item;
    const prior=$("nominal").value;
    const next=template?.calibration?.find(p=>p.nominal===+prior);
    if (!canSwitch(next,"切换标定")) {
      $("preset").value=selectedTemplate?.id||"";
      return;
    }
    selectedTemplate=template||null;
    if (template) {
      $("laser").value=template.values["激光器编号"];
      $("wave").value=template.values["波长 (nm)"];
    }
    // 保留名义档。未命中标定时移除旧的光功率和电流，绝不跨版本沿用。
    $("input").value=next?.input??"";
    $("drive").value=next?.drive??"";
    dirty=!!prior;
    updateEff();
    showPowers();
    rememberDraft();
  };
  $("reading").oninput=e=>{
    if (["preset","quick","autoNext"].includes(e.target.id)) return;
    txt("switchHint","");
    if (e.target.id==="nominal" && !edit && calibration() &&
        (hasElectricalReading() || hasManualConditions(+e.target.dataset.previous))) {
      e.target.value=e.target.dataset.previous;
      txt("switchHint","已有读数，请先保存或清空本档再换档。");
      return;
    }
    if (e.target.id==="laser" || e.target.id==="wave") {
      if (dirty && !confirm("修改设备将清空本档未保存的读数，继续吗？")) {
        const prior=JSON.parse(localStorage.getItem(draftKey())||"null");
        if (prior) e.target.value=prior.values[e.target.id];
        return;
      }
      if (dirty) resetPoint();
      $("preset").value="";
      selectedTemplate=null;
      showPowers();
    }
    reference(e.target.id==="nominal");
    dirty=!!edit || pointFields.some(k=>$(k).value!=="");
    $("clearPoint").hidden=!!edit || !dirty;
    updateEff();
    rememberDraft();
  };
  $("reading").onsubmit=action(async()=>{
    check(matchesDraft(draftOrigin),staleHint);
    const at=new Date().toISOString(), rows=[];
    const test=edit?.row.test || active?.id || uuid();
    if (selectedTemplate && !active && !edit)
      check(selectedTemplate.values["激光器编号"]===$("laser").value && +selectedTemplate.values["波长 (nm)"]===number("wave"),
        "设备和所选模板不一致，请重新选择。");
    if (!active && !edit) rows.push({kind:"test",id:test,cell:cell.id,stage:find("assembly",cell.id)?"assembled":"welded",
      housing:find("assembly",cell.id)?find("housing",cell.id)?.name:undefined,
      visit:records("test").filter(m=>m.cell===cell.id).length+1,at,
      laser:{"激光器编号":$("laser").value.trim(),"波长 (nm)":$("wave").value,
        "预设档位":selectedTemplate?.powers??[],
        ...(selectedTemplate?.calibration ? {template:selectedTemplate.id+":"+selectedTemplate.rev,
          "标定版本":selectedTemplate.name+" · r"+selectedTemplate.rev,"标定表":selectedTemplate.calibration} : {})}});
    const no=edit?.row.no ?? (points(test).at(-1)?.no??0)+1;
    const values=Object.fromEntries(pointFields.map(k=>[k,number(k)]));
    rows.push({...edit?.row,...values,kind:"point",test,no,id:test+"."+no,at});
    const change=edit?{rows,base:edit.version,reason:$("reason").value.trim() || "更正读数"}:{rows};
    const correcting=!!edit;
    const saved=await save(change,values.nominal+" W"+(correcting?" 已更正":""),resetPoint,draftOrigin);
    if (saved && !correcting) afterPointSaved(test,values.nominal);
  });
  $("cancel").onclick=()=>{ resetPoint(); render(state); };
  $("finish").onclick=action(async()=>{
    check(!dirty && !edit,"请先保存或清空当前输入");
    if (confirm("结束 "+cell.code+" 本次测试？结束后仍可更正已保存的测点。"))
      await save({versions:Object.fromEntries(points(active.id).map(p=>[p.id,view.get("point:"+p.id).version])),
        rows:[{kind:"finish",id:active.id,at:new Date().toISOString()}]},"本次测试已结束",resetPoint);
  });
  window.addEventListener("online",sync);
  document.addEventListener("visibilitychange",()=>{if (!document.hidden) void sync();});
  setInterval(()=>{if (!document.hidden) void sync();},30000);
}
try {
  if (document.body.dataset.demo) {
    document.querySelector("h1 span").textContent=document.body.dataset.settings?"系统设置":"旧版读数 · 试用库";
    document.title="光电池 · 独立试用";
    for (const id of ["import","packet","export"]) $(id).hidden=true;
    document.querySelector("#conflicts + small").textContent="试用数据保存在独立库。请仅填写虚构读数。";
    $("empty").textContent="正在载入试用电池";
  }
  local=await openLocal();
  $("autoNext").checked=localStorage.getItem("pc-auto-next")!=="off";
  render((await local()).state);
  bind();
  void sync();
  // 新版已缓存时明确提醒，避免在录入过程中强制刷新。
  let updated=false;
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener("controllerchange",()=>{
      updated=true;
      txt("message","新版已就绪，请保存当前读数后刷新页面。");
      txt("shell","新版已就绪，刷新页面后生效");
    });
  }
  await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  if (!updated) txt("shell","离线页面已就绪");
} catch (e) {
  txt("warning","请检查浏览器存储及离线支持。"+e.message);
}
