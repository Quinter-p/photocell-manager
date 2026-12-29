// 可选端到端用例。使用单独的临时浏览器配置和内存主库。
import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { service } from "./server.mjs";
import { fixture, reserve } from "./fixture.mjs";

const {chromium} = createRequire(import.meta.url)("playwright");
const server=service(":memory:");
server.listen(0,"127.0.0.1");
await once(server,"listening");
const url="http://127.0.0.1:"+server.address().port+"/";
let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge",headless:true});
  const desktop=await browser.newContext({viewport:{width:1280,height:720}});
  const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];
  async function open(context) {
    const page=await context.newPage();
    page.setDefaultTimeout(5500);
    page.on("pageerror",e=>errors.push(e.message));
    page.on("dialog",d=>d.accept());
    await page.goto(url);
    await wait(page,"shell","已就绪");
    await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    return page;
  }
  async function wait(page,id,value) {
    try {await page.locator("#"+id).filter({hasText:value}).first().waitFor();}
    catch(err) {console.error(await page.locator("body").innerText(),errors);throw err;}
  }
  const file=fixture(), pc=await open(desktop);
  async function load(data) {
    await pc.setInputFiles("#file",{name:"sim.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(data))});
    await wait(pc,"message","已接收");
    await wait(pc,"link","已同步");
  }
  await load(file);
  let phone=await open(mobile);
  await wait(phone,"identity","E4");
  await mobile.setOffline(true);
  await phone.fill("#cooler","S1");
  await phone.locator("#assembly button").click();
  await wait(phone,"stage","完整封装后");
  await phone.fill("#laser","A");
  await phone.fill("#wave","1550");
  for (const [n,nominal,input,output] of [[1,"10","9.95","3.70"],[2,"12","11.9","4.1"],[3,"14","14","5"]]) {
    await phone.fill("#nominal",nominal);
    await phone.fill("#input",input);
    await phone.fill("#output",output);
    if (n===1) await phone.fill("#vmpp","5.2");
    await phone.click("#save");
    await wait(phone,"number","已存 "+n+" 档");
  }
  await wait(phone,"results","37.19%");
  await wait(phone,"status","待传 4");
  await phone.close();
  await load(reserve(file));
  phone=await open(mobile);
  await wait(phone,"number","已存 3 档");
  await phone.locator("#results button").nth(1).click();
  assert.equal(await phone.inputValue("#vmpp"),"");
  await phone.fill("#reason","读数更正");
  await phone.fill("#output","4.2");
  await phone.click("#save");
  await wait(phone,"status","待传 5");
  await phone.click("#finish");
  await wait(phone,"status","待传 6");
  if (process.env.TEST_PACKET) {
    const event=phone.waitForEvent("download");
    await phone.click("#packet");
    const path=await (await event).path();
    for (let i=0;i<2;i++) {
      await pc.setInputFiles("#file",path);
      await wait(pc,"message","待传文件已核对");
    }
    await wait(pc,"results","35.29%");
  }
  await mobile.setOffline(false);
  await phone.click("#sync");
  await wait(phone,"status","待传 0 · 待核对 0");
  await wait(phone,"link","已同步");
  await pc.click("#sync");
  await wait(pc,"results","35.29%");
  await wait(pc,"counts","3 个测点");
  for (const p of [pc,phone]) {
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(await p.locator("#warning").innerText(),"");
  }
  const data=await (await fetch(url+"api/v1/sync",{method:"POST",headers:{"content-type":"application/json"},body:"{}"})).json();
  assert.equal(data.rows.filter(x=>x.row.kind==="board").length,2);
  assert.equal(data.rows.filter(x=>x.row.kind==="point").length,3);
  assert.deepEqual(errors,[]);
  console.log("PASS Edge 1280x720 + 390x844, offline restart, 3 points, correction, same tray 002, reconnect");
} finally {
  await browser?.close();
  server.close();
}
