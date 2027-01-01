// 真实服务、临时 SQLite、独立手机和电脑浏览器上下文。只使用虚构数据。
import {createRequire} from "node:module";
import assert from "node:assert/strict";
import {plan,keyOf} from "./model.mjs";
import {readFile} from "node:fs/promises";
import {once} from "node:events";
import {service} from "./server.mjs";
import {fixture} from "./fixture.mjs";
const {chromium}=createRequire(import.meta.url)("playwright");
const server=service(":memory:",fixture());
server.listen(0,"127.0.0.1");
await once(server,"listening");
const base="http://127.0.0.1:"+server.address().port;
const minutes=[0,.25,1,5,30];
function checkSpacing(xs){
  assert.equal(xs.length,minutes.length);
  const span=xs.at(-1)-xs[0];
  assert.ok(span>0);
  for(const [i,t] of minutes.entries()){
    assert.ok(Math.abs((xs[i]-xs[0])/span-t/30)<1e-6,`时间 ${t} min 位置不正确：${xs}`);
  }
}
const positions=locator=>locator.evaluateAll(dots=>dots.map(d=>Number(d.getAttribute("cx"))));
let browser,page;
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge",headless:true});
  const mobile=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  page=await mobile.newPage();
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message);});
  const click=key=>page.locator('[data-do="'+key+'"]:visible').last().click();
  const fill=(key,value)=>page.fill("#"+key,String(value));
  const wait=key=>page.waitForSelector('[data-do="'+key+'"]');
  const finish=async()=>{await click("finish");await click("done");await wait("begin");};
  const save=async v=>{
    await fill("reading",v);await click("save");
    await page.waitForFunction(()=>document.getElementById("reading")?.value==="");
  };
  await page.goto(base+"/testing");
  await wait("begin");
  await page.evaluate(()=>navigator.serviceWorker.ready);
  await click("laser");await click("newLaser");await fill("laserId","SIM");
  await fill("cal","2 0.75 1.98\n3 1.10 3.02\n10 3.60 9.88");
  await click("accept");await wait("begin");await click("begin");
  assert.match(await page.innerText(".panel"),/1.98/);
  await save(0);
  assert.match(await page.innerText(".panel"),/3.02/);
  await page.waitForFunction(()=>document.querySelector("#status").textContent==="已同步");
  await mobile.setOffline(true);
  await fill("reading",1.1);await page.reload();
  await page.waitForSelector("#reading");
  assert.equal(await page.inputValue("#reading"),"1.1");
  await click("save");await page.waitForFunction(()=>document.querySelector("#reading").value==="");
  await finish();
  await click("mode:1");await click("begin");await click("accept");await save(.12);
  await page.reload();await wait("save");
  assert.match(await page.innerText(".panel"),/6.40/);
  await save(.25);await click("data");await click("edit:0");await fill("current",.11);
  await click("accept");await page.locator('#app [data-do^="resume:"]').click();await finish();
  await click("mode:2");await click("more");await page.check("#dual");await click("accept");
  await click("begin");await click("accept");
  for(const min of minutes){
    await click("time");await fill("minutes",min);await click("accept");
    await fill("temp",25+min/10);await fill("inner",26+min/10);await save(3.7-min/500);
  }
  await click("data");
  assert.match(await page.innerText("#app tbody"),/0\.25/);
  await click("tab:1");
  checkSpacing(await positions(page.locator(".plot .dot")));
  assert.deepEqual(await page.locator('.plot text[y="211"]').allTextContents(),["0","5","10","15","20","25","30"]);
  await page.locator(".plot .dot").nth(1).evaluate(dot=>{
    const {x,y,width,height}=dot.getBoundingClientRect();
    dot.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,clientX:x+width/2,clientY:y+height/2}));
  });
  assert.match(await page.innerText("#cursor"),/0\.25 min/);
  await page.locator('#app [data-do^="resume:"]').click();
  await finish();await page.reload();await wait("begin");
  assert.match(await page.innerText("#status"),/待同步/);
  await mobile.setOffline(false);
  await page.waitForFunction(()=>document.querySelector("#status").textContent==="已同步");
  const desktop=await browser.newPage({viewport:{width:1280,height:720}});
  desktop.setDefaultTimeout(5000);
  desktop.on("pageerror",e=>errors.push(e.message));
  await desktop.goto(base+"/manage");
  await desktop.waitForSelector("#plot");
  assert.equal(await desktop.locator("#plot circle[data-i]").count(),2);
  await desktop.selectOption("#mode","iv");
  assert.match(await desktop.innerText("tbody"),/0.11/);
  await desktop.selectOption("#mode","stability");
  assert.equal(await desktop.locator("#plot circle[data-i]").count(),15);
  const xs=await positions(desktop.locator("#plot circle[data-i]"));
  for(let i=0;i<15;i+=5)checkSpacing(xs.slice(i,i+5));
  const spark=await desktop.locator("#list polyline").first().getAttribute("points");
  checkSpacing(spark.split(" ").map(pair=>Number(pair.split(",")[0])));
  assert.equal(await desktop.innerText('tr[data-point="1"] td:first-child'),"0.25");
  assert.match(await desktop.textContent('#plot circle[data-i="1"] title >> nth=0'),/0\.25 min/);
  await desktop.click('[data-action="zoom"]');
  checkSpacing((await positions(desktop.locator("#large circle[data-i]"))).slice(0,5));
  await desktop.click("#close");
  await desktop.click("#export summary");
  const pending=desktop.waitForEvent("download");
  await desktop.click("#svg");
  const svg=await readFile(await (await pending).path(),"utf8");
  const exported=await desktop.evaluate(xml=>{
    const doc=new DOMParser().parseFromString(xml,"image/svg+xml");
    return [...doc.querySelectorAll("circle[data-i]")].map(d=>Number(d.getAttribute("cx")));
  },svg);
  assert.equal(exported.length,15);
  for(let i=0;i<15;i+=5)checkSpacing(exported.slice(i,i+5));
  // 短时、非零起点和单点不能被整分钟取整吞掉。
  assert.deepEqual(await desktop.evaluate(()=>minuteTicks(0,.25)),[0,.05,.1,.15,.2,.25]);
  assert.deepEqual(await desktop.evaluate(()=>minuteTicks(2.25,2.25)),[2.25]);
  assert.equal(await desktop.evaluate(()=>linearFraction(2.25,2.25,2.25)),.5);
  assert.equal(await desktop.evaluate(()=>linearFraction(6,5,15)),.1);
  assert.match(await desktop.innerText("tbody"),/37.45/);
  await desktop.fill("#search","missing");
  await desktop.click("#reset");await desktop.waitForSelector("#plot");
  const response=await fetch(base+"/api/v1/sync",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});
  const {rows}=await response.json();
  const records=kind=>rows.filter(v=>v.row.kind===kind).map(v=>v.row);
  assert.equal(records("point").length,2);
  assert.equal(records("sample").length,7);
  assert.equal(records("curveEnd").length,2);
  assert.deepEqual(records("sample").filter(p=>p.time!=null).map(p=>p.time),[0,.25,1,5,30]);
  const view=new Map(rows.map(v=>[keyOf(v.row),v]));
  const sample=records("sample").find(p=>p.time===0);
  const correction={id:"change",rows:[{...sample,temp:26}],base:view.get(keyOf(sample)).version,reason:"测试更正"};
  const changed=plan(view,correction).next;
  assert.throws(()=>plan(changed,{...correction,rows:[{...sample,temp:27}]}),/差异/);
  assert.throws(()=>plan(view,{...correction,rows:[{...sample,time:1}]}),/重复/);
  assert.throws(()=>plan(view,{...correction,rows:[{...sample,inner:null}]}),/温度/);
  assert.throws(()=>plan(view,{id:"after",rows:[{...sample,no:88,id:sample.test+".88",time:100}]}),/已完成/);
  assert.deepEqual(errors,[]);
  console.log("通过 · 三类读数、保存换档、离线重载与更正、补传、手机/电脑/导出时间轴比例");
}catch(e){
  if(page)console.error((await page.innerText("body")).slice(-480));
  throw e;
}finally{
  await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r));
}
