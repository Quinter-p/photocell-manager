// 用旧版盘数据形状测试升级，不读写浏览器用户数据。运行 node tools/test-demo-numbering.cjs。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = vm.createContext({ localStorage: { getItem: () => null } });
const read = (name) => fs.readFileSync(path.join(__dirname, "..", "src", name + ".js"), "utf8");
vm.runInContext(["ui", "samples", "trays"].map(read).join("\n"), context);
const { examples, upgradeDemoNumbers } = vm.runInContext("({examples, upgradeDemoNumbers})", context);
const counts = {};
const old = structuredClone(examples).map((s) => {
  const n = counts[s.batch] = (counts[s.batch] || 0) + 1;
  return { ...s, n, id: s.id.slice(0, 3) + String(n).padStart(2, "0") };
});
function added(pos, id) {
  const [batch, n] = id.split("-").map(Number);
  return { pos, id, batch, n, step: 0, voltage: "", sub: "—" };
}
function demo(...extra) {
  return { id: 1, date: "", selected: "03-02", items: structuredClone([...old, ...extra]) };
}
const b2 = added("B2", "06-03");
const t = demo(b2);
t.selected = b2.id;
assert.equal(upgradeDemoNumbers(t), undefined);
assert.equal(t.selected, "06-33");
assert.deepEqual(t.items.at(-1), { ...b2, legacyId: "06-03", n: 33, id: "06-33" });
assert.deepEqual(t.items.slice(0, 32), structuredClone(examples));
const saved = structuredClone(t);
upgradeDemoNumbers(t);
assert.deepEqual(t, saved);

const several = demo(b2, added("A2", "06-04"), added("B1", "07-01"));
upgradeDemoNumbers(several);
assert.deepEqual(several.items.slice(32).map((s) => s.id), ["06-33", "06-34", "07-35"]);
assert.equal(several.selected, "03-16");
const reserved = demo(b2, added("A2", "07-33"));
upgradeDemoNumbers(reserved);
assert.deepEqual(reserved.items.slice(32).map((s) => s.id), ["06-34", "07-33"]);

for (const protectedTray of [
  { ...demo(b2), id: 2 },
  { ...demo(b2), date: "2026-12-01" },
  { ...demo(b2), traceId: "existing" },
  { ...demo(b2), items: old.slice(1) },
  demo(added("B2", "06-16")),
  demo({ ...b2, voltage: "5.72" }),
  demo(b2, added("B1", "09-16")),
  demo(added("B2", "07-33"), added("B1", "08-33")),
]) {
  const before = structuredClone(protectedTray);
  upgradeDemoNumbers(protectedTray);
  assert.deepEqual(protectedTray, before);
}
console.log("PASS: 33/35 cells, selection, reload, reserved numbers, protected trays and conflicts");
