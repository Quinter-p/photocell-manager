// 用同一套规则检查本地暂存区和 GitHub 上的提交。只依赖 Node.js 与 Git。
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
process.chdir(path.join(__dirname, ".."));

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
}

const types = { A: "新增", M: "修改", D: "删除", R: "重命名", T: "类型变更" };
const fields = ["目的", "优先复核", "验证结果", "风险与回退"];
const placeholder = "待填写";
const reportPath = /^changes\/\d{8}-\d{6}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;

function changes(rev) {
  const base = rev ? [rev + "^", rev] : ["--cached", "HEAD"];
  const files = [], reports = [];
  // -z 保留空格和中文路径。报告目录单独比较，避免报告与业务文件被判成相互重命名。
  for (const isReport of [false, true]) {
    const paths = isReport ? ["changes/"] : [".", ":(exclude)changes/"];
    const tokens = git("diff", ...base, "--name-status", "-z", "--find-renames=50%",
      "--no-ext-diff", "--no-textconv", "--", ...paths).split("\0");
    for (let i = 0; i < tokens.length - 1;) {
      const op = tokens[i++][0];
      const old = op === "R" ? tokens[i++] : null;
      const file = tokens[i++];
      if (!types[op]) throw Error("请先解决未合并的文件 " + file);
      (isReport ? reports : files).push({ op, old, file });
    }
  }
  return { files, reports };
}

function label(file) {
  return "`" + file.replaceAll("|", "\\|").replaceAll("`", "%60") + "`";
}

function fileCell({ op, old, file }) {
  const url = file.split("/").map(encodeURIComponent).join("/").replaceAll("(", "%28").replaceAll(")", "%29");
  const link = op === "D" ? label(file) : "[" + label(file) + "](../" + url + ")";
  return (old ? label(old) + " → " : "") + link;
}

function create(slug) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug || "")) throw Error("请输入简短英文任务名，如 screening-form");
  const { files, reports } = changes();
  if (reports.length) throw Error("暂存区已有报告，请直接编辑并重新暂存该报告");
  if (!files.length) throw Error("请先用 git add 暂存本次改动");
  const date = new Date();
  const stamp = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  const name = "changes/" + stamp + "-" + slug + ".md";
  const lines = ["# " + placeholder, "", ...fields.map(k => "- **" + k + "** " + placeholder), "",
    "| 操作 | 文件 | 函数、字段或段落 | 具体改动及影响 |", "| --- | --- | --- | --- |",
    ...files.map(f => `| ${types[f.op]} | ${fileCell(f)} | ${placeholder} | ${placeholder} |`)];
  fs.mkdirSync("changes", { recursive: true });
  fs.writeFileSync(name, lines.join("\n") + "\n", { flag: "wx" });
  console.log(name);
}

function check(rev) {
  const { files, reports } = changes(rev);
  if (!files.length && !reports.length) return;
  if (reports.length !== 1 || reports[0].op !== "A" || !reportPath.test(reports[0].file)) {
    throw Error("每次提交须新增一份报告，不能覆盖旧报告。请运行 node tools/report.cjs new 任务英文名 并填写、暂存");
  }
  const name = reports[0].file;
  // 读取将被提交的内容，避免把工作区里尚未暂存的修改算入检查。
  const text = git("show", (rev || "") + ":" + name);
  const lines = text.split(/\r?\n/);
  if (text.includes(placeholder) || !lines[0].match(/^# \S/)) throw Error(name + " 的标题或内容尚未填写");
  for (const key of fields) {
    const prefix = "- **" + key + "** ";
    if (!lines.some(line => line.startsWith(prefix) && line.slice(prefix.length).trim())) {
      throw Error(name + " 缺少 " + key);
    }
  }
  const rows = lines.filter(s => s.trimStart().startsWith("|") && !s.startsWith("| 操作 |") && !/^\|[ |:-]+$/.test(s));
  const missing = [];
  for (const f of files) {
    const prefix = `| ${types[f.op]} | ${fileCell(f)} | `;
    const i = rows.findIndex(row => row.startsWith(prefix));
    if (i < 0) {
      missing.push(prefix);
      continue;
    }
    const detail = rows.splice(i, 1)[0].slice(prefix.length);
    if (!/^\s*[^|\s][^|]*\|\s*[^|\s][^|]*\|\s*$/.test(detail)) {
      throw Error(f.file + " 需要填写定位和改动说明，列内请勿使用竖线");
    }
  }
  if (rows.length || missing.length || !files.length) {
    throw Error(["文件清单与 Git 不符。请核对并重新暂存报告。", ...missing.map(s => "缺少 " + s),
      ...rows.map(s => "多报或格式有误 " + s)].join("\n"));
  }
  console.log("通过 " + (rev ? rev.slice(0, 8) + " " : "") + name + "，共 " + files.length + " 个文件");
}

function range(before, head) {
  if (![before, head].every(x => /^[a-f0-9]{40}$/.test(x))) throw Error("需要传入完整的起止提交 SHA");
  const base = /^0+$/.test(before) ? "origin/main" : before;
  const commits = git("rev-list", "--reverse", "--no-merges", base + ".." + head).trim().split("\n").filter(Boolean);
  let failed = 0;
  for (const rev of commits) {
    try { check(rev); }
    catch (e) { console.error(rev.slice(0, 8), e.message); failed++; }
  }
  if (failed) throw Error(failed + " 个提交未通过检查");
}

try {
  const [command, a, b] = process.argv.slice(2);
  if (command === "new") create(a);
  else if (command === "check" && !a) check();
  else if (command === "range") range(a, b);
  else throw Error("用法：node tools/report.cjs new <slug> 或 node tools/report.cjs check");
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
