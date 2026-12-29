"use strict";

// 蓝膜及样片示意图为内嵌矢量图，无外部资源。
function film() {
  return `<svg class="film" aria-hidden="true" viewBox="0 0 500 500">
 <defs>
 <linearGradient id="rim" x2=".8" y2="1"><stop stop-color="#accdf5"/><stop offset=".34" stop-color="#f2fbff"/><stop offset=".66" stop-color="#a3c2eb"/><stop offset="1" stop-color="#daeafe"/></linearGradient>
 <linearGradient id="blue" x2=".7" y2="1"><stop stop-color="#c1dbff"/><stop offset=".47" stop-color="#e2efff"/><stop offset="1" stop-color="#bad8ff"/></linearGradient>
 <pattern id="lattice" width="18" height="18" patternUnits="userSpaceOnUse"><path d="M0 18V0H18" stroke="#6d9dda" fill="none" opacity=".18"/></pattern></defs>
 <circle cx="250" cy="250" r="248" fill="url(#rim)" stroke="#8db2de" stroke-width="1.5"/>
 <circle cx="250" cy="250" r="241" stroke="white" stroke-width="2" fill="#ecf5ff"/>
 <circle cx="250" cy="250" r="230" fill="url(#blue)" stroke="#90b6e9" stroke-width="2"/>
 <circle cx="250" cy="250" r="226" fill="url(#lattice)" stroke="#fff" stroke-width="1.3"/>
 ${Array.from({ length: 120 }, (_, i) => `<path transform="rotate(${i * 3} 250 250)" stroke="#709acb" stroke-width="${i % 5 ? 0.8 : 1.4}" d="M250 11v${i % 5 ? 3 : 7}"/>`).join("")}
 <g fill="#4d78ae"><path d="M249 3h2v19h-2zM249 478h2v19h-2zM3 249h19v2H3zM478 249h19v2h-19z"/>
 <path d="M53 201v100" stroke="#4d78ae" stroke-width="1.7"/><path d="m53 193 5 11H48z"/>
 <text x="38" y="249" font-size="13" letter-spacing="3" style="writing-mode:vertical-rl" text-anchor="middle">取片方向</text></g>
 </svg>`;
}
function mapContent() {
  const { rows, cols } = tray;
  // 在圆形膜内等比缩放整个矩阵，轴标留在格位外侧。
  const scale = Math.min(1, 86 / Math.hypot(Math.min(66, cols * 16), Math.min(71, rows * 13)));
  const dx = Math.min(66 / cols, 16) * scale,
    dy = Math.min(71 / rows, 13) * scale;
  const left = 51.5 - (cols * dx) / 2,
    top = 51.5 - (rows * dy) / 2;
  const size = Math.min(3.3, dx * 0.232, dy * 0.49);
  const slots = [];
  for (let c = 0; c < cols; c++)
    slots.push(
      `<span class="axis" style="top:${top - 4.5}%;height:4%;width:${dx}%;left:${left + c * dx}%">${c + 1}</span>`,
    );
  for (let r = 0; r < rows; r++)
    slots.push(
      `<span class="axis" style="left:${left - 3.5}%;width:3%;height:${dy}%;top:${top + r * dy}%">${coord(r, 0)[0]}</span>`,
    );
  const byPos = new Map(samples.map((s) => [s.pos, s]));
  for (const pos of positions(tray)) {
    const s = byPos.get(pos),
      r = pos.charCodeAt(0) - 65,
      c = Number(pos.slice(1)) - 1;
    const xy = `left:${left + (c + 0.06) * dx}%;top:${top + (r + 0.07) * dy}%;width:${dx * 0.88}%;height:${dy * 0.86}%;font-size:${size}cqw`;
    slots.push(
      s
        ? `<button data-act="choose:${s.id}" aria-pressed="${s.id === current}" title="${s.id} · ${pos} · ${stage(s)}" class="cell ${s.id === current ? "chosen" : ""} ${filter && filter !== s.batch ? "dimmed" : ""}" style="${xy};--tone:${tone(s.batch)}">${s.id}</button>`
        : `<button title="${pos} 新建档案" aria-label="${pos} 新建档案" data-act="new:${pos}" class="slot" style="${xy}">${icon("plus")}</button>`,
    );
  }
  return film() + slots.join("");
}
function mapPanel() {
  const count = samples.filter((s) => !filter || s.batch === filter).length;
  const available = freeSlots().length;
  const large = Math.max(tray.cols * 64, tray.rows * 45);
  return `<section class="card map">
 <div class="split bar"><div class="row"><h2>蓝膜排布图</h2><span class="count">${count} 片</span></div><div class="tools">${ib("editTray:" + tray.id, "蓝膜盘设置", "sliders")}${batchSelect()}<span class="line"></span>${ib("zoom", zoom ? "还原排布图" : "放大排布图", zoom ? "shrink" : "expand")}</div></div>
 <div class="field"><i class="corner"></i><i class="corner"></i><i class="corner"></i><i class="corner"></i><div class="wafer" style="--zoomSize:${large}px">${mapContent()}</div>
 <div class="trayStamp">${tray.rows} × ${tray.cols}　${safe(tray.lot || (tray.id === 1 ? "1550 nm InP" : ""))}</div></div>
 <div class="legend">${batches()
   .map((n) =>
     btn("batch:" + n, `<i class="swatch" style="--tone:${tone(n)}"></i>第${n}批`, n === filter ? "on" : ""),
   )
   .join("")}${available ? btn("new", '<i class="swatch blank"></i>空位 ' + available, "") : ""}</div>
 </section>`;
}
function chip() {
  return `<svg viewBox="0 0 165 110" fill="none" aria-hidden="true">
 <defs>
 <linearGradient id="metal" x2="1" y2=".2"><stop stop-color="#5979b0"/><stop offset=".47" stop-color="#bed5f8"/><stop offset=".48" stop-color="#4768a6"/><stop offset="1" stop-color="#9ebce8"/></linearGradient>
 <linearGradient id="gold"><stop stop-color="#dc9332"/><stop offset=".48" stop-color="#ffe5a1"/><stop offset=".49" stop-color="#b06b17"/><stop offset="1" stop-color="#ffce6b"/></linearGradient>
 <linearGradient id="si" x2=".8" y2="1"><stop stop-color="#142e66"/><stop offset=".45" stop-color="#3264b9"/><stop offset=".66" stop-color="#1a4186"/><stop offset="1" stop-color="#163366"/></linearGradient>
 <pattern id="pattern" width="38" height="20" patternUnits="userSpaceOnUse"><path d="M0 10 19 0 38 10 19 20Z" stroke="#7ca4ea" stroke-width=".6" opacity=".44"/></pattern>
 <filter id="shadow"><feGaussianBlur stdDeviation="4"/></filter></defs>
 <path d="M2 0H165V110H2Z" fill="url(#pattern)"/>
 <path d="m21 67 65-33 64 34-65 34Z" fill="#1a4288" opacity=".26" filter="url(#shadow)"/>
 <path d="m22 58 62 31 61-31v7L84 97 22 65Z" fill="url(#metal)"/>
 <path d="m22 58 62-32 61 32-61 32Z" fill="#e3eeff" stroke="#98b9e8"/>
 <path d="m29 54 55 28 54-28v6L84 88 29 60Z" fill="url(#gold)"/>
 <path d="m29 54 55-29 54 29-54 28Z" fill="#ffdb89" stroke="#dcad5d"/>
 <path d="m35 48 49 25 48-25v7L84 80 35 55Z" fill="#112952"/>
 <g transform="matrix(.8 .42 -.8 .42 84 22)">
 <rect width="61" height="61" fill="url(#si)" stroke="#fff1c3"/>
 ${Array.from({ length: 16 }, (_, i) => `<path d="M0 ${i * 3.7 + 2}h61" stroke="#ffecc0" stroke-width=".65"/>`).join("")}
 <path d="M4 0v61M56 0v61M31 0v61" stroke="#ffda78" stroke-width="2.3"/>
 <path d="M4 0v61M56 0v61M31 0v61" stroke="#fff5c5" stroke-width=".9"/>
 </g></svg>`;
}
function sampleBanner(s) {
  return `<div class="sample">${chip()}<div class="row"><strong>${s.id}</strong>${tag(s)}</div><p>${s.n ? "取片批次 " + s.batch + "　/　片号 " + pad(s.n) : "仅登记格位 · 待选基板"}</p></div>`;
}
function info() {
  const s = sample(),
    x = s.trace,
    states = x ? [
      x.checks.length ? (s.step < 0 ? "异常" : "已完成") : x.batch ? "已跳过" : "可选",
      x.cell ? "已完成" : x.loss ? "已损耗" : x.batch ? "待焊接" : "待取片",
      x.tests.some((m) => m.stage === "welded") ? "已完成" : x.assembly ? "已跳过" : "可选",
      x.assembly ? (x.tests.some((m) => m.stage === "assembled") ? "已完成" : "待测试") : "未封装",
      "未出具",
    ] : null,
    done = Math.max(0, s.step),
    go = s.step < 0 ? 0 : x?.assembly ? 3 : Math.min(s.step, 4);
  const next = x?.loss ? "查看损耗记录" : x?.assembly ? "查看封装与测试" : ["录入初筛数据", "填写基板焊接记录", "录入焊后测试数据", "填写后续封装记录", "配置单片报告"][
    go
  ];
  return `<div class="info"><section class="card detail">
 <div class="split bar"><h2>样片详情</h2>${btn("detail:" + s.id, "查看档案" + icon("next"), "link")}</div>
 ${sampleBanner(s)}
 <div class="metrics">${[
   ["蓝膜位置", s.pos],
   ["开路电压", reading(s)],
   ["基板材质", safe(s.sub)],
 ]
   .map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`)
   .join("")}</div></section>
 <section class="card progress"><div class="split bar"><h2>工序进度</h2><small>${x ? traceState(s) : s.step < 0 ? "已终止" : done + " / 5 已完成"}</small></div>
 <div class="steps">${stages.map((t, i) => `<button class="step ${states ? (states[i] === "已完成" ? "done" : i === go ? "now" : "") : i < done ? "done" : i === s.step ? "now" : ""}" data-act="page:${i + 2}"><span class="num">${(states ? states[i] === "已完成" : i < done) ? icon("check") : i + 1}</span>${t}<em>${states ? states[i] : s.step < 0 ? (i ? "已终止" : "异常") : i < done ? "已完成" : i === s.step ? "待录入" : "未开始"}</em>${icon("next")}</button>`).join("")}</div>
 ${btn(s.trace?.loss ? "timeline:" + tray.id + ":" + s.id : "page:" + (2 + go), (s.step < 0 ? "查看初筛记录" : s.step === 5 ? "查看单片报告" : next) + icon("arrow"), "btn primary")}</section></div>`;
}
