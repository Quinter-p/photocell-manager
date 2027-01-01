// 稳定性测试共用的分钟轴。位置取原始经过时间，只有刻度选择与文字显示需要舍入。
"use strict";
function linearFraction(value,start,end){
  return start===end ? 0.5 : (value-start)/(end-start);
}

function minuteTicks(start,end){
  if(start===end)return [start];
  // 取 1、2、5 的十进制倍数，整段最多 6 个间隔。短时测试允许小数分钟。
  const target=(end-start)/6;
  const unit=10**Math.floor(Math.log10(target));
  const step=[1,2,5,10].map(n=>n*unit).find(n=>n>=target);
  const first=Math.ceil(start/step-1e-10);
  const ticks=[];
  for(let i=0;i<=6;i++){
    const v=Number(((first+i)*step).toPrecision(12));
    if(v>end)break;
    if(v>=start&&v!==ticks.at(-1))ticks.push(v);
  }
  return ticks.length?ticks:[start,end];
}

// 计时器的毫秒换算可能产生循环小数，保留到十万分之一分钟。
function minuteLabel(value){
  return Number(value.toFixed(5));
}
