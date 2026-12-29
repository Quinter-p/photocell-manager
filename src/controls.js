"use strict";

const batches = () => [...new Set(samples.map((s) => s.batch).filter(Boolean))].sort((a, b) => a - b);
const options = (arr, value) =>
  arr
    .map(([k, v]) => `<option value="${k}" ${String(k) === String(value) ? "selected" : ""}>${v}</option>`)
    .join("");
const batchSelect = () =>
  `<select aria-label="筛选批次" id="batch">${options([[0, "全部批次"], ...batches().map((n) => [n, "第 " + n + " 批"])], filter)}</select>`;
const picker = () =>
  `<select aria-label="切换样片" id="pick">${options(
    samples.map((s) => [s.id, s.n ? "样片 " + s.id + "　" + s.pos : s.pos + " · 待编号"]),
    current,
  )}</select>`;
const hint = (t) => `<div class="hint">${icon("info")}${t}</div>`;
const search = () =>
  `<div class="search">${icon("search")}<input id="search" aria-label="搜索样片编号" autocomplete="off" placeholder="搜索片号，如 ${defaultExampleId}" value="${safe(query)}">${ib("clear", "清空搜索", "x")}<div hidden class="results" id="results"></div></div>`;
