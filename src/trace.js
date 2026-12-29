"use strict";

// 盘面标签只供查找。盘、取片批次、裸片、预留号及测试分别有独立 ID。
const materials = { Al: "铝", Cer: "陶瓷", Cu: "铜" };
const uuid = () => crypto.randomUUID();
const stamp = () => new Date().toISOString();
function trayCode(month, disk) {
  return /^\d{2}(0[1-9]|1[0-2])$/.test(month) && Number.isInteger(+disk) && +disk > 0 && +disk <= 9999
    ? "TR-" + month + "-" + pad(+disk) : "";
}
function physicalCode(code, material, serial) {
  return "PC-" + code.slice(3) + "-" + material + "-" + String(serial).padStart(3, "0");
}
function ensure(ok, message) {
  if (!ok) throw Error(message);
}
const efficiency = (p) => p.input > 0 && p.output != null ? (100 * p.output / p.input).toFixed(2) + "%" : "—";
const traceState = (s) => {
  const x = s.trace;
  if (!x && s.step > 0) return "演示记录";
  if (x?.loss) return "取片损耗";
  if (x?.tests?.some(m=>m.open)) return "测试中";
  if (x?.assembly) return x.tests.some((m) => !m.voided && m.stage === "assembled") ? "封装后已测" : "封装后待测";
  if (x?.cell) return x.tests.some(m=>!m.voided) ? "焊后已测" : "已焊接";
  if (x?.batch) return "待焊接";
  return s.step < 0 ? "初筛异常" : "未取片";
};
function validateTraceStore(trays) {
  const codes = new Set(), ids = new Set(), batchesById = new Map();
  function unique(id) {
    ensure(typeof id === "string" && /^[a-f0-9-]{36}$/.test(id) && !ids.has(id), "重复或无效的记录 ID");
    ids.add(id);
  }
  for (const t of trays) {
    if (t.code) {
      const [, m, d] = t.code.split("-");
      ensure(t.code === trayCode(m, d) && !codes.has(t.code), "重复或无效的盘号");
      codes.add(t.code);
    }
    if (!t.traceId) {
      ensure(!t.allocations && !t.items.some((s) => s.trace), "追溯数据缺少盘标识");
      continue;
    }
    unique(t.traceId);
    const numbered = t.items.filter((s) => s.n !== null);
    ensure(t.code && new Set(numbered.map((s) => s.n)).size === numbered.length, "盘内有重复片号，请先核对原始格位");
    ensure(Array.isArray(t.allocations), "缺少流水记录");
    const free = new Map();
    const serials = new Set();
    t.allocations.forEach((a) => {
      unique(a.id);
      ensure(Number.isSafeInteger(a.serial) && a.serial > 0 && !serials.has(a.serial) && Object.hasOwn(materials, a.material), "发号记录不完整");
      serials.add(a.serial);
      if (!a.reason) free.set(a.id, physicalCode(t.code, a.material, a.serial));
    });
    for (const s of t.items) {
      const x = s.trace;
      unique(s.dieId);
      if (!x) continue;
      ensure(x.id === s.dieId && Array.isArray(x.tests), "裸片与记录不一致");
      x.checks.forEach((c) => {
        unique(c.id);
        ensure(["正常","异常"].includes(c.result) && Number.isFinite(c.voc), "无效初筛记录");
      });
      ensure(!x.loss || (x.batch && typeof x.loss.reason === "string" && x.loss.reason.trim()), "无效损耗记录");
      if (x.batch) {
        const b = x.batch;
        ensure(/^[0-9a-f-]{36}$/.test(b.id) && typeof b.name === "string" && b.no === s.batch &&
          (!batchesById.has(b.id) || batchesById.get(b.id) === b.no), "取片批次不一致");
        batchesById.set(b.id, b.no);
      }
      if (x.allocation) {
        ensure(x.batch && free.has(x.allocation) && !numberMismatch(t,s) &&
          (!x.cell || x.cell.allocation === x.allocation), "基板流水和片号不一致或已被占用");
        if (!x.cell) free.delete(x.allocation);
      }
      if (x.cell) {
        unique(x.cell.id);
        ensure(typeof x.cell.board?.["基板型号"] === "string" && x.cell.board["基板型号"].trim(), "缺少基板型号");
        if (x.assembly) ensure(typeof x.assembly.cooler?.["散热结构型号"] === "string" && x.assembly.cooler["散热结构型号"].trim(), "缺少散热结构型号");
        ensure(x.batch && !x.loss && free.has(x.cell.allocation) && free.get(x.cell.allocation) === x.cell.code,
          "实物号与本盘发号记录不符");
        free.delete(x.cell.allocation);
      } else ensure(!x.assembly && !x.tests.length, "缺少焊接记录");
      x.tests.forEach((m, i) => {
        unique(m.id);
        ensure(typeof m.laser?.["激光器编号"] === "string" && m.laser["激光器编号"].trim() &&
          +m.laser["波长 (nm)"] > 0 && !(i && x.tests[i - 1].stage === "assembled" && m.stage === "welded"), "设备或工序不符");
        ensure(m.visit === i + 1 && (m.stage === "welded" || (m.stage === "assembled" && x.assembly)), "测试阶段或次数异常");
        ensure(m.points.length && m.points.every((p) => p.nominal > 0 &&
          Object.values(p).every((v) => v === null || Number.isFinite(v)) &&
          p.input >= 0 && p.output >= 0), "测点格式异常");
      });
    }
  }
}
// 先在副本中完成所有校验，再单次保存。写入失败时不显示已发号或已绑定。
async function writeTrace(update, message, withSample = true) {
  ensure(!store.warning, store.warning);
  const trays = structuredClone(store.trays);
  const t = trays.find((v) => v.id === tray.id), s = t.items.find((v) => v.id === current);
  ensure(t.code, "请在盘设置中填写来料年月和盘序");
  t.traceId ||= uuid();
  t.allocations ||= [];
  for (const item of t.items) item.dieId ||= uuid();
  if (s && withSample) s.trace ||= { id: s.dieId, checks: [], tests: [] };
  update(t, s, s?.trace);
  t.selected = s?.id || "";
  validateTray(t);
  validateTraceStore(trays);
  if (window.hub) {
    await window.hub.saveTray(tray,t,s?.pos);
    modal.close();
    notify(message);
    return;
  }
  ensure(localStorage.getItem(trayKey) === store.raw, "记录已在其他窗口修改，请先记录输入并刷新");
  const raw = JSON.stringify({ trays, active: t.id });
  localStorage.setItem(trayKey, raw);
  saveDraft();
  store.trays = trays;
  store.raw = raw;
  tray = t;
  samples = t.items;
  current = t.selected;
  modal.close();
  render();
  notify(message);
}
function snapshot(kind, data) {
  const keys = [...equipment[kind].fields];
  if (kind === "board") keys.push("焊层空洞率 (%)");
  if (kind === "laser") keys.push("环境温度 (°C)");
  if (kind === "cooler") keys.push("复测条件");
  return { template: data.get("tpl-" + kind) || "", ...Object.fromEntries(keys.map((k) => [k, data.get(k)?.trim() || ""])) };
}
function readPoints() {
  const after = page === 5;
  return Array.from($("testRows").rows, (row) => {
    const [nominal, ...values] = Array.from(row.querySelectorAll("input"), (el) => el.value === "" ? null : el.valueAsNumber);
    const [voc, vmpp, impp, output, input, drive] = after ? [null, values[3], null, ...values.slice(0,3)] : values;
    return { nominal, input, output, drive, voc, vmpp, impp };
  });
}
function showEfficiency() {
  if (!$("testRows")) return;
  readPoints().forEach((p, i) => ($("testRows").rows[i].lastElementChild.textContent = efficiency(p)));
}
// 取片和焊接共用一个基板流水。旧版已绑定数据仍可按原号查看。
function issuedBoard(t,s) {
  const id = s.trace?.allocation || s.trace?.cell?.allocation;
  return id && t.allocations?.find((a) => a.id === id);
}
function boardCode(t,s) {
  const a = issuedBoard(t,s);
  return a ? physicalCode(t.code,a.material,a.serial) : "";
}
function numberMismatch(t,s) {
  const a = issuedBoard(t,s);
  return a && a.serial !== s.n;
}
function nextBoard(t) {
  // 历史有号样片保留原流水，不把未编号格位计入下一号。
  return Math.max(0,...(t.allocations || []).map((a) => a.serial),...t.items.map((s) => s.n || 0)) + 1;
}
function freeNumbers(t) {
  return (t.allocations || []).filter((a) => !a.reason &&
    !t.items.some((s) => (s.trace?.allocation || s.trace?.cell?.allocation) === a.id));
}
function availableFor(t,s) {
  return freeNumbers(t).filter((a) => s.n ? a.serial === s.n : !t.items.some((item) => item.n === a.serial));
}
function allocate(t,material,serial = nextBoard(t)) {
  ensure(Number.isSafeInteger(serial) && !t.allocations.some((a) => a.serial === serial), "该基板号已使用或作废");
  const a = { id:uuid(), serial, at:stamp(), material };
  t.allocations.push(a);
  return a;
}
function prepareBoards() {
  if (!tray.code) return trayEditor(tray.id);
  const first = nextBoard(tray);
  traceDialog("准备基板 · " + safe(tray.code),
    `<label>基板材质<select name="material">${options(Object.entries(materials),"Al")}</select></label>
     <label>预留数量<input name="qty" type="number" required min="1" max="256" value="1"></label>
     <div class="wide" id="boardRange"></div>
     <small class="wide">只预留基板号，不指定光电池。取片时再选对应格位和基板。</small>`,
    "预留基板号", async (fd) => {
      const qty = +fd.get("qty");
      await writeTrace((t) => {
        for (let i = 0; i < qty; i++) allocate(t,fd.get("material"),first + i);
      }, "已预留 " + qty + " 个基板号", false);
      if ($("allocation") && !sample().n) {
        $("allocation").value = tray.allocations.find((a) => a.serial === first).id;
        updateNumber();
      }
    });
  const form = $("traceForm");
  if ($("material")) form.elements.material.value = $("material").value;
  function preview() {
    const code = (n) => physicalCode(tray.code, form.elements.material.value, n);
    const qty = form.elements.qty.valueAsNumber;
    $("boardRange").textContent = form.elements.qty.validity.valid ? code(first) + (qty > 1 ? " 至 " + code(first + qty - 1) : "") : "";
  }
  form.oninput = preview;
  preview();
}
const timelineBtn = (t, s) => btn("timeline:" + t.id + ":" + s.id, "追溯记录", "link");
function tracePanel(s) {
  const x = s.trace;
  let controls = "";
  if (!tray.code) controls = btn("editTray:" + tray.id, "设置来料年月与盘序");
  else if (!x?.loss && s.step >= 0) {
    if (page === 3 && !x?.cell) {
      const free = availableFor(tray,s);
      const fixed = issuedBoard(tray,s);
      const existing = tray.allocations?.find((a) => a.serial === s.n);
      if (fixed) {
        controls = `<strong id="fixedCode">${safe(boardCode(tray,s))}</strong>${btn("weld","确认焊接绑定","btn primary")}${btn("loss","登记损耗","link dangerLink")}`;
      } else if (existing && !free.length) {
        controls = "该历史片号对应的基板已占用或作废，请核对原始记录。";
      } else {
        const opts = [...free.map((a) => [a.id,physicalCode(tray.code,a.material,a.serial)])];
        if (!existing) opts.push(["", s.n ? "沿用原片号对应的基板" : "使用下一基板号"]);
        controls = `<select id="material" name="material" aria-label="基板材质代码">${options(Object.entries(materials).map(([k,v]) => [k,v+" · "+k]),"Al")}</select>
          <select id="allocation" name="allocation" aria-label="选用基板号">${options(opts,opts[0][0])}</select>
          <strong id="physical"></strong>${s.n ? "" : btn("prepare","预留基板号")}${free.length && !s.n ? btn("voidNumber","作废预留","link dangerLink") : ""}
          ${btn("pickDie",x?.batch ? "补录对应基板" : "确认取片","btn primary")}`;
      }
    } else if (page === 4 || page === 5) {
      if (!x?.cell) controls = btn("page:3","先完成焊接绑定");
      else if (page === 5 && !x.assembly) controls = btn("assemble","确认后续封装","btn primary");
      else if (page === 4 && x.assembly) controls = btn("page:5","已封装，去封装后测试");
      else controls = btn("measure","保存第 " + (x.tests.length + 1) + " 次测试","btn primary");
    }
  }
  if (page === 3 && x?.cell) controls = btn("page:5", x.assembly ? "查看后续封装" : "直接进入后续封装");
  if (window.hub && x?.tests.some(m=>m.open) && (page===4 || page===5))
    controls='<a class="btn primary" href="/?cell='+encodeURIComponent(x.cell.id)+'">在现场记录中续测</a>';
  if (numberMismatch(tray,s)) controls = "历史记录保留原样，请核对实物后再继续。";
  if (page === 2 && tray.code && !x?.batch)
    controls = btn("screen","保存初筛","btn primary") + (s.step >= 0 ? btn("page:3","前往取片与焊接") : "");
  return `<section class="card section tracePanel">
    <div class="split context"><div class="row"><b>${safe(tray.code || "未设盘号")}</b>
    <span class="tag wait">${numberMismatch(tray,s) ? "历史片号与基板不符 · 待核实" : traceState(s)}</span>${x?.cell ? "<b>" + safe(x.cell.code) + "</b>" : ""}</div>${timelineBtn(tray,s)}</div>
    ${controls ? '<div class="tools">' + controls + '</div>' : ""}
    <small>${!tray.code ? "先设置盘号，再保存正式记录。原盘面标签保持不变。" :
      page === 3 && !x?.cell ? "先确定基板号，片号与基板流水一致。确认取片后不能换号，焊好后再绑定。" :
      page === 4 || page === 5 ? "只保存填写过读数的行。效率按最大输出 ÷ 实际入射功率计算，实际入射为空或零时不计算。" :
      "已确认的记录可在实物追溯页查看。"}${!tray.date ? " 当前为演示盘，请勿录入真实实验数据。" : ""}</small>
    <div id="traceError" role="alert" class="tplError"></div></section>`;
}
function updateNumber() {
  if (!$("physical")) return;
  const a = freeNumbers(tray).find((v) => v.id === $("allocation").value);
  $("material").disabled = Boolean(a);
  if (a) $("material").value = a.material;
  $("physical").textContent = physicalCode(tray.code, $("material").value, a?.serial || sample().n || nextBoard(tray));
}
function bindTraceControls() {
  if ($("draft")) {
    const x = sample()?.trace;
    const locked = (page === 3 && x?.cell) ? ["board", x.cell.board] :
      (page === 5 && x?.assembly) ? ["cooler", x.assembly.cooler] : null;
    if (locked) {
      const [kind, values] = locked;
      const box = document.querySelector('.tplStage[data-kind="' + kind + '"]');
      if (box) {
        box.querySelector(".tools").textContent = "已确认 · 历史参数";
        for (const el of box.querySelectorAll("input")) {
          el.value = values[el.name] || "";
          el.readOnly = true;
        }
      }
    }
    if (page === 2 && x?.batch && !x.loss) {
      for (const key of ["取片批次", "片号", "蓝膜位置"]) {
        const el = $("draft").elements.namedItem(key);
        el.value = el.defaultValue;
      }
      const check = x.checks.at(-1);
      const els = $("draft").elements;
      els.namedItem("开路电压 (V)").value = check?.voc ?? "";
      els.namedItem("状态").value = check?.result || "待初筛";
      els.namedItem("初筛光功率 (W)").value = check?.light ?? "";
      els.namedItem("备注").value = check?.note || "";
      for (const el of $("draft").querySelectorAll(".fields input,.fields select,.fields textarea")) el.disabled = true;
    }
  }
  if ($("physical")) {
    $("allocation").onchange = $("material").onchange = updateNumber;
    $("draft").elements.namedItem("基板材质").addEventListener("input",suggestMaterial);
    suggestMaterial();
    updateNumber();
  }
  if ($("testRows")) {
    $("testRows").oninput = showEfficiency;
    showEfficiency();
  }
  if ($("transfer")) $("transfer").onchange = (e) => { const file = e.target.files[0]; if (file) receiveFile(file); e.target.value = ""; };
  if ($("traceQuery")) $("traceQuery").oninput = () => ($("traceRows").innerHTML = traceRows($("traceQuery").value));
}
function traceDialog(title, body, action, submit) {
  show(title, `<form id="traceForm" class="fields">${body}<p class="wide tplError" role="alert" id="traceMessage"></p></form>`,
    btn("close","取消") + `<button class="btn primary" form="traceForm">${action}</button>`);
  $("traceForm").onsubmit = async (e) => {
    e.preventDefault();
    try { await submit(new FormData(e.target)); }
    catch (err) { $("traceMessage").textContent = err.message; }
  };
}
function pickDialog(s) {
  const chosen = $("allocation").value, material = $("material").value;
  const selected = availableFor(tray,s).find((a) => a.id === chosen);
  const serial = selected?.serial || s.n || nextBoard(tray);
  const code = physicalCode(tray.code, material, serial);
  const prior = s.trace?.batch;
  const choices = new Map();
  for (const t of store.trays) {
    if (!!t.date !== !!tray.date) continue;
    for (const item of t.items) {
      const b = item.trace?.batch;
      if (b) choices.set(b.id, { b, label: "第 " + b.no + " 批 · " + safe(b.name) + " · " + safe(t.code) + " · " + b.id.slice(0,8) });
    }
  }
  const last = tray.items.findLast((v) => v.trace?.batch && (!filter || v.batch === filter))?.trace.batch;
  const batch = s.batch || filter || last?.no || 1;
  traceDialog(prior ? "补录对应基板" : "准备封装 · " + s.pos,
    `<div class="wide"><b>${safe(code)}</b>　→　格位 ${s.pos}</div>
     <label>封装批次（取片批次）<input name="batch" type="number" min="1" max="99" required value="${batch}" ${s.batch ? "readonly" : ""}></label>
     <label>本片编号<strong class="tag wait" id="samplePreview"></strong></label>
     <label class="wide">批次记录<select name="batchId" ${prior ? "disabled" : ""}></select></label>
     <label class="wide" id="batchNote">新批次备注（选填）<input name="note" maxlength="60" placeholder="如 上午第一炉"></label>
     <small class="wide">片号取自所选基板。确认后锁定来源、初筛和基板号，焊好后再核对绑定。</small>`, "确认取片并编号", (data) => {
      const no = +data.get("batch"), id = data.get("batchId");
      const record = prior || (id ? choices.get(id).b : { id:uuid(), no, name:data.get("note").trim() || "第 " + no + " 批" });
      ensure(record.no === no && (!s.batch || s.batch === no), "批次不符");
      return writeTrace((t,item,x) => {
        ensure(!x.allocation && !x.cell && !x.loss && item.step >= 0, "已取片或初筛异常");
        const a = chosen ? availableFor(t,item).find((v) => v.id === chosen) : allocate(t,material,serial);
        ensure(a && a.serial === serial && a.material === material && (!item.n || item.n === a.serial), "基板号不匹配");
        x.batch = record;
        x.allocation = a.id;
        x.pickedAt ||= stamp();
        if (!item.n) {
          item.n = a.serial;
          item.batch = no;
          item.id = no + "-" + pad(a.serial);
        }
        item.step = 1;
      }, "已选定 " + code);
    });
  const f = $("traceForm").elements;
  const updateNote = () => { $("batchNote").hidden = !!f.batchId.value; };
  function preview() {
    const no = +f.batch.value;
    $("samplePreview").textContent = f.batch.validity.valid ? (s.n ? s.id : no + "-" + pad(serial)) : "—";
    const list = [...choices].filter(([,v]) => v.b.no === no).map(([k,v]) => [k,v.label]);
    f.batchId.innerHTML = options([["","新建独立批次"],...list], prior?.id || (last?.no === no ? last.id : ""));
    updateNote();
  }
  f.batch.oninput = preview;
  f.batchId.onchange = updateNote;
  preview();
}
function traceAction(act) {
  const s = sample(), x = s.trace;
  const form = $("draft"), data = new FormData(form);
  if (act === "pickDie") {
    const mat = materialOf(data.get("基板材质"));
    ensure(!mat || mat === $("material").value,"基板材质与所选基板号不符，请重新选择。");
    return pickDialog(s);
  }
  if (act === "screen") {
    if (!form.reportValidity()) return;
    const result = data.get("状态"), voc = data.get("开路电压 (V)"), light = data.get("初筛光功率 (W)");
    ensure(result !== "待初筛" && voc !== "" && +light >= 0, "请填写开路电压并选择判定。光功率可空或非负。");
    return writeTrace((t, item, r) => {
      ensure(!r.batch, "已取片，不能再改初筛");
      r.checks.push({ id:uuid(), at:stamp(), result, voc:+voc, light:light === "" ? null : +light, note:data.get("备注") });
      item.voltage = voc;
      item.step = result === "正常" ? 1 : -1;
    }, "初筛记录已追加");
  }
  const fixed = issuedBoard(tray,s);
  const code = boardCode(tray,s), material = fixed?.material;
  const chosen = data.get("allocation");
  if (act === "loss" || act === "voidNumber") {
    const lost = act === "loss";
    ensure(lost || chosen, "请先选择要作废的预留号");
    return traceDialog(lost ? "登记取片损耗 · " + s.id : "作废预留号 · " + safe($("physical").textContent),
      '<label class="wide">原因（保留历史，不可撤销）<input required name="reason" maxlength="200"></label>',"确认登记",(fd) => {
        const reason = fd.get("reason").trim();
        ensure(reason,"请填写原因");
        return writeTrace((t, item, r) => {
          if (lost) {
            ensure(r.batch && !r.cell, "仅可登记待焊裸片的损耗");
            r.loss = { at:stamp(),reason };
          } else {
            const a = freeNumbers(t).find((v) => v.id === chosen);
            ensure(a,"该号不可作废");
            a.reason = reason;
            a.voidAt = stamp();
          }
        },"已保存原因");
      });
  }
  if (!form.reportValidity()) return;
  if (act === "weld") {
    const board = snapshot("board",data), model = board["基板型号"];
    ensure(x?.batch && !x.cell && !x.loss && model, "请先取片并选用或填写基板型号");
    const known = materialOf(board["基板材质"]);
    ensure(!known || known === material, "基板材质和实物号不一致，请核对预留号或材质");
    board["基板材质"] ||= materials[material];
    return traceDialog("确认焊接绑定", `<p class="wide">${safe(tray.code)} · ${s.pos} · ${s.id}</p>
      <p class="wide">基板　${safe(model)} / ${safe(board["基板材质"])}</p>
      <p class="wide">请核对基板标记 <b>${safe(code)}</b>，确认后不可重复绑定。</p>`,"标记与实物一致",() =>
      writeTrace((t,item,r) => {
        const a = issuedBoard(t,item);
        ensure(a && a.serial === item.n && !a.reason,"请先确认取片时选定的基板");
        ensure(a && code === physicalCode(t.code,a.material,a.serial),"预留号已变化");
        r.cell = { id:uuid(), at:stamp(), allocation:a.id, code, board };
        item.step = 2;
        item.sub = board["基板材质"];
      },"已绑定 " + code));
  }
  if (act === "assemble") {
    const cooler = snapshot("cooler",data);
    ensure(x?.cell && !x.assembly && cooler["散热结构型号"], "请先绑定实物并填写散热结构型号");
    return traceDialog("确认后续封装",`<p class="wide">${safe(x.cell.code)} · ${safe(cooler["散热结构型号"])}<br>确认后进入完整封装后测试。尚未保存的焊后测试请先保存。</p>`,"确认封装",() =>
      writeTrace((t,item,r) => {
        r.assembly = { at:stamp(), cooler };
        item.step = 4;
      },"已记录封装，请另行保存测试读数"));
  }
  if (act === "measure") {
    const laser = snapshot("laser",data);
    const preset=currentLaser();
    if (preset?.calibration) {
      laser["标定版本"]=preset.name+" · r"+preset.rev;
      laser["预设档位"]=preset.powers;
      laser["标定表"]=preset.calibration;
    }
    ensure(x?.cell && (page === 5) === !!x.assembly,"请检查工序阶段");
    ensure(laser["激光器编号"] && +laser["波长 (nm)"] > 0,"请填写激光器编号及正波长");
    const points = readPoints().filter(p=>[p.output,p.voc,p.vmpp,p.impp].some(v=>v!=null));
    ensure(points.length && points.every((p) => p.nominal > 0 && p.input >= 0 && p.output >= 0 &&
      [p.output,p.voc,p.vmpp,p.impp].some((v) => v != null)), "请填写正的名义档及至少一个电测值，光功率和最大输出不可为负。");
    const stage = page === 5 ? "assembled" : "welded";
    return traceDialog("保存第 " + (x.tests.length + 1) + " 次测试",
      `<p class="wide">${safe(x.cell.code)} · ${page === 5 ? "完整封装后" : "焊后"} · ${points.length} 个测点<br>将保存独立记录，并清空本次测点读数。</p>`,"确认保存",async () => {
        await writeTrace((t,item,r) => {
          r.tests.push({ id:uuid(), visit:r.tests.length + 1, at:stamp(), stage, laser, points });
          item.step = stage === "welded" ? 3 : 4;
        },"测试已保存，可在追溯记录中查看");
        for (const row of $("testRows").rows) for (const el of [...row.querySelectorAll("input")].slice(1)) el.value = "";
        if (preset?.calibration) for (const row of $("testRows").rows) calibratedRow(row,preset);
        showEfficiency();
        saveDraft();
      });
  }
}
function materialOf(value) {
  if (/陶瓷|^Cer$|氮化铝|氧化铝|^AlN$|^Al2O3$/i.test(value)) return "Cer";
  if (/铜|^Cu$/i.test(value)) return "Cu";
  if (/铝|^Al$/i.test(value)) return "Al";
  return "";
}
function suggestMaterial() {
  if (!$("physical") || $("allocation").value) return;
  const mat = materialOf($("draft").elements.namedItem("基板材质").value);
  if (mat) $("material").value = mat;
  updateNumber();
}
function traceActions() {
  return `<div class="search">${icon("search")}<input id="traceQuery" placeholder="搜实物号、盘号、批次、片号"></div>
    ${btn("receive","接收交接文件")}<input type="file" hidden id="transfer" accept=".json">`;
}
function traceRows(term = "") {
  let html = "";
  for (const t of store.trays) {
    const rows = t.items.filter((s) => [t.code,t.name,t.lot,s.id,s.pos,boardCode(t,s),s.trace?.batch?.name,s.trace?.batch?.id]
      .some((v) => v?.toLowerCase().includes(term.trim().toLowerCase())));
    if (!rows.length && term.trim()) continue;
    const cells = t.items.filter((s) => s.trace?.cell).length, free = freeNumbers(t);
    html += `<section class="card traceGroup">
      <div class="bar split context"><div><h2>${safe(t.name)}　<span class="count">${safe(t.code || "未设盘号")}</span></h2>
      <small>${t.date ? safe(t.lot || "未填来料批号") : "演示盘"}　已绑定 ${cells} 片 · 预留 ${free.length} 个 · 作废 ${t.allocations?.filter((a) => a.reason).length || 0} 个</small></div>
      <div class="tools">${btn("editTray:" + t.id,"盘设置","link")}${btn("openTray:" + t.id,"打开蓝膜","link")}
      ${t.traceId ? btn("handoff:" + t.id,"导出本盘交接文件") : ""}</div></div>
      ${t.allocations?.length ? `<details class="ledger"><summary>发号记录 · ${t.allocations.length} 个</summary>${t.allocations.map((a) =>
        "<p>" + safe(physicalCode(t.code,a.material,a.serial)) + "　" + (a.reason ? "作废 · " + safe(a.reason) :
          free.includes(a) ? "预留" : t.items.some((s) => s.trace?.cell?.allocation === a.id) ? "已绑定" : t.items.some((s) => s.trace?.loss && s.trace.allocation === a.id) ? "损耗留号" : "待焊接") + "</p>").join("")}</details>` : ""}
      <div class="scroll"><table><thead><tr><th>来源片 / 格位</th><th>取片批次</th><th>内部实物号</th><th>当前状态</th><th>测试次数</th><th>操作</th></tr></thead>
      <tbody>${rows.map((s) => {
        const x = s.trace;
        return `<tr><td><b>${s.id}</b>　${s.pos}</td><td>${x?.batch ? safe(x.batch.name) + " · " + safe(x.batch.id.slice(0,8)) : "—"}</td>
         <td>${safe(boardCode(t,s) || "—")}</td><td><span class="tag ${x?.loss || numberMismatch(t,s) ? "bad" : x?.cell ? "ok" : "wait"}">${numberMismatch(t,s) ? "历史号待核实" : traceState(s)}</span></td>
         <td>${x?.tests.length || 0}</td><td><div class="tools">${timelineBtn(t,s)}${btn("resume:" + t.id + ":" + s.id,"打开","link")}</div></td></tr>`;
      }).join("") || '<tr><td colspan="6">本盘暂无样片</td></tr>'}</tbody></table></div></section>`;
  }
  return html || hint("未查到对应记录");
}
function tracePage() {
  return `<div class="content">${hint("按盘独立发号，跨材质续号。交接文件含整盘来源及已确认记录，请只交给项目成员。")}<div class="content" id="traceRows">${traceRows()}</div></div>`;
}
function timeline(t, s) {
  const x = s.trace, entries = [];
  const add = (at,title,body) => entries.push({at,title,body});
  const params = (o) => Object.entries(o).filter(([k,v]) => v && k !== "template" && k !== "标定表").map(([k,v]) => safe(k) + "　" + safe(v)).join(" · ");
  for (const c of x?.checks || []) add(c.at,"初筛 · " + c.result, `${c.light ?? "—"} W　${c.voc} V　${safe(c.note)}`);
  if (x?.batch) add(x.pickedAt,"已取片",safe(x.batch.name) + " · " + safe(x.batch.id.slice(0,8)) + "　" + safe(boardCode(t,s) || "待核实基板"));
  if (x?.loss) add(x.loss.at,"取片损耗",safe(x.loss.reason));
  if (x?.cell) add(x.cell.at,"基板焊接",params(x.cell.board));
  if (x?.assembly) add(x.assembly.at,"后续封装",params(x.assembly.cooler));
  for (const m of x?.tests || []) add(m.at,(m.stage === "assembled" ? "完整封装后" : "焊后") + " · 第 " + m.visit + " 次测试" + (m.voided?"（已作废）":m.open?"（进行中）":""),
    params(m.laser) + '<div class="scroll"><table><thead><tr><th>名义 W</th><th>入射 W</th><th>输出 W</th><th>效率</th><th>驱动 A</th><th>Voc V</th><th>Vmpp V</th><th>Impp A</th></tr></thead><tbody>' +
    m.points.map((p) => "<tr>" + [p.nominal,p.input,p.output,efficiency(p),p.drive,p.voc,p.vmpp,p.impp].map((v) => "<td>" + safe(v ?? "—") + "</td>").join("") + "</tr>").join("") + "</tbody></table></div>");
  show("实物追溯 · " + safe(x?.cell?.code || s.id),
    `<b>${safe(t.name)}　${safe(t.code || "")}　${s.pos}　${s.id}</b><div class="traceLog">${entries.sort((a,b) => a.at.localeCompare(b.at)).map((r) =>
      `<article><small>${safe(new Date(r.at).toLocaleString())}</small><h3>${safe(r.title)}</h3><p>${r.body}</p></article>`).join("") || "暂无已确认记录"}</div>`,
    btn("findTray:" + t.id + ":" + s.id,"定位蓝膜") + btn("resume:" + t.id + ":" + s.id,"打开工序","btn primary"));
}
function exportTray(t) {
  if (window.hub && t.items.some(s=>s.trace?.tests.some(m=>m.open || m.voided)))
    return show("请改用本机备份","旧版交接文件无法表示未完成或已作废的测试，请到现场记录页导出本机备份。");
  if (t.items.some((s) => numberMismatch(t,s))) return show("暂停交接", "历史片号与基板号不符，请先核实实物。");
  const data = { format:"photocell-tray-1", exported:stamp(), tray:t };
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
  a.download = (t.date ? "" : "demo-") + t.code + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),10000);
}
// 同盘只接受新增后续封装和测试。来源、发号、已有记录有任何变化，均交给双方核实。
function appendResults(prior, incoming) {
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  const conflict = "两份记录存在差异，请人工核对。原盘未覆盖。";
  const { items, name, selected, ...base } = prior;
  const { items: next, name: otherName, selected: otherSelection, ...other } = incoming;
  ensure(same(base,other) && items.length === next.length, conflict);
  const updated = structuredClone(prior);
  let count = 0;
  updated.items.forEach((s,i) => {
    if (same(s,next[i])) return;
    const x = s.trace, y = next[i].trace;
    ensure(x?.cell && y?.cell && y.tests.length >= x.tests.length,conflict);
    if (!x.assembly && y.assembly) {
      x.assembly = y.assembly;
      count++;
    }
    const extra = y.tests.slice(x.tests.length);
    count += extra.length;
    x.tests.push(...extra);
    s.step = x.assembly ? 4 : x.tests.length ? 3 : 2;
    ensure(same(s,next[i]),conflict);
  });
  return {updated,count};
}
async function receiveFile(file) {
  try {
    ensure(file.size < 5000000,"文件过大");
    const { format,tray:t } = JSON.parse(await file.text());
    ensure(format === "photocell-tray-1" && t.traceId && t.date,"只接收新版非演示盘交接文件");
    validateTray(t);
    ensure(!t.items.some((s) => numberMismatch(t,s)), "历史片号与基板号不符，请先核实原始记录");
    const prior = store.trays.find((v) => v.code === t.code || v.traceId === t.traceId);
    t.id = prior?.id || Math.max(...store.trays.map((v) => v.id)) + 1;
    let trays, title;
    if (prior) {
      const {updated,count} = appendResults(prior,t);
      if (!count) return notify("同一份交接记录已存在");
      title = "追加 " + count + " 条封装或测试记录";
      trays = store.trays.map((v) => v === prior ? updated : v);
    } else {
      if (store.trays.some((v) => v.name === t.name)) t.name += " · " + t.code;
      title = "接收新盘";
      trays = [...store.trays,t];
    }
    validateTraceStore(trays);
    const base = store.raw;
    traceDialog(title, `<p class="wide">${safe(t.code)} · ${safe(t.name)} · ${t.items.length} 片。仅从可信来源接收，请确保原终端不再同时发号。</p>`, "确认接收", () => {
      ensure(!store.warning && store.raw === base && base === localStorage.getItem(trayKey),"本地存储状态变化，请刷新");
      const raw = JSON.stringify({trays,active:tray.id});
      localStorage.setItem(trayKey,raw);
      store.raw = raw;
      store.trays = trays;
      tray = trays.find((v) => v.id === tray.id);
      samples = tray.items;
      go(TRACE);
      notify("已接收 " + t.code);
    });
  } catch (err) { show("未接收交接文件",safe(err.message)); }
}
function traceCommand(act,v,i) {
  const t = store.trays.find((a) => a.id === +v);
  if (act === "prepare") prepareBoards();
  else if (act === "timeline") timeline(t,t.items.find((s) => s.id === i));
  else if (act === "resume") {
    openTray(t.id,0,i);
    const x = sample().trace;
    go(x?.cell ? (x.assembly || x.tests.length ? 5 : 4) : sample().step < 0 ? 2 : 3);
  } else if (act === "handoff") exportTray(t);
  else if (act === "receive") $("transfer").click();
  else if (["screen","pickDie","voidNumber","loss","weld","assemble","measure"].includes(act)) {
    try { Promise.resolve(traceAction(act)).catch(err=>notify(err.message)); }
    catch (err) {
      $("traceError").textContent = err.message;
      $("traceError").scrollIntoView({block:"center"});
    }
  } else return false;
  return true;
}
