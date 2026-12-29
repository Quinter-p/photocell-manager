"use strict";
// 离线界面的通用组件。
const $ = (id) => document.getElementById(id);
const paths = {
  library: "M4 3h12l4 4v14H4zM15 3v5h5M8 12h8m-8 4h5",
  laser: "m3 9 4-4 9 9-4 4zM14 16l6 6M17 10l3-2m-2 5h4M10 19l-2 3",
  copy: "M9 9h12v12H9zM5 15H3V3h12v2",
  edit: "m3 21 5-1L21 7l-4-4L4 16zM14 6l4 4",
  trash: "M3 6h18m-16 0 1 15h12l1-15M9 6V3h6v3M10 10v7m4-7v7",
  trays: "M3 5h18M3 12h18M3 19h18M7 3v4M7 10v4M7 17v4",
  disk: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM8 8h8v8H8zM12 8v8M8 12h8",
  sliders: "M3 6h5m4 0h9M3 12h11m4 0h3M3 18h3m4 0h11M8 4h4v4H8zM14 10h4v4h-4zM6 16h4v4H6z",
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
const pages = ["蓝膜总览", "样片档案", "裸片初筛", "基板焊接", "焊后测试", "后续封装与测试", "单片报告"];
const icons = ["grid", "folder", "scope", "layers", "chart", "fan", "file"];
const stages = pages.slice(2);
const LIST = pages.push("蓝膜盘列表") - 1;
icons.push("trays");
const LIBRARY = pages.push("参数模板库") - 1;
icons.push("library");
const TRACE = pages.push("实物追溯") - 1;
icons.push("disk");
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
