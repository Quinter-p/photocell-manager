// 运行 node p0/manage-test.mjs。浏览器使用全新配置，主库仅存在于内存。
import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { service } from "./server.mjs";
import { fixture } from "./fixture.mjs";

const {chromium}=createRequire(import.meta.url)("playwright");
const server=service(":memory:");
server.listen(0,"127.0.0.1");
await once(server,"listening");
const base="http://127.0.0.1:"+server.address().port;
async function sync(op){
  const res=await fetch(base+"/api/v1/sync",{
    method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({op})
  });
  const data=await res.json();
  assert.ok(res.ok,data.error);
  return data;
}

let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge",headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(5500);
  await page.goto(base+"/manage");
  await page.getByText(/尚无已焊实物/).waitFor();

  // 两个盘的实物短号相同，第一片最新测次已作废。
  for(let i=1;i<=2;i++){
    const file=fixture(), x=file.tray.items[0].trace;
    file.tray.code="TR-2612-0"+i;
    x.cell.code="PC-2612-0"+i+"-Al-001";
    x.tests=[1,2].map(visit=>({
      id:"test"+i+"v"+visit,stage:"welded",visit,at:file.exported,
      laser:{"激光器编号":"T","波长 (nm)":i===2&&visit===1?808:1550},
      points:[{nominal:2,input:1.98,output:0},{nominal:10,input:i===1?9.95:9.88,output:visit===1?3.7:3.8}]
    }));
    await sync({id:"file"+i,file});
    if(i===1)await sync({id:"void2",rows:[{kind:"testStatus",id:"test1v2",at:file.exported,voided:true}]});
  }
  const before=(await sync()).cursor;
  await page.click("#reload");
  await page.waitForSelector("#plot");
  assert.equal(await page.inputValue("[data-test]"),"test1v1");
  await page.selectOption("[data-test]","test1v2");
  assert.ok(await page.isHidden("#export"));
  await page.click("#many");
  await page.click("#all");
  await page.selectOption("#wave","1550");
  assert.equal(await page.locator("#compareTable select option").count(),2);
  assert.match(await page.innerText("#compareTable"),/0\.00/);
  await page.click("[data-action=next]");
  const table=await page.innerText("#compareTable");
  for(const value of ["9.95","9.88","37.19","38.46"])assert.ok(table.includes(value));
  assert.equal(await page.locator("#compareTable tbody tr").count(),2);
  const positions=await page.locator('#plot circle[data-n="10"]').evaluateAll(dots=>dots.map(p=>p.getAttribute("cx")));
  assert.equal(positions.length,2);
  assert.equal(positions[0],positions[1]); // 两个实测值不同，名义档相同。
  await page.click('[data-action="zoom"]');
  const image=await page.textContent("#large");
  for(const text of ["转换效率","输入光功率","TR-2612-01","TR-2612-02"])assert.ok(image.includes(text));
  await page.click("#close");
  for(const ext of ["png","csv","svg"]){
    await page.click("#export summary");
    const pending=page.waitForEvent("download");
    await page.click("#"+ext);
    const download=await pending;
    assert.equal(await download.failure(),null);
    assert.ok(download.suggestedFilename().endsWith("."+ext));
  }
  for(const k of ["lot","batch","board"])await page.selectOption("#"+k,{index:1});
  await page.fill("#search","missing");
  await page.click("#reset");
  for(const k of ["lot","batch","board","wave","search"])assert.equal(await page.inputValue("#"+k),"");
  assert.deepEqual((await sync()).cursor,before);
  await page.click("[data-open]");
  await page.click("#field");
  await page.waitForSelector("#app .hero");
  await page.click(".jump[href^='/manage']");
  await page.waitForSelector("#plot");
  assert.deepEqual(errors,[]);
  console.log("数据管理通过 · 同短号分盘、波长筛选、作废隔离、测点对比、导出与只读检查");
} finally {
  await browser?.close();
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
}
