"use strict";

// 演示盘从下到上、同排从左到右连续取片。批内顺序仅用于还原材质和识别旧编号。
const layout = [" 066 ", "00555", "45555", "34444", "22333", "22222", "11112", "11   "];
const examples = [],
  legacyExampleIds = new Map(),
  counter = {};
for (let r = 7; r >= 0; r--)
  [...layout[r]].forEach((v, c) => {
    if (v === " ") return;
    const pos = "ABCDEFGH"[r] + (c + 1);
    if (v === "0") return;
    const batch = Number(v),
      order = (counter[v] = (counter[v] || 0) + 1),
      idx = examples.length,
      n = idx + 1,
      id = pad(batch) + "-" + pad(n);
    legacyExampleIds.set(pos, pad(batch) + "-" + pad(order));
    const sub =
      batch === 1
        ? order <= 3
          ? "陶瓷"
          : "铝"
        : batch === 2
          ? order <= 4
            ? "陶瓷"
            : "铝"
          : batch === 5 && order >= 4
            ? "铝"
            : "薄铜";
    const step = [5, 4, 3, 5, 2, 4, 3, 1, 4, 2, 5, -1, 1, 4, 3, 2, 1, 4, 2, 1, 3, 2, -1, 1, 2, 0, 1, 3, 1, 0, 0, 0][idx];
    examples.push({
      id,
      pos,
      batch,
      n,
      step,
      sub: step >= 2 ? sub : "—",
      voltage: step === 0 ? "" : step < 0 ? "1.20" : (5.71 + ((idx * 7) % 17) / 100).toFixed(2),
    });
  });
const defaultExampleId = examples.find((s) => s.pos === "E4").id;
let page = 0,
  filter = 0,
  query = "",
  zoom = false;
const drafts = new Map(),
  sample = () => samples.find((s) => s.id === current);
const tone = (b) => !b ? "#64758e" : colors[b-1] || `hsl(${(b * 137.5) % 360} 58% 40%)`;
const screening = (s) => s.trace ? (s.trace.checks.length ? "初筛" + s.trace.checks.at(-1).result : "未初筛") : (s.step === 0 ? "待初筛" : s.step < 0 ? "初筛异常" : "初筛正常");
const tag = (s) =>
  `<span class="tag ${["未初筛","待初筛"].includes(screening(s)) ? "wait" : s.step < 0 ? "bad" : "ok"}">${screening(s)}</span>`;
const stage = (s) => s.trace ? traceState(s) : (s.step === 5 ? "报告已完成" : s.step < 0 ? "流程终止" : stages[s.step]);
const reading = (s) => (s.voltage ? safe(s.voltage) + " V" : "—");
