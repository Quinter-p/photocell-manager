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
const workshop = readFileSync(new URL("../index.html",import.meta.url),"utf8")
  .replace("<body>",'<body data-workshop="true">')
  .replace("</body>",'<script type="module" src="/workshop.mjs"></script></body>')
  .replace("V0.3.1 本地版","共享工作区");
files.set("/workshop","text/html");
files.set("/workshop.mjs","text/javascript");
files.set("/records.mjs","text/javascript");
for (const [,asset] of workshop.matchAll(/(?:href|src)="(src\/[\w.-]+)"/g))
  files.set("/"+asset,asset.endsWith(".css")?"text/css":"text/javascript");

export const defaultDB = fileURLToPath(new URL("../data/photocell.sqlite", import.meta.url));
export function service(path = defaultDB, demoFile = null, lan = null) {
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
  const handle = async (req,res) => {
    const send = (code, data, mime="application/json") => {
      res.writeHead(code,{"Content-Type":mime+"; charset=utf-8","Cache-Control":"no-store",
        "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
        "Content-Security-Policy":"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'"});
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    };
    try {
      if (req.url.startsWith("/?cell=")) req.url="/";
      const host = (lan?.ip || "127.0.0.1")+":"+req.socket.localPort;
      const origin = (lan?"https://":"http://")+host;
      if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== origin))
        return send(403,{error:"请使用已配置的同源地址"});
      if (req.method==="GET" && req.url==="/favicon.ico") return send(204,null);
      if (req.method === "GET" && files.has(req.url)) {
        if (req.url==="/workshop") return send(200, Buffer.from(demoFile ? workshop.replace("<body ",'<body data-demo="true" ') : workshop), "text/html");
        const file = req.url === "/" ? "/index.html" : req.url.startsWith("/src/") ? "."+req.url : req.url;
        const source=readFileSync(new URL("."+file,import.meta.url));
        if (demoFile && file === "/index.html")
          return send(200,Buffer.from(source.toString().replace("<body>",'<body data-demo="true">')),files.get(req.url));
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
