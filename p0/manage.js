// 数据管理页只读取已同步的快照，不写主库或现场端待传队列。
"use strict";
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;");
const palette=["#2563eb","#ee8a2d","#9753cd","#c27510","#cb516e","#087ebd","#637a38","#465474"];
const fmt=(x,n=2)=>Number.isFinite(x)?x.toFixed(n):"—";
const valid=t=>!t.voided&&!t.open;
const eta=p=>p?.input>0&&Number.isFinite(p.output)?100*p.output/p.input:null;
const types={regular:"常规测试",iv:"I-V 测试",stability:"稳定性测试"};
const mode=()=>$("mode").value;
const iv=()=>mode()==="iv",stable=()=>mode()==="stability";
const matches=t=>(t.mode||"regular")===mode();
const axis=p=>iv()?p.voltage:stable()?p.time:p.nominal;
const axisUnit=()=>iv()?" V":stable()?" min":" W";
const stage=t=>t.stage==="assembled"?"封装后":"焊后";
const name=t=>stage(t)+(t.power?" · "+t.power+" W":"")+" · 第 "+t.visit+" 次"+(t.voided?" · 已作废":t.open?" · 进行中":"");
const fromFile=location.protocol==="file:";
let cells=[],visible=[],multi=false,focusId="",folded=false,point=0,level=null,selected=new Set(),selectedTest=new Map();
const single=()=>visible.find(c=>c.id===focusId)||visible[0];
const test=c=>c&&c.tests.find(t=>t.id===selectedTest.get(c.id));
const shown=()=>multi?visible.filter(c=>selected.has(c.id)&&test(c)&&valid(test(c))):[single()].filter(Boolean);
const levels=()=>[...new Set(shown().flatMap(c=>test(c)?.points.map(p=>p.nominal)??[]))].sort((a,b)=>a-b);
const color=c=>{
  const i=[...selected].indexOf(c.id);
  return i<0?palette[0]:palette[i]||"hsl("+Math.round(i*137.508%360)+",62%,40%)";
};
function options(values,choice){
  return values.map(([v,k])=>`<option value="${esc(v)}" ${v===choice?"selected":""}>${esc(k)}</option>`).join("");
}
function selectTest(c){
  const wave=$("wave").value;
  const entries=c.tests.filter(t=>matches(t)&&(!multi||valid(t))&&(!wave||String(t.wave)===wave)).map(t=>[t.id,name(t)]);
  return entries.length?`<select aria-label="${esc(c.code)} 测次" data-test="${esc(c.id)}">${options(entries,test(c)?.id)}</select>`:"暂无测试";
}
function filters(){
  for(const [k,label] of Object.entries({lot:"来料批次",batch:"取片批次",board:"基板型号",wave:"波长"})){
    const data=new Map();
    for(const c of cells){
      if(k==="wave"){
        for(const t of c.tests)data.set(String(t.wave),t.wave+" nm");
      }else if(c[k])data.set(c[k],k==="batch"?c.batchName+" · "+c.batch.slice(0,6):c[k]);
    }
    $(k).innerHTML=options([["",label],...data],$(k).value);
  }
}
function latest(c){
  return c.tests.find(t=>matches(t)&&valid(t)&&(!$("wave").value||String(t.wave)===$("wave").value));
}
function filter(){
  const q=$("search").value.trim().toLowerCase(),wave=$("wave").value;
  visible=cells.filter(c=>[c.code,c.board,c.lot,c.tray,c.batchName,c.cooler,...c.tests.map(t=>t.housing)].join(" ").toLowerCase().includes(q)
    &&["lot","batch","board"].every(k=>!$(k).value||$(k).value===c[k])
    &&(!wave||c.tests.some(t=>matches(t)&&String(t.wave)===wave)));
  for(const c of visible){
    const allowed=c.tests.filter(t=>matches(t)&&(!wave||String(t.wave)===wave));
    if(!allowed.includes(test(c))||(multi&&!valid(test(c))))selectedTest.set(c.id,(latest(c)||allowed[0])?.id);
  }
  focusId=single()?.id;point=0;render();
}
function spark(c){
  const points=(test(c)?.points||[]).map(p=>({x:axis(p),y:iv()?p.current:eta(p)})).filter(p=>Number.isFinite(p.y));
  if(points.length<2)return "";
  if(stable())points.sort((a,b)=>a.x-b.x);
  const ys=points.map(p=>p.y);
  const fraction=i=>stable()?linearFraction(points[i].x,points[0].x,points.at(-1).x):i/(ys.length-1);
  const lo=Math.min(...ys),range=Math.max(...ys)-lo||1;
  return `<svg aria-hidden="true" viewBox="0 0 48 22"><polyline fill="none" stroke="currentColor" stroke-width="1.6" points="${ys.map((v,i)=>(1+46*fraction(i))+","+(19-15*(v-lo)/range)).join(" ")}"/></svg>`;
}
function list(){
  $("count").textContent=multi?"已选 "+shown().length+" / "+visible.length:visible.length+" 片";
  $("bulk").hidden=!multi;
  $("list").innerHTML=visible.map(c=>{
    const marked=multi?selected.has(c.id)&&!!latest(c):c.id===focusId;
    const box=multi?`<i class="box" style="background:${marked?color(c):"white"}">${marked?"✓":""}</i>`:"";
    return `<button class="item ${marked?"active":""}" data-id="${esc(c.id)}" aria-pressed="${marked}" ${multi&&!latest(c)?"disabled":""}>
       ${box}<span><b>${esc(c.short)}</b><small>${esc(c.board)} · ${esc(c.tray.slice(-2))} 盘</small></span>${spark(c)}</button>`;
  }).join("")||'<p class="empty">没有匹配的电池</p>';
}
const pager=`<div class="pager"><span id="position"></span><button data-action="prev" aria-label="上一点">‹</button><button data-action="next" aria-label="下一点">›</button></div>`;
const zoom='<button class="square" data-action="zoom" aria-label="放大曲线">⛶</button>';
function render(){
  list();
  $("one").setAttribute("aria-pressed",!multi);$("many").setAttribute("aria-pressed",multi);
  const c=single(),t=test(c),group=shown();
  const query=c&&!multi?"?cell="+encodeURIComponent(c.id):"";
  $("field").href="/testing"+query+(query?"&mode="+mode():"");
  const nav=document.querySelector('#pcBar a[href^="/testing"]');
  if(nav)nav.href=$("field").href;
  $("locate").href="/workshop"+query;
  $("locate").hidden=fromFile||!query;
  $("export").hidden=!group.some(item=>test(item)?.points.length&&valid(test(item)));
  $("export").open=false;
  if(!c){
    $("view").innerHTML=`<div class="empty">${cells.length?"没有匹配结果，请调整筛选条件":"尚无已焊实物，请先在工序端完成焊接并同步。"}</div>`;
    return;
  }
  if(multi){
    const powers=levels();
    if(!powers.includes(level))level=powers[0];
    $("view").innerHTML=`<h1>转换效率对比</h1><p class="sub">按名义档绘图与对齐 · 效率按实际入射功率计算 · 仅含已完成的有效测次</p>
      ${group.length?`<div class="spread"><div class="legend">${group.map(a=>`<span><i class="dot" style="background:${color(a)}"></i>${esc(a.code)}</span>`).join("")}</div>${zoom}</div>
      <div id="plotArea"></div>
      <section class="compare"><div class="spread"><h2>同档测点</h2>${pager}</div><div id="compareTable" class="scroll"></div></section>`:
      '<p class="empty">从左侧选择电池，或全选筛选结果。没有已完成测次的电池不可勾选。</p>'}`;
  }else{
    const data=t?.points||[];
    point=Math.min(point,Math.max(0,data.length-1));
    $("view").innerHTML=`<section class="hero ${folded?"fold":""}">
      <button data-action="fold">${folded?"展开":"收起"}</button>
      <h1>${esc(c.code)}</h1><p>${esc([c.board,c.lot,c.batchName,t?.wave?t.wave+" nm":""].filter(Boolean).join("　 /　 "))}</p></section>
      <div class="panels"><section class="chart">
        <div class="spread"><h2>${plotTitle()}</h2>${selectTest(c)}${zoom}</div>
        <div class="readouts" id="numbers"></div><div id="plotArea"></div>
        <div class="meta">${esc(c.tray)} · ${esc(c.pos)}　 ${esc("当前外壳 · "+(c.cooler||"未登记"))}<br>
        ${t?esc([t.date,t.stage==="assembled"?"测试外壳 · "+(t.housing||"未登记"):"焊后",t.device,t.calibration,t.ambient!=null?t.ambient+" ℃":"",t.note,t.voided?"此测次已作废，不参与导出":t.open?"测量中，完成后可导出":""].filter(Boolean).join("　")):"暂无测次"}</div>
      </section><section class="points">
        <div class="spread"><h2>测点明细</h2>${pager}</div>
        <div class="scroll"><table><thead><tr>${columns(t).map(([title])=>"<th>"+title+"</th>").join("")}</tr></thead>
          <tbody>${data.map((p,i)=>`<tr data-point="${i}" tabindex="0">${columns(t).map(([,value])=>"<td>"+esc(value(p)??"—")+"</td>").join("")}</tr>`).join("")}</tbody></table></div>
          <p id="conditions" class="meta"></p>${stable()?'<small>横轴按实际经过时间绘制。</small>':""}
      </section></div>`;
  }
  if($("plotArea"))update();
}
function plotTitle(){return stable()?"温度与效率":iv()?"I-V 曲线":"转换效率曲线";}
function columns(t){
  if(iv())return [["电压 V",p=>p.voltage],["电流 A",p=>p.current],["功率 W",p=>fmt(p.voltage*p.current,3)]];
  return [...(stable()?[["时间 min",p=>minuteLabel(p.time)],["温度 ℃",p=>p.temp]]:[["档位 W",p=>p.nominal],["入射 W",p=>p.input]]),
    ["输出 W",p=>fmt(p.output,3)],["效率 %",p=>fmt(eta(p))],...(stable()?[]:[["MPPV V",p=>p.vmpp]])];
}
function update(){
  const c=single(),p=test(c)?.points[point],powers=levels();
  const idx=multi?powers.indexOf(level):point,count=multi?powers.length:test(c)?.points.length||0;
  $("position").textContent=!count?"—":multi?level+" W 档":(point+1)+" / "+count;
  document.querySelector('[data-action="prev"]').disabled=idx<=0;
  document.querySelector('[data-action="next"]').disabled=idx>=count-1;
  if(!multi){
    $("numbers").innerHTML=(iv()?[["负载电压",p?.voltage??"—","V"],["输出电流",p?.current??"—","A"],["输出电功率",fmt(p?.voltage*p?.current,3),"W"]]:[["转换效率",fmt(eta(p)),"%"],stable()?["电池温度",p?.temp??"—","℃"]:["入射光功率",p?.input??"—","W"],["输出电功率",fmt(p?.output,3),"W"]])
      .map(([k,v,u])=>`<div><small>${k}</small><span><b>${esc(v)}</b> ${u}</span></div>`).join("");
    $("conditions").textContent=p?"名义 "+p.nominal+" W　·　驱动电流 "+(p.drive??"—")+" A"+(iv()||stable()?" · 实际入射 "+p.input+" W":"")+
      (stable()?" · 实际经过 "+minuteLabel(p.time)+" min · 激光器 "+(p.laserTemp??"—")+" ℃"+(p.inner!=null?" · 内部 "+p.inner+" ℃ · 温差 "+fmt(p.inner-p.temp)+" ℃":""):""):"未记录测点";
    for(const tr of document.querySelectorAll("[data-point]"))tr.classList.toggle("active",Number(tr.dataset.point)===point);
  }else{
    $("compareTable").innerHTML=`<table><thead><tr><th>实物编号</th><th>测次</th><th>入射 W</th><th>输出 W</th><th>效率 %</th><th></th></tr></thead><tbody>${shown().map(a=>{
      const values=test(a).points.filter(q=>q.nominal===level);
      const q=values.length===1?values[0]:null;
      return `<tr><td><i class="dot" style="background:${color(a)}"></i>${esc(a.code)}</td><td>${selectTest(a)}</td>
        <td>${values.length>1?"同档多点":q?.input??"—"}</td><td>${fmt(q?.output,3)}</td><td><b>${fmt(eta(q))}</b></td>
        <td><button data-open="${esc(a.id)}">档案 ›</button></td></tr>`;
    }).join("")}</tbody></table>`;
  }
  const plot=draw();
  $("plotArea").innerHTML=plot||emptyPlot(c,test(c));
  document.querySelector('[data-action="zoom"]').disabled=!plot;
  $("svg").disabled=$("png").disabled=!plot;
}

// 分开说明“未同步到主库”和“已有测点但缺少效率计算参数”。
function emptyPlot(c,t){
  if(multi||t?.points.length)return '<p class="empty">没有可计算效率的测点。请核对实际入射光功率是否大于零，以及输出功率是否已填写。</p>';
  const other=Object.entries(types).filter(([k])=>k!==mode()&&c.tests.some(a=>(a.mode||"regular")===k&&!a.voided&&a.points.length));
  const title=t?"此测次尚无测点":c.short+" 暂无"+types[mode()]+"记录";
  const actions=other.map(([k,label])=>`<button data-mode="${k}">查看${label}</button>`).join("");
  const note=document.body.dataset.demo&&!cells.some(x=>x.tests.length)
    ?"试用库还没有测试记录。激光器标定表只提供输入条件，保存读数并同步后才会生成曲线。"
    :"这里只显示已同步的数据。若已录入，请在测试设备上检查同步状态，再刷新本页。";
  return `<div class="noReadings"><h3>${esc(title)}</h3><p>${note}</p>
    ${actions}${fromFile?"":'<a href="'+esc($("field").getAttribute("href"))+'">去录入读数 →</a>'}</div>`;
}

// 横坐标使用名义档、设定电压或实际经过时间，效率仍取实测入射值。
function draw(file=false){
  const series=[],group=shown();
  for(const c of group){
    const t=test(c);
    if(!t)continue;
    const label=c.short+(group.some(a=>a!==c&&a.short===c.short)?" · "+c.tray:"");
    const ink=multi?color(c):palette[0];
    const add=(title,key,paint,right=false)=>{
      const points=t.points.map((p,i)=>({
        x:axis(p),y:key==="eta"?eta(p):p[key],i,hot:multi?p.nominal===level:point===i,
        tip:(stable()?minuteLabel(p.time):axis(p))+axisUnit()+" · "+(key==="eta"?fmt(eta(p))+"%":p[key]+(key==="current"?" A":" ℃"))
      })).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
      series.push({label:title,points,ink:paint,right});
    };
    if(stable()){
      add(t.dual?"外部温度":"电池温度","temp","#e87928");
      if(t.dual)add("内部温度","inner","#788895");
      add("转换效率","eta","#3276cb",true);
    }else add(multi?label:c.code+(iv()?" · "+t.power+" W":""),iv()?"current":"eta",ink);
  }
  const power=test(single())?.power;
  return measurementPlot({series,title:stable()?single().short+" · "+power+" W 稳定性":iv()?"I-V 曲线":"转换效率",
    xTitle:stable()?"时间 / min":iv()?"负载电压 / V":"输入光功率 / W",
    yTitle:stable()?"温度 / ℃":iv()?"输出电流 / A":"转换效率 / %",
    rightTitle:stable()?"转换效率 / %":null,timeAxis:stable(),file,wide:multi});
}
function download(data,type,ext){
  const url=URL.createObjectURL(new Blob([data],{type}));
  const link=document.createElement("a");
  link.href=url;link.download=(multi?"多片对比":single().code)+"-"+(ext==="csv"?"测点":plotTitle())+"."+ext;
  link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function exportCsv(){
  const rows=[["实物编号","来料批次","盘号","格位","取片批次","基板","阶段","测次","日期","激光器","波长 nm","标定版本","名义档 W","驱动电流 A","实际入射 W","最大输出 W","效率 %","MPPV V","Voc V","Impp A","类型","电压 V","电流 A","名义 min","经过 min","采样时刻 UTC","电池温度 ℃","内部温度 ℃","温差 ℃","激光器温度 ℃","环境温度 ℃","备注","测试外壳"]];
  for(const c of shown()){
    const t=test(c);
    if(!t||!valid(t))continue;
    for(const p of t.points)rows.push([c.code,c.lot,c.tray,c.pos,c.batchName,c.board,stage(t),t.visit,t.date,t.device,t.wave,t.calibration,
      p.nominal,p.drive,p.input,p.output,eta(p)==null?"":fmt(eta(p)),p.vmpp,p.voc,p.impp,mode(),p.voltage,p.current,p.minute,p.time,
      p.sampledAt!=null?new Date(p.sampledAt).toISOString():"",p.temp,p.inner,p.inner==null?"":fmt(p.inner-p.temp),p.laserTemp,t.ambient,t.note,t.housing]);
  }
  const quote=v=>{
    let str=String(v??"");
    if(typeof v==="string"&&/^\s*[=+@-]/.test(str))str="'"+str;
    return '"'+str.replaceAll('"','""')+'"';
  };
  download("\ufeff"+rows.map(row=>row.map(quote).join(",")).join("\r\n"),"text/csv;charset=utf-8","csv");
}
async function exportImage(png){
  const xml=draw(true);
  if(!png)return download(xml,"image/svg+xml","svg");
  const source=new Image();
  source.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(xml);
  await source.decode();
  const canvas=document.createElement("canvas");
  canvas.width=source.naturalWidth*2;canvas.height=source.naturalHeight*2;
  canvas.getContext("2d").drawImage(source,0,0,canvas.width,canvas.height);
  canvas.toBlob(blob=>{if(blob)download(blob,"image/png","png");});
}
function choose(id){focusId=id;multi=false;point=0;render();}
$("list").onclick=e=>{
  const btn=e.target.closest("[data-id]");
  if(!btn)return;
  const id=btn.dataset.id;
  if(!multi)return choose(id);
  if(selected.has(id))selected.delete(id);else selected.add(id);
  render();
};
$("view").onchange=e=>{
  if(!e.target.dataset.test)return;
  selectedTest.set(e.target.dataset.test,e.target.value);point=0;render();
};
$("view").onclick=e=>{
  if(e.target.dataset.mode){$("mode").value=e.target.dataset.mode;$("mode").onchange();return;}
  const el=e.target.closest("[data-action],[data-point],[data-open]");
  if(el){
    if(el.dataset.open)return choose(el.dataset.open);
    if(el.dataset.point!=null)point=Number(el.dataset.point);
    switch(el.dataset.action){
      case "fold":folded=!folded;render();return;
      case "zoom":document.querySelector("#zoom h2").textContent=plotTitle();$("large").innerHTML=draw(true);$("zoom").showModal();return;
      case "prev":case "next":{
        const delta=el.dataset.action==="next"?1:-1;
        if(multi){const ns=levels();level=ns[ns.indexOf(level)+delta];}
        else point+=delta;
      }
    }
  }else if(e.target.closest("#plot")){
    const svg=$("plot"),p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const dist=d=>Math.hypot(d.cx.baseVal.value-p.x,d.cy.baseVal.value-p.y);
    const d=[...svg.querySelectorAll("circle[data-i]")].reduce((a,b)=>dist(a)<dist(b)?a:b);
    if(multi)level=Number(d.dataset.n);else point=Number(d.dataset.i);
  }else return;
  update();
  document.querySelector("tr.active")?.scrollIntoView({block:"nearest"});
};
$("view").onkeydown=e=>{if(e.key==="Enter"&&e.target.dataset.point!=null)e.target.click();};
$("close").onclick=()=>$("zoom").close();
$("reset").onclick=()=>{
  for(const k of ["search","lot","batch","board","wave"])$(k).value="";
  filter();
};
$("mode").onchange=()=>{
  multi=false;point=0;
  $("many").hidden=mode()!=="regular";
  filter();
};
$("one").onclick=()=>choose(single()?.id);
$("many").onclick=()=>{
  multi=true;
  if(!selected.size&&single()&&latest(single()))selected.add(single().id);
  filter();
};
$("all").onclick=()=>{selected=new Set(visible.filter(latest).map(c=>c.id));render();};
$("clear").onclick=()=>{selected.clear();render();};
for(const id of ["lot","batch","board","wave"])$(id).onchange=filter;
$("search").oninput=filter;
for(const id of ["svg","csv","png"])$(id).onclick=()=>{
  $("export").open=false;
  if(id==="csv")exportCsv();else exportImage(id==="png").catch(()=>alert("图像导出失败，请尝试 SVG"));
};
document.addEventListener("click",e=>{if(!e.target.closest("#export"))$("export").open=false;});

async function load(){
  $("reload").disabled=true;
  $("source").textContent="正在读取…";
  try{
    if(fromFile){
      cells=window.demoCells;
      document.querySelectorAll(".tools a").forEach(a=>a.hidden=true);
      $("source").textContent="虚构数据 · 离线示例";
    }else{
      const res=await fetch("/api/v1/sync",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
      if(!res.ok)throw Error((await res.json()).error);
      const {rows}=await res.json();
      const {workshopData,curvesFor,housingOf}=await import("./records.mjs");
      const view=new Map(rows.map(v=>[v.row.kind+":"+v.row.id,v]));
      const {trays}=workshopData(view);
      cells=trays.flatMap(tray=>tray.items.filter(i=>i.trace.cell).map(({trace:x,pos})=>({
        id:x.cell.id,code:x.cell.code,short:x.cell.code.split("-").slice(-2).join("-"),lot:tray.lot,
        tray:tray.code,pos,batch:x.batch.id,batchName:x.batch.name,board:x.cell.board["基板型号"],
        cooler:housingOf(view,x.cell.id),tests:[...x.tests,...curvesFor(view,x.cell.id)].reverse().map(t=>({...t,
          housing:housingOf(view,x.cell.id,t),date:t.at.slice(0,10),ambient:t.ambient??view.get("test:"+t.id)?.row.ambient,note:t.note??view.get("test:"+t.id)?.row.note,device:t.laser["激光器编号"],wave:t.laser["波长 (nm)"],calibration:t.laser["标定版本"]}))
      }))).sort((a,b)=>a.code.localeCompare(b.code));
      $("source").textContent=(document.body.dataset.demo?"试用库":"共享主库")+" · "+new Date().toLocaleTimeString();
    }
    const requested=new URLSearchParams(location.search).get("cell");
    if(requested){
      if(!cells.some(c=>c.id===requested))throw Error("该片未同步到主库，请先同步。");
      focusId=requested;
      const targetMode=new URLSearchParams(location.search).get("mode");
      if(Object.hasOwn(types,targetMode))$("mode").value=targetMode;
      $("many").hidden=mode()!=="regular";
      history.replaceState(null,"","/manage");
    }
    // 刷新保留多片对比的勾选，失效测次由 filter 重新筛选。
    if(!multi)selectedTest.clear();
    filters();filter();
  }catch(e){
    $("source").textContent="读取失败";
    $("view").textContent="读取失败，请检查连接或在系统设置中配对。"+e.message;
    $("export").hidden=true;cells=[];visible=[];list();
    $("locate").hidden=true;$("field").href="/testing";
  }finally{$("reload").disabled=false;}
}
$("reload").onclick=load;
load();
