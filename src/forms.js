"use strict";

// 表单只负责展示字段和暂存草稿，确认操作由 trace.js 写入本机。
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
    ? ["名义档 (W)", "最大输出 (W)", "实际入射 (W)", "驱动电流 (A)", "MPPV (V)", "效率 (%)"]
    : [
        "名义档 (W)",
        "开路电压 (V)",
        "最大功率点电压 (V)",
        "最大功率点电流 (A)",
        "最大电功率 (W)",
        "实际入射 (W)",
        "驱动电流 (A)",
        "转换效率 (%)",
      ];
  return section(
    after ? "完整封装后测试" : "各档光功率测试",
    `<div class="scroll"><table class="data"><thead><tr>${cols.map((c) => "<th>" + c + "</th>").join("")}</tr></thead><tbody id="testRows">${[2, 4, 6].map((p, i) => testRow(cols, i, p, after)).join("")}</tbody></table></div><div class="split" style="margin-top:16px">${btn("add", "添加功率档", "btn", "plus")}${btn("stub:曲线绘制", after ? "装配前后曲线对比" : "效率曲线", "btn", "chart")}</div>`,
  );
}
function testRow(cols, i, p, after) {
  return (
    "<tr>" +
    cols
      .map((c, j) =>
        j === cols.length - 1
          ? '<td class="muted efficiency">—</td>'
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
          input("取片批次", s.batch ? String(s.batch) : "待确定", "read") +
            input("片号", s.n ? pad(s.n) : "待选基板", "read") +
            input("蓝膜位置", s.pos, "read") +
            input("初筛光功率 (W)", s.trace?.checks.at(-1)?.light ?? "", "number") + input("开路电压 (V)", s.voltage, "number") +
            `<label>初筛状态<select name="状态">${options(
              ["待初筛", "正常", "异常"].map((v) => [v, v]),
              screening(s).replace("初筛正常", "正常").replace("初筛异常", "异常"),
            )}</select></label><label class="wide">初筛备注<textarea name="备注" placeholder="记录测试条件或异常情况">${safe(s.trace?.checks.at(-1)?.note || "")}</textarea></label>`,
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
        `<div class="checks">${["样片信息与裸片初筛", "基板封装工艺参数", "回流焊曲线与 X 射线检测图", "焊后测试数据", "散热结构与复测数据", "装配前后效率对比曲线"].map((v, i) => `<label><input type="checkbox" name="part${i}" value="${v}" checked>${v}</label>`).join("")}</div>`,
      );
  }
}
function formPage() {
  const s = sample(),
    blocked = !!s.trace?.loss || (s.step < 0 && page > 2);
  return `<form id="draft" class="content" autocomplete="off">
 <section class="card section split context"><div class="row"><strong>${s.id}</strong>${tag(s)}<span class="line"></span><span class="muted">蓝膜位置　${s.pos}</span></div>${btn("detail:" + s.id, "查看样片档案" + icon("next"), "link")}</section>
 ${tracePanel(s)}
 ${s.trace?.loss ? hint("已登记取片损耗，保留来源与历史记录。") : blocked ? hint("初筛异常，后续工序暂停。可返回初筛追加复查。") : stageBody(s)}
 <div class="split actions"><small>${blocked ? "" : "确认后的记录保存在本机。"+(window.hub?"临时草稿仅保存在本设备。":"临时草稿刷新后清空。")}</small><div class="tools">
 ${s.trace?.loss ? timelineBtn(tray,s) : blocked ? btn("page:2", "查看初筛记录", "btn primary") : page === 6 ? btn("preview", "预览目录", "btn") + btn("stub:报告生成", "生成报告", "btn primary", "file") : btn("save", "暂存草稿") + btn("page:" + (page + 1), "下一工序" + icon("arrow"), "btn primary")}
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
  if (window.hub) {
    const draft=drafts.get(draftKey());
    try {
      localStorage.setItem("pc-draft:"+draftKey(),JSON.stringify({...draft,data:[...draft.data]}));
    } catch { notify("草稿未能保存，请检查设备剩余空间。"); }
  }
}
function addRow(power = "") {
  const t = $("testRows"),
    cols = Array.from(t.closest("table").querySelectorAll("th"), (th) => th.textContent);
  t.insertAdjacentHTML("beforeend", testRow(cols, t.rows.length, power, page === 5));
}
function restore() {
  if (sample()?.trace?.loss) return;
  if (window.hub && !drafts.has(draftKey())) {
    try {
      const raw=JSON.parse(localStorage.getItem("pc-draft:"+draftKey()));
      if (raw) {
        const data=new FormData();
        for (const [k,v] of raw.data) data.append(k,v);
        drafts.set(draftKey(),{...raw,data});
      }
    } catch { notify("此设备上的草稿无法读取"); }
  }
  const draft = drafts.get(draftKey());
  if (!draft || !$("draft")) return;
  if ($("testRows")) {
    $("testRows").replaceChildren();
    draft.initialPowers.forEach((power) => addRow(power));
  }
  if (draft.conditionPreset) $("draft").elements.namedItem("复测条件").dataset.preset = draft.conditionPreset;
  for (const el of $("draft").elements) {
    if (el.disabled) continue;
    if (el.type === "checkbox") el.checked = draft.data.has(el.name);
    else if (draft.data.has(el.name)) el.value = draft.data.get(el.name);
  }
}
// 初筛只需要格位。片号在取片时从基板流水生成。
function newSample(pos) {
  const free = freeSlots();
  if (!free.length) return show("样片建档", hint("该盘已无空位，请调整盘面设置或新建蓝膜盘。"));
  show("登记格位 · " + safe(tray.name),
    `<form id="create" class="fields">
      <label class="wide">蓝膜位置<select name="pos">${options(free.map((v) => [v,v]), pos || free[0])}</select></label>
      <small class="wide">初筛按格位记录，不发片号。准备封装时选定基板，片号自动沿用基板流水。</small>
    </form>`,
    btn("close","取消") + '<button form="create" class="btn" value="screen">登记并初筛</button>' +
    '<button form="create" class="btn primary" value="board">去选基板</button>');
}
async function create(form, target) {
  const pos = form.elements.pos.value;
  if (!freeSlots().includes(pos)) return;
  const item={dieId:uuid(),batch:null,n:null,id:pos,pos,sub:"—",step:0,voltage:""};
  if (window.hub) {
    try { await window.hub.saveTray(tray,{...tray,items:[...samples,item]},pos); }
    catch(e) { alert(e.message); return; }
  } else samples.push(item);
  filter = 0;
  current = pos;
  persistTrays();
  go(target === "board" ? 3 : 2, pos, false);
}
function help() {
  if (window.hub) return show("共享工作区",hint("先建盘，再登记格位。初筛、基板与测试记录会先存本机并自动回传。现场记录支持逐档续测、更正和备份。"));
  show(
    "使用说明",
    `<h3>光电池封装与测试管理系统　V0.3.1</h3>
 <p>在左侧「参数模板库」维护基板、激光器和散热结构。在工序页选择模板带入参数，也可将已填的固定参数存为模板。模板保存在本机，修改样片不会改写模板。</p>
 <p>点击蓝膜上的片号选片，或在示例盘搜索 ${defaultExampleId}。点击图例筛选批次，再点一次恢复全部。点击虚线空位可演示建档。</p>
 <p>从样片详情查看档案，点击各道工序试填表单。切换页面会暂存草稿，刷新或关闭只清空表单草稿。</p>
 <p>每盘独立给基板发号，初筛仅登记格位。第一批用 001 号基板时片号为 1-01，用 004 时为 1-04。换批只变前缀，跨材质继续使用本盘流水。</p>
 <p>盘和建档信息仅存于当前浏览器与文件路径，清除浏览器数据会丢失。示例盘参考六批取片图，由下至上、同排从左至右连续编号。读数与工序状态仅供演示。</p>
 ${hint("盘设置中填来料年月和当月盘序。取片前可批量预留基板号，焊好并核对实物后确认绑定。焊后测试可跳过。实物追溯页可查看历史与导出交接文件。未连接远端数据库或设备，附件、绘图及报告生成未接入。")}`,
    btn("close", "知道了", "btn primary"),
  );
}
