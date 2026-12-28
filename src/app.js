"use strict";

// 导航与界面事件
const modal = $("modal");
modal.addEventListener("close", () => {
  if (!modal.open) modal.replaceChildren();
});
function show(title, body, footer = btn("close", "关闭")) {
  modal.innerHTML = `<div class="bar split"><h2 id="dialogTitle">${title}</h2>${ib("close", "关闭", "x")}</div><div class="body">${body}</div><footer>${footer}</footer>`;
  modal.setAttribute("aria-labelledby", "dialogTitle");
  if (!modal.open) modal.showModal();
}
let timer;
function notify(msg) {
  clearTimeout(timer);
  $("notice").textContent = msg;
  $("notice").hidden = false;
  timer = setTimeout(() => ($("notice").hidden = true), 3000);
}
function render() {
  const group = page < 2 ? "样片管理" : page === 6 ? "报告管理" : "封装与测试";
  $("nav").innerHTML = pages
    .map(
      (p, i) =>
        ([0, 2, 6].includes(i)
          ? `<div class="navLabel">${i === 0 ? "样片管理" : i === 2 ? "封装与测试" : "报告管理"}</div>`
          : "") +
        `<button title="${p}" aria-label="${p}" data-act="page:${i}" ${page === i ? 'class="active" aria-current="page"' : ""}>${icon(icons[i])}<span>${p}</span></button>`,
    )
    .join("");
  $("foot").innerHTML =
    `<button title="使用说明" aria-label="使用说明" data-act="help">${icon("help")}<span>使用说明</span><small>V0.1</small></button>`;
  $("toolbar").innerHTML =
    `<div class="row"><button class="iconBtn" id="menu" aria-label="切换侧栏" data-act="menu">${icon("menu")}</button><span class="muted crumb">${group}</span><span class="crumb">${icon("next")}</span><b>${pages[page]}</b></div><div class="tools"><button class="tag demo" data-act="help" title="示例数据，点击查看说明">演示模式</button><span class="line"></span>${ib("full", "切换全屏", document.fullscreenElement ? "shrink" : "expand")}</div>`;
  const actions =
    page < 2
      ? search() + btn("new", "样片建档", "btn primary", "plus")
      : picker() + btn("locate:" + current, "返回蓝膜", "btn", "back");
  $("main").innerHTML =
    `<div class="title"><div class="row"><h1>${pages[page]}</h1><span class="line"></span><span class="muted">1550 nm InP 光电池</span></div><div class="tools">${actions}</div></div>` +
    (page === 0 ? `<div class="board">${mapPanel()}${info()}</div>` : page === 1 ? archive() : formPage());
  document.body.classList.toggle("zoom", zoom);
  restore();
}
function go(to, id = current) {
  saveDraft();
  $("notice").hidden = true;
  modal.close();
  zoom = false;
  page = to;
  current = id;
  query = "";
  if (filter && sample().batch !== filter) filter = 0;
  document.body.classList.remove("open");
  render();
  window.scrollTo(0, 0);
}
function batch(b) {
  filter = b;
  if (b && sample().batch !== b) current = samples.find((s) => s.batch === b).id;
  render();
}
function matches(s, q) {
  q = q.trim().toUpperCase();
  return s.id.includes(q) || s.pos.includes(q) || s.id.replace("-", "").includes(q);
}
function searchResults() {
  const results = $("results");
  if (!results) return;
  if (page === 1) {
    $("rows").innerHTML = archiveRows();
    return;
  }
  results.hidden = !query.trim();
  results.innerHTML =
    samples
      .filter((s) => matches(s, query))
      .map((s) => btn("locate:" + s.id, `<b>${s.id}</b><small>${s.pos}　${stage(s)}</small>`, ""))
      .join("") || '<p class="muted">未找到匹配的样片</p>';
}
document.addEventListener("submit", (e) => {
  e.preventDefault();
  if (e.target.id === "create") create(e.target);
  else if (e.target.id === "draft") {
    saveDraft();
    notify("草稿已暂存，刷新页面后清空");
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "batch") batch(+e.target.value);
  if (e.target.id === "pick") go(page, e.target.value);
});
document.addEventListener("input", (e) => {
  if (e.target.id === "search") {
    query = e.target.value;
    searchResults();
  }
});
document.addEventListener("keydown", (e) => {
  if (modal.open) return;
  if (e.key === "Escape") {
    if (zoom) {
      zoom = false;
      render();
    } else if ($("results") && !$("results").hidden) $("results").hidden = true;
    else document.body.classList.remove("open");
  }
  if (e.key === "Enter" && e.target.id === "search" && page === 0 && !e.isComposing) {
    const found = samples.find((s) => matches(s, query));
    if (found && query.trim()) go(0, found.id);
  }
});
document.addEventListener("fullscreenchange", () => {
  document.querySelector('[data-act="full"]').innerHTML = icon(
    document.fullscreenElement ? "shrink" : "expand",
  );
});
document.addEventListener("click", (e) => {
  if ($("results") && !e.target.closest(".search")) $("results").hidden = true;
  const control = e.target.closest("[data-act]");
  if (!control) return;
  const [act, v, i] = control.dataset.act.split(":");
  switch (act) {
    case "page":
      go(+v);
      break;
    case "choose":
      current = v;
      query = "";
      if (filter && filter !== sample().batch) filter = 0;
      zoom = false;
      render();
      break;
    case "locate":
      filter = 0;
      go(0, v);
      break;
    case "record":
      go(2 + Number(i), v);
      break;
    case "batch":
      batch(filter === +v ? 0 : +v);
      break;
    case "clear":
      query = "";
      render();
      $("search").focus();
      break;
    case "zoom":
      zoom = !zoom;
      render();
      break;
    case "new":
      newSample(v);
      break;
    case "detail":
      detail(v);
      break;
    case "close":
      modal.close();
      break;
    case "help":
      help();
      break;
    case "save":
      saveDraft();
      notify("草稿已暂存，刷新页面后清空");
      break;
    case "add":
      addRow();
      break;
    case "stub":
      show(v, hint(v + "功能将在后续版本接入。本次演示仅展示操作入口。"));
      break;
    case "preview": {
      const parts = [...$("draft").querySelectorAll(":checked")];
      if (!parts.length) {
        notify("请至少勾选一项报告内容");
        break;
      }
      show(
        "报告目录预览",
        `<h3>光电池单片报告　${current}</h3>` +
          parts.map((p, k) => `<p>${k + 1}.　${p.value}</p>`).join("") +
          "<small>仅展示勾选的章节，尚未生成报告文件。</small>",
      );
      break;
    }
    case "menu":
      document.body.classList.toggle(innerWidth <= 1130 ? "open" : "collapsed");
      break;
    case "closeNav":
      document.body.classList.remove("open");
      break;
    case "full":
      (document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen()
      ).catch(() => notify("请通过浏览器菜单切换全屏"));
      break;
  }
});
render();
