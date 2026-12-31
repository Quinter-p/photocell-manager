// 页面、放大视图和图片导出共用同一坐标及图例布局。
"use strict";
function measurementPlot({series,title,xTitle,yTitle,rightTitle,category,file,wide}){
  series=series.filter(s=>s.points.length);
  if(!series.length)return "";
  const width=file?1024:wide?960:640, height=file?400:wide?244:226;
  const top=file?86:22, bottom=top+height;
  const left=85,right=width-(rightTitle?92:36);
  const xs=[...new Set(series.flatMap(s=>s.points.map(p=>p.x)))].sort((a,b)=>a-b);
  const values=side=>series.filter(s=>!!s.right===side).flatMap(s=>s.points.map(p=>p.y));
  const ticks=6;
  function scale(ys){
    const min=Math.min(...ys),max=Math.max(...ys);
    let d=(max-min||Math.max(Math.abs(min)*.12,.06))/(ticks-1);
    const exp=10**Math.floor(Math.log10(d));
    d=([1,1.2,1.5,2,2.5,3,4,5,6,8,10].find(v=>v*exp>=d)||10)*exp;
    const low=(Math.floor(min/d+1e-10)-(min===max?3:0))*d;
    return {pos:v=>bottom-height*(v-low)/(ticks*d),tick:i=>Number((low+i*d).toFixed(8))};
  }
  const main=scale(values(false)),secondary=rightTitle?scale(values(true)):null;
  const x=v=>xs.length===1?(left+right)/2:left+(right-left)*(category?xs.indexOf(v)/(xs.length-1):(v-xs[0])/(xs.at(-1)-xs[0]));
  const text=(a,b,str,size=14,anchor="middle",extra="")=>
    `<text x="${a}" y="${b}" text-anchor="${anchor}" font-size="${size}" ${extra}>${esc(str)}</text>`;
  const axis=(a,label)=>text(a,top+height/2,label,16,"middle",`transform="rotate(-90 ${a} ${top+height/2})"`);
  const grid=Array.from({length:ticks+1},(_,i)=>{
    const y=bottom-height*i/ticks;
    return `<path d="M${left} ${y}H${right}" stroke="#d8e0e4"/>`+
      text(left-11,y+5,main.tick(i),14,"end")+(secondary?text(right+10,y+5,secondary.tick(i),14,"start"):"");
  }).join("");
  const stride=Math.max(1,Math.ceil(xs.length*49/(right-left)));
  let last=-Infinity;
  const labels=xs.map((v,i)=>{
    const pos=x(v);
    if(i!==xs.length-1&&((category?i%stride:pos-last<49)||i&&right-pos<46))return "";
    last=pos;
    return text(pos,bottom+25,category?Math.round(v):Number(v.toFixed(5)));
  }).join("");
  const line=(x1,x2,y,ink)=>`<path d="M${x1} ${y}H${x2}" stroke="${ink}" stroke-width="3" stroke-linecap="round"/><circle cx="${(x1+x2)/2}" cy="${y}" r="4" fill="${ink}"/>`;
  // 用实际字体宽度换行，每行独立居中。
  const ctx=document.createElement("canvas").getContext("2d");
  ctx.font='15px "Microsoft YaHei", sans-serif';
  const rows=[];
  if(file||rightTitle){
    for(const s of series){
      const span=Math.min(width-36,Math.ceil(ctx.measureText(s.label).width)+76);
      if(!rows.length||rows.at(-1).size+span>width-24)rows.push({size:0,items:[]});
      rows.at(-1).items.push({...s,span});
      rows.at(-1).size+=span;
    }
  }
  const legend=rows.map(({size,items},i)=>{
    let a=(width-size)/2+14;
    const y=bottom+91+i*29;
    return items.map(s=>{
      const start=a;a+=s.span;
      return line(start,start+30,y,s.ink)+text(start+41,y+5,s.label,15,"start");
    }).join("");
  }).join("");
  const h=bottom+72+(rows.length?rows.length*29+18:0);
  const lines=series.map(s=>{
    const y=s.right?secondary.pos:main.pos,points=s.points.slice().sort((a,b)=>a.x-b.x);
    const poly=points.map(p=>x(p.x)+","+y(p.y)).join(" ");
    return `<polyline points="${poly}" fill="none" stroke="${s.ink}" stroke-width="${file?3.2:2.6}" stroke-linejoin="round"/>`+
      points.map(p=>`<circle data-i="${p.i}" data-n="${p.x}" cx="${x(p.x)}" cy="${y(p.y)}" r="${p.hot&&!file?6:4}" fill="${s.ink}" stroke="${p.hot&&!file?"#b6d8ff":"#fff"}" stroke-width="${p.hot&&!file?3:1}"><title>${esc(s.label+" · "+p.tip)}</title></circle>`).join("");
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" ${file?"":'id="plot" style="width:100%;height:auto"'} width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" font-family="Microsoft YaHei,sans-serif" fill="#435260">
    <rect width="100%" height="100%" fill="white"/>
    ${file?text(width/2,46,title,26,"middle",'font-weight="500"'):""}
    ${grid}${labels}${axis(24,yTitle)}${secondary?axis(width-20,rightTitle):""}
    ${text((left+right)/2,bottom+55,xTitle,16)}${lines}${legend}</svg>`;
}
