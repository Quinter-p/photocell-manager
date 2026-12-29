import { plan, keyOf, requireValue as check } from "./model.mjs";

export const fresh = () => ({cursor:null,confirmed:new Map(),pending:[],conflicts:[],selected:""});

export function project(state) {
  let view = state.confirmed;
  for (const op of state.pending) {
    if (!state.seen?.includes(op.id)) view = plan(view,op).next;
  }
  return view;
}

export function identity() {
  let device=localStorage.getItem("pc-device");
  if (!device) {
    device=crypto.randomUUID();
    localStorage.setItem("pc-device",device);
  }
  return {device,actor:localStorage.getItem("pc-actor") || "终端-"+device.slice(0,6)};
}

export async function configure(sync) {
  if (location.protocol==="https:") {
    const secret=prompt("首次使用或服务重启后请输入台式机配对码。已配对可留空。");
    if (secret) {
      const r=await fetch("/api/v1/pair",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({secret})});
      check(r.ok,"配对失败，请核对访问码");
    }
  }
  const name=prompt("本机操作人（记录来源，无权限区分）",identity().actor)?.trim();
  if (name) localStorage.setItem("pc-actor",name.slice(0,40));
  await sync();
}

export function enqueue(state, op, selected) {
  if (typeof window!=="undefined") op={...op,...identity()};
  const {delta} = plan(project(state),op);
  if (delta.length) state.pending.push(op);
  if (selected) state.selected = selected;
  return delta.length;
}

export function reconcile(state, op, response) {
  if (op && state.pending[0]?.id !== op.id) return;
  if (response.error) {
    check(op, response.error);
    state.conflicts.push({op:state.pending.shift(), error:response.error});
  } else {
    check(response.cursor?.master && (!op || response.ack?.id === op.id), "缺少主库回执");
    if (op) state.pending.shift();
    for (const record of response.rows) state.confirmed.set(keyOf(record.row),record);
    state.cursor = response.cursor;
  }
  // 主库推进后重放尚未上传的变更。保留无法重放的原始内容，无关实物继续上传。
  let view = state.confirmed;
  const keep = [];
  // 若文件已先行入库，直接显示主库现值，不再把旧值叠加回去。仍须逐笔校验回执。
  const seen = new Set([...(state.seen || []), ...(response.seen || [])]);
  for (const pending of state.pending) {
    if (seen.has(pending.id)) { keep.push(pending); continue; }
    try {
      view = plan(view,pending).next;
      keep.push(pending);
    } catch (err) {
      state.conflicts.push({op:pending,error:err.message});
    }
  }
  state.pending = keep;
  state.seen = keep.filter(op=>seen.has(op.id)).map(op=>op.id);
}

export function openLocal() {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open("photocell-p0",1);
    req.onupgradeneeded = () => req.result.createObjectStore("local");
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      // 读数、当前电池、待发操作在一个事务提交。仅在事务完成后刷新页面状态。
      resolve((fn = null) => new Promise((done,fail) => {
        const tx = db.transaction("local",fn ? "readwrite" : "readonly",{durability:"strict"});
        const store = tx.objectStore("local");
        const read = store.get("workspace");
        let state, value, error;
        read.onsuccess = () => {
          state = read.result || fresh();
          if (fn) {
            try {
              value = fn(state);
              store.put(state,"workspace");
            } catch (e) { error=e; tx.abort(); }
          }
        };
        tx.oncomplete = () => done({state,value});
        tx.onabort = () => fail(error || tx.error || Error("本机存储失败"));
      }));
    };
  });
}

async function requestSync(cursor,op) {
  const response = await fetch("/api/v1/sync",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({op,cursor}),signal:AbortSignal.timeout(12000)
  });
  const result = await response.json();
  if (!response.ok && !(response.status === 409 && op && result.conflict))
    throw Error(result.error || "主库暂不可用");
  return result;
}

// 文件带回的操作保留原始 ID。发送设备以后联网，收到相同回执才清除待传标记。
export function packet(s) {
  check(s.cursor, "请先连接过一次主库再导出待传文件");
  check(s.pending.length,"当前没有待传记录");
  return {format:"photocell-pending-1",cursor:s.cursor,ops:s.pending};
}

export async function receivePacket(local,data,onChange) {
  check(data.format==="photocell-pending-1" && Array.isArray(data.ops) && data.ops.length,
    "待传文件无效");
  return navigator.locks.request("photocell-p0-upload",async()=>{
    const {state}=await local();
    check(!state.pending.length,"请先同步接收端的待传记录");
    check(state.cursor && data.cursor?.master === state.cursor.master,"只接收已配对同一主库的待传文件");
    // 校验文件导出端的历史没有被恢复旧库替换。
    await requestSync(data.cursor);
    for (const op of data.ops) {
      check(op?.id, "缺少操作 ID");
      const current=(await local()).state;
      const response=await requestSync(current.cursor,op);
      if (response.error) throw Error("已暂停导入，请保留原文件。"+response.error);
      check(response.ack?.id===op.id, "未收到导入回执");
      const result=await local(s=>reconcile(s,null,response));
      onChange(result.state);
    }
  });
}

export async function synchronize(local, onChange) {
  // 同源多窗口只有一处上传。读数在等待网络时仍可继续入队。
  return navigator.locks.request("photocell-p0-upload", async () => {
    let first = true;
    for (;;) {
      const {state} = await local();
      const op = state.pending[0];
      if (!first && !op) break;
      first = false;
      const result = await requestSync(state.cursor,op);
      const change = await local(s => reconcile(s,op,result));
      onChange(change.state);
    }
  });
}

export function archive(state) {
  return {format:"photocell-local-1",...state,confirmed:Array.from(state.confirmed.values())};
}

export function restore(state, data) {
  check(!state.pending.length && !state.confirmed.size && !state.conflicts.length,
    "为防覆盖，仅空白浏览器可恢复本机备份");
  check(data.format === "photocell-local-1" && Array.isArray(data.pending) &&
    Array.isArray(data.conflicts) && Array.isArray(data.confirmed), "备份格式错误");
  const confirmed = new Map(data.confirmed.map(v => [keyOf(v.row), v]));
  Object.assign(state,{confirmed,seen:data.seen||[],cursor:data.cursor,pending:data.pending,conflicts:data.conflicts,selected:data.selected});
  project(state);
}
