"use strict";

function archiveRows() {
  const list = samples.filter((s) => (!filter || s.batch === filter) && matches(s, query));
  return (
    list
      .map(
        (s) =>
          `<tr><td><i class="swatch" style="--tone:${tone(s.batch)}"></i>${btn("detail:" + s.id, s.id, "link")}</td><td>${s.pos}</td><td>${reading(s)}</td><td>${tag(s)}</td><td>${safe(s.sub)}</td><td>${stage(s)}</td><td>${btn("locate:" + s.id, "蓝膜定位", "link")}</td></tr>`,
      )
      .join("") || '<tr><td colspan="7">未找到匹配的样片，请检查批次和片号。</td></tr>'
  );
}
function archive() {
  return `<section class="card"><div class="split bar"><h2>样片列表</h2>${batchSelect()}</div><div class="scroll"><table><thead><tr>${["样片编号", "蓝膜位置", "开路电压", "初筛状态", "基板材质", "当前工序", "操作"].map((t) => "<th>" + t + "</th>").join("")}</tr></thead><tbody id="rows">${archiveRows()}</tbody></table></div></section>`;
}
function detail(id) {
  const s = samples.find((x) => x.id === id);
  const records = [
    screening(s) + "　" + reading(s),
    "基板材质　" + safe(s.sub),
    "装配前效率测试记录",
    "装配后效率复测记录",
    "单片报告配置",
  ];
  show(
    "样片档案 · " + safe(tray.name),
    sampleBanner(s) +
      `<p>蓝膜位置　<b>${s.pos}</b>　　当前工序　<b>${stage(s)}</b></p><h3>工序与测试记录</h3><div class="history">${stages.map((v, i) => btn("record:" + id + ":" + i, `<div>${v}<small>${s.step < 0 && i ? "已终止" : s.step > i || !i ? records[i] : "暂无记录"}</small></div>${icon("next")}`, "")).join("")}</div><small>示例档案，暂存的表单草稿不改变工序进度。</small>`,
    btn("locate:" + id, "在蓝膜上定位", "btn primary"),
  );
}
