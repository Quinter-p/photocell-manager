import { createServer } from "node:http";
import { createServer as secureServer } from "node:https";
import { isIPv4 } from "node:net";
import { randomBytes,timingSafeEqual } from "node:crypto";
import { readFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { openMaster } from "./store.mjs";

const files = new Map([
  ["/","text/html"], ["/style.css","text/css"], ["/sw.js","text/javascript"],
  ["/app.mjs","text/javascript"], ["/offline.mjs","text/javascript"], ["/model.mjs","text/javascript"]
]);
for(const path of ["/legacy","/settings"])files.set(path,"text/html");
files.set("/navigation.css","text/css");
files.set("/navigation.js","text/javascript");
const withNav=html=>html.replace("</head>",'<link rel="stylesheet" href="/navigation.css"><script defer src="/navigation.js"></script></head>');
const workshop = readFileSync(new URL("../index.html",import.meta.url),"utf8")
  .replace("<body>",'<body data-workshop="true">')
  .replace("</body>",'<script type="module" src="/workshop.mjs"></script></body>')
  .replace("V0.3.1 本地版","共享工作区");
files.set("/manage","text/html");
files.set("/plot.js","text/javascript");
files.set("/testing.mjs","text/javascript");
const mobile=new Map([["/testing","index.html"],["/mobile.css","mobile.css"],["/time-axis.js","time-axis.js"],["/mobile.js","mobile.js"],["/optics.png","optics.png"]]);
for(const [path,asset] of mobile)files.set(path,asset.endsWith(".png")?"image/png":
  asset.endsWith(".html")?"text/html":asset.endsWith(".css")?"text/css":"text/javascript");
files.set("/manage.js","text/javascript");
files.set("/manage.css","text/css");
files.set("/manage-art.png","image/png");
files.set("/workshop","text/html");
files.set("/workshop.mjs","text/javascript");
files.set("/records.mjs","text/javascript");
for (const [,asset] of workshop.matchAll(/(?:href|src)="(src\/[\w.-]+)"/g))
  files.set("/"+asset,asset.endsWith(".css")?"text/css":"text/javascript");

export const defaultDB = fileURLToPath(new URL("../data/photocell.sqlite", import.meta.url));
export function service(path = defaultDB, demoFile = null, lan = null, previewOps = null) {
  if(previewOps&&(path!==":memory:"||!demoFile||lan))throw Error("示例测点只允许在本机内存试用库使用");
  if (lan && (!isIPv4(lan.ip) || !lan.cert || !lan.key || !/^[A-Za-z0-9_-]{24,128}$/.test(lan.secret || "")))
    throw Error("局域网模式需配置 IPv4 地址、证书、私钥和随机访问码");
  const sessions = new Map();
  function access(req,res,request) {
    if (!lan) return true;
    const now = Date.now();
    for (const [id,expires] of sessions) if (expires < now) sessions.delete(id);
    if (req.url==="/api/v1/pair") {
      const supplied=Buffer.from(typeof request?.secret==="string"?request.secret:"");
      const secret=Buffer.from(lan.secret);
      if (supplied.length!==secret.length || !timingSafeEqual(supplied,secret)) return false;
      const id=randomBytes(32).toString("base64url");
      sessions.set(id,now+86400000*7);
      res.setHeader("Set-Cookie","__Host-photocell="+id+"; Path=/; Max-Age=604800; SameSite=Strict; HttpOnly; Secure");
      return true;
    }
    return sessions.has(req.headers.cookie?.match(/(?:^|; *)__Host-photocell=([\w-]+)/)?.[1]);
  }
  mkdirSync(dirname(path),{recursive:true});
  const repo = openMaster(path);
  if (demoFile && !repo.read().cursor.seq) repo.apply({id:"demo",file:demoFile});
  if(previewOps)for(const op of previewOps)repo.apply(op);
  const handle = async (req,res) => {
    const send = (code, data, mime="application/json") => {
      res.writeHead(code,{"Content-Type":mime+"; charset=utf-8","Cache-Control":"no-store",
        "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
        "Content-Security-Policy":"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"});
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };
    try {
      if(req.method==="GET"&&/^\/(?:testing|workshop|manage|legacy)?\?cell=/.test(req.url))req.url=req.url.split("?")[0];
      const host = (lan?.ip || "127.0.0.1")+":"+req.socket.localPort;
      const origin = (lan?"https://":"http://")+host;
      if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin))
        return send(403,{error:"请使用已配置的同源地址"});
      if (req.method==="GET" && req.url==="/favicon.ico") return send(204,null);
      if (req.method === "GET" && files.has(req.url)) {
        const htmlPage=html=>send(200,Buffer.from(withNav(demoFile?html.replace(/<body\b/,previewOps?'<body data-demo="true" data-preview="true"':'<body data-demo="true"'):html)),"text/html");
        if(req.url==="/")return htmlPage('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>光电池管理系统</title></head><body><a href="/manage">进入数据管理</a></body></html>');
        if(req.url==="/settings"||req.url==="/legacy"){
          const base=readFileSync(new URL("./index.html",import.meta.url),"utf8");
          return htmlPage(req.url==="/settings"?base.replace("<body>",'<body data-settings="true">')
            .replace("选择实物","数据导入").replaceAll("现场记录","系统设置"):base);
        }
        if(mobile.has(req.url)){
          const data=readFileSync(new URL("../prototype/mobile/"+mobile.get(req.url),import.meta.url));
          if(req.url!=="/testing")return send(200,data,files.get(req.url));
          const html=data.toString().replace("<body>",'<body data-shared="true">')
            .replace("现场测试原型","封装与测试");
          return htmlPage(html);
        }
        if(req.url==="/workshop")return htmlPage(workshop);
        if (req.url==="/manage-art.png")
          return send(200,readFileSync(new URL("../prototype/mobile/optics.png",import.meta.url)),"image/png");
        if (req.url==="/manage"){
          const html=readFileSync(new URL("./manage.html",import.meta.url),"utf8");
          return htmlPage(html);
        }
        const file = req.url.startsWith("/src/") ? "."+req.url : req.url;
        const source=readFileSync(new URL("."+file,import.meta.url));
        return send(200,source,files.get(req.url));
      }
      if (req.method !== "POST" || !["/api/v1/sync","/api/v1/query","/api/v1/pair"].includes(req.url)) return send(404,{error:"无此接口"});
      if (req.headers["content-type"]?.split(";")[0] !== "application/json") return send(415,{error:"需要 JSON"});
      const chunks = [];
      let size = 0;
      for await (const data of req) {
        size += data.length;
        if (size > 8*1024*1024) return send(413,{error:"请求超过 8 MiB"});
        chunks.push(data);
      }
      let request;
      try { request = JSON.parse(Buffer.concat(chunks).toString()); }
      catch { return send(400,{error:"JSON 格式错误"}); }
      if (!access(req,res,request)) return send(401,{error:"请在当前设备重新配对，待传记录已保留"});
      if (req.url==="/api/v1/pair") return send(200,{ok:true});
      const {cursor,op} = request || {};
      let response, conflict = false;
      try {
        repo.verify(cursor);
        if (req.url==="/api/v1/query") return send(200,repo.query(request));
        if (demoFile && op?.file) return send(400,{error:"试用库不接收交接文件"});
        conflict = !!op;
        const ack = op ? {...repo.apply(op),id:op.id} : null;
        conflict = false;
        response = {...repo.read(cursor),ack};
      } catch (err) {
        if (err.code?.startsWith("ERR_SQLITE")) throw err;
        return send(409,{error:err.message,conflict});
      }
      send(200,response);
    } catch (error) {
      console.error(error.message);
      if (!res.headersSent) send(500,{error:"主库暂时不可用，请保留本机记录"});
    }
  };
  const server=lan ? secureServer({key:lan.key,cert:lan.cert,minVersion:"TLSv1.2"},handle) : createServer(handle);
  server.on("close",repo.close);
  return server;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const preview=process.argv.includes("--preview");
  if(preview){
    if(process.argv.includes("--lan")||process.argv.includes("--demo"))throw Error("曲线预览请单独使用 --preview");
    const {file,operations}=(await import("./preview.mjs")).curvePreview();
    const server=service(":memory:",file,null,operations);
    // 每次启动使用新的本机端口，避免命中上次临时库的浏览器离线队列。
    server.listen(0,"127.0.0.1",()=>console.log("虚构曲线预览，关闭后清空 · http://127.0.0.1:"+server.address().port+"/manage?cell=sample3"));
  }else await startDatabase();
}

async function startDatabase(){
  const demo = process.argv.includes("--demo");
  const port = demo ? 8766 : 8765;
  const db = demo ? resolve(dirname(defaultDB),"p0-demo.sqlite") : defaultDB;
  let lan=null;
  if (process.argv.includes("--lan")) {
    const ip=process.env.PC_LAN_IP;
    if (!isIPv4(ip) || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))
      throw Error("请指定本机私有网卡地址 PC_LAN_IP");
    const secret=process.env.PC_ACCESS || randomBytes(24).toString("base64url");
    lan={ip,secret,key:readFileSync(process.env.PC_KEY),cert:readFileSync(process.env.PC_CERT)};
    if (!process.env.PC_ACCESS) console.log("本次启动的局域网配对码（仅向组内提供）",secret);
  }
  const server = service(db, demo ? (await import("./fixture.mjs")).fixture() : null,lan);
  server.listen(port,lan?.ip || "127.0.0.1",()=>console.log(demo ? "独立试用库" : "光电池本机主库",
    (lan?"https://"+lan.ip:"http://127.0.0.1")+":"+port+"/\n",db,"\n按 Ctrl+C 停止"));
}
