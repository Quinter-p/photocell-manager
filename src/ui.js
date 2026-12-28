"use strict";
// 独立离线界面。示例记录和表单内容均只在当前页面内存中保留。
const $ = (id) => document.getElementById(id);
const paths = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  folder: "M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18",
  scope:
    "M3 5a2 2 0 0 1 2-2h4m6 0h4a2 2 0 0 1 2 2v4m0 6v4a2 2 0 0 1-2 2h-4m-6 0H5a2 2 0 0 1-2-2v-4M3 9V5m4 7h3l2-4 2 8 2-4h1",
  layers: "m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
  chart: "M3 3v18h18M6 16l5-6 3 3 7-9m-5 0h5v5",
  fan: "M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM10 10c-5-6 1-10 6-7 3 2-2 4-2 7m0 1c8-1 9 6 4 9-4 2-3-4-6-6m-2-1c-3 8-10 4-8-2 1-4 4 0 8-1",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 12h8m-8 4h6",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4 2.8q-1 .4-1 2.2m0 3h.01",
  menu: "M3 3h18v18H3zM9 3v18",
  next: "m9 6 6 6-6 6",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  expand: "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6",
  shrink: "M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6",
  plus: "M12 5v14M5 12h14",
  x: "M6 6l12 12M6 18 18 6",
  check: "m5 12 5 5L20 7",
  search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  upload: "M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5m0-9h.01",
  back: "M20 12H4m7 7-7-7 7-7",
};
const icon = (name) =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8"><path d="${paths[name]}"/></svg>`;
const safe = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const btn = (act, label, cls = "btn", i = "") =>
  `<button type="button" class="${cls}" data-act="${act}">${i ? icon(i) : ""}${label}</button>`;
const ib = (act, label, i) =>
  `<button type="button" class="iconBtn" title="${label}" aria-label="${label}" data-act="${act}">${icon(i)}</button>`;
const pages = ["蓝膜总览", "样片档案", "裸片初筛", "基板封装", "裸片效率测试", "散热结构封装", "单片报告"];
const icons = ["grid", "folder", "scope", "layers", "chart", "fan", "file"];
const stages = pages.slice(2);
const pad = (n) => String(n).padStart(2, "0");
const colors = [
  "#4266cb",
  "#098881",
  "#8256d4",
  "#c67323",
  "#197dab",
  "#c54a72",
  "#558076",
  "#95593b",
  "#455068",
];
