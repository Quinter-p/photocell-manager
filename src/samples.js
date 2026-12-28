"use strict";

// 排布参考项目中的蓝膜取片图。批内先从下到上、同排从左到右编号，仅供演示。
const layout = [" 066 ", "00555", "45555", "34444", "22333", "22222", "11112", "11   "];
const examples = [],
  empty = [],
  counter = {};
for (let r = 7; r >= 0; r--)
  [...layout[r]].forEach((v, c) => {
    if (v === " ") return;
    const pos = "ABCDEFGH"[r] + (c + 1);
    if (v === "0") {
      empty.push(pos);
      return;
    }
    const batch = Number(v),
      n = (counter[v] = (counter[v] || 0) + 1);
    const id = pad(batch) + "-" + pad(n),
      idx = examples.length;
    const sub =
      batch === 1
        ? n <= 3
          ? "陶瓷"
          : "铝"
        : batch === 2
          ? n <= 4
            ? "陶瓷"
            : "铝"
          : batch === 5 && n >= 4
            ? "铝"
            : "薄铜";
    const step =
      id === "03-02"
        ? 2
        : [5, 4, 3, 5, 2, 4, 3, 1, 4, 2, 5, -1, 1, 4, 3, 2, 1, 4, 2, 1, 3, 2, -1, 1, 2, 0, 1, 3, 1, 0, 0, 0][
            idx
          ];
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
let samples = examples.slice(),
  page = 0,
  current = "03-02",
  filter = 0,
  query = "",
  zoom = false;
const drafts = new Map(),
  sample = () => samples.find((s) => s.id === current);
const tone = (b) =>
  colors[b <= 6 ? b - 1 : 6 + [...new Set(samples.map((s) => s.batch).filter((n) => n > 6))].indexOf(b)];
const screening = (s) => (s.step === 0 ? "待初筛" : s.step < 0 ? "初筛异常" : "初筛正常");
const tag = (s) =>
  `<span class="tag ${s.step === 0 ? "wait" : s.step < 0 ? "bad" : "ok"}">${screening(s)}</span>`;
const stage = (s) => (s.step === 5 ? "报告已完成" : s.step < 0 ? "流程终止" : stages[s.step]);
const reading = (s) => (s.voltage ? s.voltage + " V" : "—");
