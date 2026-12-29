"use strict";

// 蓝膜盘的固定 ID 与可编辑盘名分开。位置用行字母 + 完整列号表示，如 A10。
const trayKey = "photocell.trays.v1";
const coord = (r, c) => String.fromCharCode(65 + r) + (c + 1);
function gridPositions(rows, cols) {
  return Array.from({ length: rows * cols }, (_, i) => coord(Math.floor(i / cols), i % cols));
}
function positions(t) {
  return gridPositions(t.rows, t.cols).filter((p) => !t.omit.includes(p));
}
function freeSlots() {
  const used = new Set(samples.map((s) => s.pos));
  return positions(tray).filter((p) => !used.has(p));
}
function validSize(n) {
  return Number.isInteger(n) && n >= 1 && n <= 16;
}
function validateTray(t) {
  if (
    !Number.isSafeInteger(t.id) ||
    t.id < 1 ||
    !validSize(t.rows) ||
    !validSize(t.cols) ||
    ![t.name, t.lot, t.date].every((v) => typeof v === "string") ||
    !Array.isArray(t.omit) ||
    !Array.isArray(t.items)
  )
    throw Error("盘信息异常");
  const free = new Set(positions(t)),
    ids = new Set();
  if (!free.size) throw Error("无可用位置");
  for (const s of t.items) {
    if (
      !Number.isInteger(s.batch) ||
      s.batch < 1 ||
      s.batch > 99 ||
      !Number.isSafeInteger(s.n) ||
      s.n < 1 ||
      s.id !== pad(s.batch) + "-" + pad(s.n) ||
      ids.has(s.id) ||
      !free.delete(s.pos) ||
      !Number.isInteger(s.step) ||
      s.step < -1 ||
      s.step > 5 ||
      typeof s.sub !== "string" ||
      typeof s.voltage !== "string"
    )
      throw Error("样片数据异常");
    ids.add(s.id);
  }
}
// 仅修正整套匹配原始位置、编号及示例数据的内置盘。新增档案和其他盘保持原样。
function upgradeDemoNumbers(t) {
  if (!t || t.date !== "") return;
  const byPos = new Map(t.items.map((s) => [s.pos, s]));
  const isLegacy = examples.every((example) => {
    const old = byPos.get(example.pos);
    return old && old.id === legacyExampleIds.get(example.pos) &&
      old.step === example.step && old.sub === example.sub && old.voltage === example.voltage;
  });
  if (!isLegacy) return;
  if (t.items.some((s) => !legacyExampleIds.has(s.pos) && s.n <= examples.length)) {
    return "示例盘的新片号与手动建档冲突，已保留原编号。";
  }
  for (const example of examples) {
    const old = byPos.get(example.pos);
    if (t.selected === old.id) t.selected = example.id;
    old.id = example.id;
    old.n = example.n;
  }
}
function loadTrays() {
  const first = {
    id: 1,
    name: "蓝膜盘 01",
    lot: "",
    date: "",
    rows: layout.length,
    cols: layout[0].length,
    omit: gridPositions(layout.length, layout[0].length).filter(
      (p, i) => layout[Math.floor(i / layout[0].length)][i % layout[0].length] === " ",
    ),
    items: examples.slice(),
    selected: defaultExampleId,
  };
  let raw;
  try {
    raw = localStorage.getItem(trayKey);
    if (raw) {
      const { trays, active } = JSON.parse(raw);
      trays.forEach(validateTray);
      if (trays.some((t) => t.id === active) && new Set(trays.map((t) => t.id)).size === trays.length) {
        const demoNotice = upgradeDemoNumbers(trays.find((t) => t.id === 1));
        return { trays, active, raw, demoNotice };
      }
      throw Error("盘号异常");
    }
  } catch {
    return {
      trays: [first],
      active: 1,
      warning: raw
        ? "盘数据读取异常，原记录未被覆盖。当前仅临时演示。"
        : "浏览器未开放本地存储，本次更改关闭后丢失。",
    };
  }
  return { trays: [first], active: 1, raw };
}
const store = loadTrays();
let tray = store.trays.find((t) => t.id === store.active);
let samples = tray.items;
let current = samples.find((s) => s.id === tray.selected)?.id || samples[0]?.id || "";
const draftKey = () => [tray.id, current, page].join(":");

function persistTrays() {
  if (store.warning) return;
  tray.selected = current;
  try {
    if (localStorage.getItem(trayKey) !== store.raw) {
      store.warning = "另一窗口已更新盘列表。当前更改未保存，请先记录改动，再刷新。";
      return;
    }
    const raw = JSON.stringify({ trays: store.trays, active: tray.id });
    localStorage.setItem(trayKey, raw);
    store.raw = raw;
  } catch {
    store.warning = "浏览器无法保存蓝膜盘，关闭后会丢失本次更改。";
  }
}
function openTray(id, batch = 0, pick = "") {
  const next = store.trays.find((t) => t.id === id);
  saveDraft();
  tray.selected = current;
  tray = next;
  samples = tray.items;
  filter = batch;
  current =
    (batch ? samples.find((s) => s.batch === batch) : samples.find((s) => s.id === (pick || tray.selected)))
      ?.id ||
    samples[0]?.id ||
    "";
  persistTrays();
  // 此时页面仍是原盘的表单，不能再次保存到新盘的同号样片。
  go(0, current, false);
}
function trayPicker() {
  return `<select id="trayPick" title="${safe(tray.name)} · ${tray.rows} 行 × ${tray.cols} 列" aria-label="当前蓝膜盘">
    ${options(
      store.trays.map((t) => [t.id, safe(t.name)]),
      tray.id,
    )}</select>`;
}
function trayRows() {
  const term = query.trim().toLowerCase();
  const sorted = [...store.trays].sort((a, b) => Number(b === tray) - Number(a === tray) || b.id - a.id);
  return (
    sorted
      .map((t) => {
        const groups = [...new Set(t.items.map((s) => s.batch))].sort((a, b) => a - b);
        const matchesBatch = groups.some((b) => ["第" + b + "批", pad(b)].some((v) => v.includes(term)));
        const hit = t.items.find((s) => s.id === term);
        if (
          !matchesBatch &&
          ![t.name, t.lot, t.date, ...t.items.map((s) => s.id)].some((v) => v.toLowerCase().includes(term))
        )
          return "";
        const links = groups
          .map((b) =>
            btn(
              "openTray:" + t.id + ":" + b,
              `<i class="swatch" style="--tone:${tone(b)}"></i>第${b}批`,
              "batchLink",
            ),
          )
          .join("");
        return `<tr class="${t === tray ? "activeTray" : ""}"><td><div class="row"><i class="diskIcon">${icon("disk")}</i>
      <div><strong>${safe(t.name)}</strong> ${t === tray ? '<span class="tag wait">当前</span>' : ""}
      <small>${t.date ? safe(t.date) : "示例盘"}</small></div></div></td>
      <td>${safe(t.lot) || "—"}</td><td>${t.rows} × ${t.cols}</td>
      <td>${t.items.length} / ${positions(t).length}</td>
      <td><div class="batchLinks">${links || "<small>暂无样片</small>"}</div></td>
      <td><div class="tools">${btn("editTray:" + t.id, "设置", "link")}
      ${btn(hit ? "findTray:" + t.id + ":" + hit.id : "openTray:" + t.id, hit ? "定位 " + hit.id : "打开" + icon("next"), "link")}</div></td></tr>`;
      })
      .join("") || '<tr><td colspan="6">未找到匹配的盘或样片，请更换搜索条件。</td></tr>'
  );
}
function trayList() {
  return `<section class="card catalog"><div class="split bar"><h2>全部蓝膜盘　<span class="count">${store.trays.length} 盘</span></h2><small>点击批次查看该盘对应样片</small></div>
  <div class="scroll"><table><thead><tr>${["盘名 / 建立日期", "来料批号", "行 × 列", "已建档 / 可用位", "取片批次", "操作"].map((h) => "<th>" + h + "</th>").join("")}</tr></thead>
  <tbody id="trayRows">${trayRows()}</tbody></table></div></section>
  <p class="localNote">${icon("info")} 盘信息和建档编号保存在当前浏览器。请用同一文件路径打开，清除浏览器数据会丢失记录。</p>`;
}
function emptyTray() {
  return `<section class="card emptyTray"><i class="diskIcon">${icon("disk")}</i>
  <h2>${safe(tray.name)}</h2><p class="muted">${tray.rows} 行 × ${tray.cols} 列　共 ${positions(tray).length} 个可用位置</p>
  <p>还没有样片。选择蓝膜图上的空位，或点击下方按钮建立第一片档案。</p>
  ${btn("new", "样片建档", "btn primary", "plus")}${btn("page:" + LIST, "查看蓝膜盘列表", "link")}</section>`;
}

// 编辑器只改变副本，保存前验证已占位置仍在新范围内。
function trayEditor(id) {
  const source = store.trays.find((t) => t.id === id);
  const nextId = Math.max(...store.trays.map((t) => t.id)) + 1;
  const t = source || {
    id: nextId,
    name: "蓝膜盘 " + pad(nextId),
    lot: "",
    rows: 5,
    cols: 6,
    date: new Date().toLocaleDateString("sv-SE"),
    items: [],
    omit: [],
  };
  const omitted = new Set(t.omit);
  const occupied = new Set(t.items.map((s) => s.pos));
  show(
    source ? "蓝膜盘设置" : "新建蓝膜盘",
    `<form id="trayForm" class="fields" autocomplete="off">
      <label>蓝膜盘名称<input required maxlength="36" name="title" value="${safe(t.name)}"></label>
      <label>来料批号（选填）<input maxlength="40" name="lot" placeholder="如 INP-2401" value="${safe(t.lot)}"></label>
      <label>行数（1–16）<input required type="number" name="rows" min="1" max="16" value="${t.rows}"></label>
      <label>列数（1–16）<input required type="number" name="cols" min="1" max="16" value="${t.cols}"></label>
      <div class="wide split"><b id="capacity"></b><button type="button" id="enableAll" class="link">启用全部</button></div>
      <div class="wide" id="layoutPreview"></div>
      <small class="wide">点击空位切换启用或停用，深蓝位已建档，不能停用。行从上往下，列从左往右。</small>
      <p class="wide" id="layoutError" role="alert"></p>
    </form>`,
    btn("close", "取消") +
      `<button class="btn primary" form="trayForm">${source ? "保存设置" : "创建并打开"}</button>`,
  );
  const form = $("trayForm"),
    fields = form.elements;
  const error = (msg) => {
    $("layoutError").textContent = msg;
  };
  function preview() {
    const rows = +fields.rows.value,
      cols = +fields.cols.value;
    const grid = $("layoutPreview");
    const { scrollLeft, scrollTop } = grid;
    grid.replaceChildren();
    $("capacity").textContent = "排布预览";
    if (!validSize(rows) || !validSize(cols)) return error("请填写 1 到 16 之间的整数。");
    const all = gridPositions(rows, cols);
    const outside = [...occupied].find((p) => !all.includes(p));
    const count = all.filter((p) => !omitted.has(p)).length;
    $("capacity").textContent = `排布预览 · ${count} / ${all.length} 位可用`;
    grid.style.setProperty("--cols", cols);
    grid.innerHTML = all
      .map(
        (p) =>
          `<button type="button" data-pos="${p}" aria-pressed="${!omitted.has(p)}" ${occupied.has(p) ? "disabled" : ""}>${p}</button>`,
      )
      .join("");
    grid.scrollTo(scrollLeft, scrollTop);
    error(outside ? outside + " 已有样片，请保留该位置。" : !count ? "请至少保留一个位置。" : "");
    return !outside && count ? { rows, cols, omit: all.filter((p) => omitted.has(p)) } : null;
  }
  fields.rows.oninput = fields.cols.oninput = preview;
  $("enableAll").onclick = () => {
    omitted.clear();
    preview();
  };
  $("layoutPreview").onclick = (e) => {
    const p = e.target.dataset.pos;
    if (!p || occupied.has(p)) return;
    if (omitted.has(p)) omitted.delete(p);
    else omitted.add(p);
    preview();
    $("layoutPreview")
      .querySelector('[data-pos="' + p + '"]')
      .focus({ preventScroll: true });
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const geometry = preview();
    if (!geometry) return;
    const name = fields.title.value.trim();
    if (!name || store.trays.some((x) => x !== source && x.name.toLowerCase() === name.toLowerCase()))
      return error("盘名不能为空或与已有盘重复。");
    Object.assign(t, geometry, { name, lot: fields.lot.value.trim() });
    if (!source) store.trays.push(t);
    if (source && page === LIST) {
      persistTrays();
      go(LIST);
    } else openTray(t.id);
    notify(store.warning || (source ? "蓝膜盘设置已保存" : "已创建 " + t.name));
  };
  preview();
}
