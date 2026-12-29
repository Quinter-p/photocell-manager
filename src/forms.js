"use strict";

// 表单只负责展示字段和暂存草稿，后续再接入工艺规则、计算、文件和持久化。
function input(label, value = "", type = "text") {
  const k = safe(label);
  return `<label>${k}<input name="${k}" value="${safe(value)}" placeholder="请输入" ${type === "read" ? "readonly" : type === "number" ? 'type="number" step="any"' : ""}></label>`;
}
function section(title, body) {
  return `<section class="card section"><h2>${title}</h2>${body}</section>`;
}
const fields = (content) => `<div class="fields">${content}</div>`;
const upload = (label) => btn("stub:文件上传", label, "attach", "upload");
function testTable(after) {
  const cols = after
    ? ["入射光功率 (W)", "输出电功率 (W)", "装配前效率 (%)", "装配后效率 (%)", "效率变化"]
    : [
        "入射光功率 (W)",
        "开路电压 (V)",
        "最大功率点电压 (V)",
        "最大功率点电流 (A)",
        "最大电功率 (W)",
        "转换效率 (%)",
      ];
  return section(
    after ? "装配后复测" : "各档光功率测试",
    `<div class="scroll"><table class="data"><thead><tr>${cols.map((c) => "<th>" + c + "</th>").join("")}</tr></thead><tbody id="testRows">${[2, 4, 6].map((p, i) => testRow(cols, i, p, after)).join("")}</tbody></table></div><div class="split" style="margin-top:16px">${btn("add", "添加功率档", "btn", "plus")}${btn("stub:曲线绘制", after ? "装配前后曲线对比" : "效率曲线", "btn", "chart")}</div>`,
  );
}
function testRow(cols, i, p, after) {
  return (
    "<tr>" +
    cols
      .map((c, j) =>
        j >= (after ? 2 : 5)
          ? '<td class="muted">—</td>'
          : `<td><input type="number" step="any" name="p${i}_${j}" aria-label="第${i + 1}档${c}" value="${j ? "" : p}" placeholder="—"></td>`,
      )
      .join("") +
    "</tr>"
  );
}
function stageBody(s) {
  switch (page) {
    case 2:
      return section(
        "裸片信息",
        fields(
          input("取片批次", pad(s.batch), "read") +
            input("片号", pad(s.n), "read") +
            input("蓝膜位置", s.pos, "read") +
            input("开路电压 (V)", s.voltage, "number") +
            `<label>初筛状态<select name="状态">${options(
              ["待初筛", "正常", "异常"].map((v) => [v, v]),
              s.step === 0 ? "待初筛" : s.step < 0 ? "异常" : "正常",
            )}</select></label><label class="wide">初筛备注<textarea name="备注" placeholder="记录测试条件或异常情况"></textarea></label>`,
        ),
      );
    case 3:
      return (
        equipmentSection(
          "board",
          "基板与焊接参数",
          { 基板材质: s.sub === "—" ? "" : s.sub },
          input("焊层空洞率 (%)", "", "number"),
        ) + section("工艺附件", fields(upload("回流焊温度–时间曲线") + upload("X 射线检测图")))
      );
    case 4:
      return (
        equipmentSection("laser", "测试条件", { "波长 (nm)": "1550" }, input("环境温度 (°C)", "", "number")) +
        testTable(false)
      );
    case 5:
      return (
        equipmentSection("cooler", "散热装配", {}, input("复测条件")) +
        equipmentSection("laser", "复测激光器", { "波长 (nm)": "1550" }) +
        testTable(true)
      );
    case 6:
      return section(
        "选择报告内容",
        `<div class="checks">${["样片信息与裸片初筛", "基板封装工艺参数", "回流焊曲线与 X 射线检测图", "裸片效率测试数据", "散热结构与复测数据", "装配前后效率对比曲线"].map((v, i) => `<label><input type="checkbox" name="part${i}" value="${v}" checked>${v}</label>`).join("")}</div>`,
      );
  }
}
function formPage() {
  const s = sample(),
    blocked = s.step < 0 && page > 2;
  return `<form id="draft" class="content" autocomplete="off">
 <section class="card section split context"><div class="row"><strong>${s.id}</strong>${tag(s)}<span class="line"></span><span class="muted">蓝膜位置　${s.pos}</span></div>${btn("detail:" + s.id, "查看样片档案" + icon("next"), "link")}</section>
 ${blocked ? hint("该示例样片初筛异常，后续工序已终止。可查看初筛记录或切换样片。") : stageBody(s)}
 <div class="split actions"><small>${blocked ? "" : "仅供演示，草稿刷新后清空。计算和文件处理尚未接入。"}</small><div class="tools">
 ${blocked ? btn("page:2", "查看初筛记录", "btn primary") : page === 6 ? btn("preview", "预览目录", "btn") + btn("stub:报告生成", "生成报告", "btn primary", "file") : btn("save", "暂存草稿") + btn("page:" + (page + 1), "下一工序" + icon("arrow"), "btn primary")}
 </div></div></form>`;
}
function saveDraft() {
  const form = $("draft");
  if (!form) return;
  const initialPowers = Array.from(
    form.querySelectorAll("#testRows tr"),
    (row) => row.querySelector("input").defaultValue,
  );
  drafts.set(draftKey(), {
    data: new FormData(form),
    initialPowers,
    conditionPreset: form.elements.namedItem("复测条件")?.dataset.preset,
  });
}
function addRow(power = "") {
  const t = $("testRows"),
    cols = Array.from(t.closest("table").querySelectorAll("th"), (th) => th.textContent);
  t.insertAdjacentHTML("beforeend", testRow(cols, t.rows.length, power, page === 5));
}
function restore() {
  const draft = drafts.get(draftKey());
  if (!draft || !$("draft")) return;
  if ($("testRows")) {
    $("testRows").replaceChildren();
    draft.initialPowers.forEach((power) => addRow(power));
  }
  if (draft.conditionPreset) $("draft").elements.namedItem("复测条件").dataset.preset = draft.conditionPreset;
  for (const el of $("draft").elements) {
    if (el.type === "checkbox") el.checked = draft.data.has(el.name);
    else if (draft.data.has(el.name)) el.value = draft.data.get(el.name);
  }
}
// samples 只包含当前盘。旧版可能在不同取片批次重复使用片号，按累计片数和最大号中较大的值续编。
function nextSampleNumber() {
  return Math.max(samples.length, ...samples.map((s) => s.n)) + 1;
}
function newSample(pos) {
  const free = freeSlots();
  if (!free.length) {
    show("样片建档", hint("该盘已无空位，请调整蓝膜盘设置或新建蓝膜盘。"));
    return;
  }
  const b = filter || samples.at(-1)?.batch || 1;
  show(
    "样片建档 · " + safe(tray.name),
    `<form id="create"><div class="fields">
 <label>取片批次<input name="batch" type="number" min="1" max="99" value="${b}" required></label>
 <label>片号<input name="number" type="number" min="1" max="${Number.MAX_SAFE_INTEGER}" value="${nextSampleNumber()}" required></label>
 <label class="wide">蓝膜位置<select name="pos">${options(
   free.map((v) => [v, v]),
   pos || free[0],
 )}</select></label>
 <div class="wide">${hint('样片编号 <strong id="samplePreview" aria-live="polite"></strong>')}</div>
 <small class="wide">每盘独立编号。更换取片批次只改变前缀，片号在本盘内连续递增，可手动调整。</small>
 <small class="wide" id="createMsg" role="alert" hidden></small></div></form>`,
    btn("close", "取消") + '<button class="btn primary" form="create">建档并进入初筛</button>',
  );
  const fields = $("create").elements;
  function updatePreview() {
    $("createMsg").hidden = true;
    $("samplePreview").textContent = fields.batch.validity.valid && fields.number.validity.valid
      ? pad(fields.batch.valueAsNumber) + "-" + pad(fields.number.valueAsNumber)
      : "—";
  }
  fields.batch.oninput = fields.number.oninput = updatePreview;
  updatePreview();
}
function create(form) {
  const data = new FormData(form),
    batch = +data.get("batch"),
    n = +data.get("number"),
    id = pad(batch) + "-" + pad(n);
  const existing = samples.find((s) => s.n === n);
  if (existing) {
    $("createMsg").textContent = `片号 ${pad(n)} 已用于本盘的 ${existing.id}，建议使用 ${pad(nextSampleNumber())}。`;
    $("createMsg").hidden = false;
    $("createMsg").style.color = "#bf392d";
    return;
  }
  samples.push({ batch, n, id, pos: data.get("pos"), sub: "—", step: 0, voltage: "" });
  filter = 0;
  current = id;
  persistTrays();
  go(2, id);
}
function help() {
  show(
    "使用说明",
    `<h3>光电池封装与测试管理系统　V0.3</h3>
 <p>在左侧「参数模板库」维护基板、激光器和散热结构。在工序页选择模板带入参数，也可将已填的固定参数存为模板。模板保存在本机，修改样片不会改写模板。</p>
 <p>点击蓝膜上的片号选片，或在搜索框输入 03-02。点击图例筛选批次，再点一次恢复全部。点击虚线空位可演示建档。</p>
 <p>从样片详情查看档案，点击各道工序试填表单。切换页面会暂存草稿，刷新或关闭只清空表单草稿。</p>
 <p>每个蓝膜盘独立编号，与来料批号无关。同一盘更换取片批次只改前缀，例如 01-03 之后可接 02-04。已有编号不变。</p>
 <p>盘和建档信息仅存于当前浏览器与文件路径，清除浏览器数据会丢失。示例盘排布参考项目的六批取片图。行列坐标、批内编号、读数、工序状态和档案均为演示示例，白色位置暂作空位使用。</p>
 ${hint("本版只演示界面流程，尚未连接数据库与测试设备。工序判定、效率计算、文件上传、绘图和报告导出均未接入。")}`,
    btn("close", "知道了", "btn primary"),
  );
}
