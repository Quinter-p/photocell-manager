"use strict";

// 工序与编辑器共用字段白名单。环境、检测结果和每档实测值不进入模板。
const equipment = {
  board: {
    label: "基板",
    icon: "layers",
    stage: "基板焊接",
    fields: [
      "基板型号",
      "基板材质",
      "基板尺寸 (mm)",
      "板厚 (mm)",
      "铜厚 (μm)",
      "焊料成分",
      "键合线材质",
      "键合线根数",
    ],
    note: "可预填常用的焊接和键合参数，焊层空洞率按片记录。",
  },
  laser: {
    label: "激光器",
    icon: "laser",
    stage: "焊后及完整封装后测试",
    fields: ["激光器编号", "波长 (nm)"],
    note: "功率档位选填，用逗号分隔。环境温度和各档读数按次记录。",
  },
  cooler: {
    label: "散热结构",
    icon: "fan",
    stage: "后续封装与测试",
    fields: ["散热结构型号", "接头型号"],
    note: "默认复测条件选填，选用模板时保留手填的复测条件。",
  },
};
const numericFields = new Set(["板厚 (mm)", "铜厚 (μm)", "键合线根数", "波长 (nm)"]);
const libraryKey = "photocell.equipment.v1";
let libraryTab = "board";
const library = readLibrary();

function readLibrary() {
  try {
    const raw = localStorage.getItem(libraryKey);
    const items = raw === null ? [] : JSON.parse(raw);
    if (!Array.isArray(items)) throw Error("模板列表异常");
    const ids = new Set();
    for (const t of items) {
      if (
        !Object.hasOwn(equipment, t.kind) ||
        typeof t.id !== "string" ||
        !/^[a-z0-9-]+$/.test(t.id) ||
        ids.has(t.id) ||
        !Number.isSafeInteger(t.rev) ||
        typeof t.name !== "string" ||
        !t.name.trim() ||
        !Array.isArray(t.powers) ||
        !t.powers.every((p) => Number.isFinite(p) && p > 0) ||
        typeof t.condition !== "string" ||
        !equipment[t.kind].fields.every((k) => typeof t.values[k] === "string")
      )
        throw Error("模板格式异常");
      ids.add(t.id);
    }
    return { items, raw };
  } catch {
    return { items: [], warning: "无法读取本机模板，请检查浏览器存储。原有数据不会被覆盖。" };
  }
}
function writeLibrary(items) {
  if (library.warning) return library.warning;
  try {
    if (localStorage.getItem(libraryKey) !== library.raw)
      return "另一窗口已更新模板。请保留当前输入，刷新页面后重试。";
    const raw = JSON.stringify(items);
    localStorage.setItem(libraryKey, raw);
    Object.assign(library, { raw, items });
    return "";
  } catch {
    return "模板未保存，请检查浏览器的本地存储权限和剩余空间。";
  }
}
const templatesOf = (kind) => library.items.filter((t) => t.kind === kind);
const templateValue = (t) => t.id + ":" + t.rev;
function templateActions() {
  return (
    `<div class="search">${icon("search")}<input type="search" id="templateQuery" aria-label="搜索模板" placeholder="搜索名称、型号或参数" value="${safe(query)}"></div>` +
    btn("newTemplate", "新建" + equipment[libraryTab].label + "模板", "btn primary", "plus")
  );
}
function templateLibrary() {
  const tabs = Object.entries(equipment)
    .map(
      ([k, c]) =>
        `<button type="button" data-act="templateTab:${k}" aria-pressed="${k === libraryTab}">${icon(c.icon)}${c.label}<span>${templatesOf(k).length}</span></button>`,
    )
    .join("");
  return `<section class="card tplLibrary"><div class="tplTabs">${tabs}</div>
    <div id="templateResults">${templateCards()}</div></section>
    <p class="localNote">${icon("info")}${library.warning || "模板供所有蓝膜盘使用，保存在本机当前浏览器中。编辑或删除模板不会改动已填的样片数据。"}</p>`;
}
function templateCards() {
  const c = equipment[libraryTab],
    items = templatesOf(libraryTab);
  if (!items.length)
    return `<div class="tplEmpty"><i class="diskIcon">${icon(c.icon)}</i>
    <h2>还没有${c.label}模板</h2><p>保存常用参数后，可在${c.stage}时直接选用。</p>
    ${btn("newTemplate", "新建" + c.label + "模板", "btn primary", "plus")}</div>`;
  const html = items
    .map((t) => {
      const pairs = c.fields.map((k) => [k, t.values[k]]).filter(([, v]) => v);
      if (t.powers.length) pairs.push(["功率档位 (W)", t.powers.join("、")]);
      if (t.condition) pairs.push(["默认复测条件", t.condition]);
      if (![t.name, ...pairs.flat()].some((v) => v.toLowerCase().includes(query.trim().toLowerCase())))
        return "";
      return `<article class="tplCard"><div class="row"><i class="diskIcon">${icon(c.icon)}</i><h3>${safe(t.name)}</h3></div>
      <dl>${pairs.map(([k, v]) => `<div><dt>${safe(k)}</dt><dd>${safe(v)}</dd></div>`).join("")}</dl>
      <div class="tplTools">${btn("editTemplate:" + t.id, "编辑", "link", "edit")}${btn("copyTemplate:" + t.id, "复制", "link", "copy")}
      ${btn("removeTemplate:" + t.id, "删除", "link dangerLink", "trash")}</div></article>`;
    })
    .join("");
  return html
    ? `<div class="tplCards">${html}</div>`
    : '<p class="tplEmpty">未找到匹配的模板，请更换关键词。</p>';
}

function equipmentFields(kind, values = {}) {
  return equipment[kind].fields
    .map((k) => input(k, values[k] ?? "", numericFields.has(k) ? "number" : "text"))
    .join("");
}
function templateOptions(kind) {
  return options(
    [
      ["", "选择" + equipment[kind].label + "模板"],
      ...templatesOf(kind).map((t) => [templateValue(t), safe(t.name)]),
      ["new", "＋ 新建模板"],
    ],
    "",
  );
}
function equipmentSection(kind, title, defaults, extra = "") {
  const label = equipment[kind].label;
  return `<section class="card section tplStage" data-kind="${kind}">
    <div class="split tplTitle"><h2>${title}</h2><div class="tools">
      <select name="tpl-${kind}" id="tpl-${kind}" aria-label="选择${label}模板">${templateOptions(kind)}</select>
      ${btn("captureTemplate:" + kind, "存为模板", "link", "plus")}</div></div>
    ${fields(equipmentFields(kind, defaults) + extra)}</section>`;
}
function editTemplate(kind, original, copy = false, fromStage = false) {
  const c = equipment[kind],
    edit = original && !copy;
  const values = fromStage
    ? Object.fromEntries(c.fields.map((k) => [k, $("draft").elements.namedItem(k).value]))
    : original?.values || (kind === "laser" ? { "波长 (nm)": "1550" } : {});
  const name = copy ? original.name + " 副本" : original?.name || values[c.fields[0]] || "";
  const additional =
    kind === "laser"
      ? `<label class="wide">预设功率档位 (W)<input name="powers" placeholder="例如 2, 4, 6, 8" value="${original?.powers.join(", ") || ""}"></label>`
      : kind === "cooler"
        ? `<label class="wide">默认复测条件<input name="condition" maxlength="160" placeholder="选填" value="${safe(original?.condition || "")}"></label>`
        : "";
  show(
    (edit ? "编辑" : copy ? "复制" : "新建") + c.label + "模板",
    `<form id="templateForm" class="fields" autocomplete="off">
      <label class="wide">模板名称<input name="templateName" maxlength="60" placeholder="留空时使用${c.fields[0]}" value="${safe(name)}"></label>
      ${equipmentFields(kind, values)}${additional}
      <small class="wide">${c.fields[0]}必填。${c.note}</small>
      <p class="wide tplError" id="tplError" role="alert"></p></form>`,
    btn("close", "取消") +
      `<button form="templateForm" class="btn primary">${page === LIBRARY ? "保存模板" : "保存并选用"}</button>`,
  );
  const form = $("templateForm");
  form.elements.namedItem(c.fields[0]).required = true;
  form.onsubmit = (e) => {
    e.preventDefault();
    const fail = (msg) => {
      $("tplError").textContent = msg;
    };
    const data = new FormData(form);
    const values = Object.fromEntries(c.fields.map((k) => [k, data.get(k).trim()]));
    if (!values[c.fields[0]]) return fail("请填写" + c.fields[0]);
    const name = data.get("templateName").trim() || values[c.fields[0]];
    if (
      templatesOf(kind).some((t) => t.name.toLowerCase() === name.toLowerCase() && !(edit && t === original))
    )
      return fail("同类模板已使用此名称，请换一个名称。");
    for (const k of c.fields) {
      if (!numericFields.has(k) || !values[k]) continue;
      const n = Number(values[k]);
      if (
        !Number.isFinite(n) ||
        n < 0 ||
        (!n && ["板厚 (mm)", "波长 (nm)"].includes(k)) ||
        (k === "键合线根数" && !Number.isInteger(n))
      )
        return fail("请检查" + k + "的数值。");
    }
    const powerText = data.get("powers")?.trim();
    const powers = powerText ? powerText.split(/[,，、;；\s]+/).map(Number) : [];
    if (powers.some((p) => !Number.isFinite(p) || p <= 0) || new Set(powers).size !== powers.length)
      return fail("请输入不重复的正数功率档位，用逗号分隔。");
    const t = {
      kind,
      name,
      values,
      powers,
      condition: data.get("condition")?.trim() || "",
      id: edit
        ? original.id
        : Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join("-"),
      rev: edit ? original.rev + 1 : 1,
    };
    const error = writeLibrary(
      edit ? library.items.map((x) => (x === original ? t : x)) : [t, ...library.items],
    );
    if (error) return fail(error);
    modal.close();
    if (page === LIBRARY) {
      query = "";
      render();
      notify("模板已保存");
    } else {
      const picker = $("tpl-" + kind);
      picker.innerHTML = templateOptions(kind);
      picker.value = templateValue(t);
      picker.dispatchEvent(new Event("change"));
    }
  };
}
function removeTemplate(t) {
  show(
    "删除模板",
    `<p>确定删除「${safe(t.name)}」？已填的样片参数会保留。</p><p class="tplError" id="tplError" role="alert"></p>`,
    btn("close", "取消") + btn("confirmRemove", "确认删除", "btn removeBtn"),
  );
  modal.querySelector('[data-act="confirmRemove"]').onclick = () => {
    const error = writeLibrary(library.items.filter((x) => x !== t));
    if (error) {
      $("tplError").textContent = error;
      return;
    }
    modal.close();
    render();
    notify("模板已删除");
  };
}

function applyTemplate(t) {
  const form = $("draft");
  for (const k of equipment[t.kind].fields) form.elements.namedItem(k).value = t.values[k];
  if (t.kind === "board") suggestMaterial();
  if (t.kind === "cooler") {
    const condition = form.elements.namedItem("复测条件");
    if (!condition.value.trim() || condition.dataset.preset === condition.value) {
      condition.value = t.condition;
      condition.dataset.preset = t.condition;
    }
  }
  if (t.kind === "laser" && t.powers.length) {
    const rows = $("testRows");
    // 只替换未动过的预设档位。修改过的入射光功率和其他实测列都留在原行。
    if (
      [...rows.querySelectorAll("input")].some((el) => el.value !== el.defaultValue || el.validity.badInput)
    ) {
      notify("已带入激光器信息。功率表已有输入，保留原档位和读数。");
      return;
    }
    rows.replaceChildren();
    t.powers.forEach((p) => addRow(p));
  }
  notify("已选用" + t.name + "，可单独调整本片参数");
}
function bindTemplateControls() {
  if (page === LIBRARY) {
    $("templateQuery").oninput = (e) => {
      query = e.target.value;
      $("templateResults").innerHTML = templateCards();
    };
  }
  for (const stage of document.querySelectorAll(".tplStage")) {
    const kind = stage.dataset.kind,
      select = $("tpl-" + kind);
    if (!select.value) select.value = "";
    let previous = select.value;
    select.onchange = () => {
      if (select.value === "new") {
        select.value = previous;
        editTemplate(kind);
        return;
      }
      if (kind === "laser" && sample()?.trace?.cell && readPoints().some(({nominal,...p}) =>
          Object.values(p).some((v) => v !== null))) {
        select.value = previous;
        notify("已有读数，请先保存本次测试，或核对并清空读数后再切换设备。");
        return;
      }
      previous = select.value;
      const t = templatesOf(kind).find((x) => templateValue(x) === select.value);
      if (t) applyTemplate(t);
    };
    for (const k of equipment[kind].fields)
      $("draft").elements.namedItem(k).oninput = () => {
        select.value = "";
        previous = "";
      };
  }
}
function templateCommand(action, value) {
  const t = library.items.find((x) => x.id === value);
  switch (action) {
    case "templateTab":
      libraryTab = value;
      query = "";
      render();
      break;
    case "newTemplate":
      editTemplate(libraryTab);
      break;
    case "captureTemplate":
      editTemplate(value, null, false, true);
      break;
    case "editTemplate":
      editTemplate(t.kind, t);
      break;
    case "copyTemplate":
      editTemplate(t.kind, t, true);
      break;
    case "removeTemplate":
      removeTemplate(t);
      break;
  }
}
