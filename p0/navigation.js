(function(){
"use strict";
const routes=[
 ["/workshop","取片与焊接","M4 6l8-4 8 4-8 4zM3 11l9 5 9-5M3 16l9 5 9-5"],
 ["/testing","封装与测试","M2 12h5l3-8 4 16 3-8h5"],
 ["/manage","数据管理","M4 3v17h17M8 16v-4m5 4V6m5 10V9"],
 ["/settings","系统设置","M4 6h4m4 0h8M4 17h10m4 0h2M12 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0"]
];
const key="pc-home";
let landing="/manage";
try{
 const saved=localStorage.getItem(key);
 if(routes.some(([path])=>path===saved))landing=saved;
}catch{}
if(location.pathname==="/"){
 // 旧版实物收藏地址仍能打开原读数草稿。
 location.replace(new URLSearchParams(location.search).has("cell")?"/legacy"+location.search:landing);
 return;
}
const bar=document.createElement("div");
bar.id="pcBar";
bar.innerHTML=`<a href="/" class="pcBrand"><svg viewBox="0 0 36 30" aria-hidden="true"><path d="M0 27 14 3h7L7 27" fill="#88bfff"/><path d="M10 27 24 3h7L17 27" fill="#4486ff"/><path d="M20 27 34 3h2v9l-9 15" fill="#215bee"/></svg>光电池管理系统</a>
 <div role="navigation" aria-label="主导航">${routes.map(([path,label,d])=>`<a href="${path}" ${location.pathname===path?'aria-current="page"':""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>${label}</a>`).join("")}</div>
 <a class="pcEnv" href="/settings">${document.body.dataset.preview?"虚构预览":document.body.dataset.demo?"独立试用库":"共享库"}</a>`;
document.body.prepend(bar);
const home=document.getElementById("landing");
if(home){
 home.innerHTML=routes.map(([path,label])=>`<option value="${path}">${label}</option>`).join("");
 home.value=landing;
 home.onchange=()=>{
   try{localStorage.setItem(key,home.value);document.getElementById("savedHome").textContent="已保存，下次打开首页生效。";}
   catch{document.getElementById("savedHome").textContent="浏览器未能保存偏好。";}
 };
}
if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(()=>{});
})();
