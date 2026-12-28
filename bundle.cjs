// 将离线入口引用的本地样式和脚本按原顺序内嵌，便于单文件演示。
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, file), "utf8");

const html = read("index.html")
  .replace(/<link rel="stylesheet" href="(src\/[\w.-]+\.css)"\s*\/?>/g,
    (_, file) => `<style>\n${read(file)}\n</style>`)
  .replace(/<script src="(src\/[\w.-]+\.js)"><\/script>/g,
    (_, file) => `<script>\n${read(file)}\n</script>`);

if (/(?:href|src)="src\//.test(html)) {
  throw new Error("发现未内嵌的资源，请检查 index.html 的引用方式。");
}
const out = path.join(__dirname, "dist", "光电池管理系统.html");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(out);
