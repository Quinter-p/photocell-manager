// 供 PR 复核的临时内存库。全部读数均为合成示例，不读取本机数据库或工作簿。
import {fixture} from "./fixture.mjs";

export function curvePreview(){
  const file=fixture(),tray=file.tray,at=file.exported;
  const slots=["E4","E5","D3","D4","D5"];
  const calibration=Array.from({length:11},(_,i)=>({
    nominal:i+2,input:+(i+1.98).toFixed(2),drive:+(.36*(i+2)).toFixed(2)
  }));
  const powers=calibration.map(p=>p.nominal);
  const values={"激光器编号":"模拟设备","波长 (nm)":"1550"};
  const item={id:"sim",kind:"laser",name:"虚构标定",condition:"",rev:1,values,calibration,powers};
  const laser={...values,"标定表":calibration,"预设档位":powers,"标定版本":"虚构标定 · r1",template:"sim:1"};
  const operations=[{id:"preset",rows:[{kind:"template",id:item.id,item,at}]}];
  function addTest(cell,mode,fields,points){
    const id=cell+"-"+mode,regular=mode==="regular";
    const header={id,cell,stage:"assembled",visit:1,laser,at,note:"虚构示例，仅供试用",
      ...(regular?{kind:"test",levels:powers}:{kind:"curve",mode,power:10,fixed:{drive:3.6,input:9.98}}),...fields};
    const rows=points.map((p,i)=>({...p,id:id+"."+(i+1),no:i+1,kind:regular?"point":"sample",test:id,at}));
    const versions=Object.fromEntries(rows.map(p=>[p.id,id]));
    operations.push({id,versions,rows:[header,...rows,{kind:regular?"finish":"curveEnd",id,at}]});
  }
  for(let i=2;i<=5;i++){
    const entry=structuredClone(tray.items[0]),material=i===4?"Cer":"Al",id="sample"+i;
    tray.allocations.push({...tray.allocations[0],id:"b"+i,serial:i,material});
    Object.assign(entry,{id:"1-0"+i,n:i,pos:slots[i-1],dieId:"die"+i});
    Object.assign(entry.trace,{id:entry.dieId,allocation:"b"+i});
    Object.assign(entry.trace.cell,{id,code:"PC-2612-01-"+material+"-00"+i,allocation:"b"+i,
      board:{"基板型号":i===4?"陶瓷基板":"铝基板"}});
    tray.items.push(entry);
  }
  // 留 005 供验证从未测状态开始录入。
  for(const [i,{trace:x}] of tray.items.slice(0,4).entries()){
    x.assembly={at,cooler:{"散热结构型号":"模拟外壳 "+(i+1)}};
    const cell=x.cell.id;
    const efficiency=[29.4,32.8,35.2,36.6,37.4,37.8,38.1,37.8,37.2,36.4,35.4];
    addTest(cell,"regular",{},calibration.map((p,j)=>({...p,
      output:+(p.input*(efficiency[j]+[0,-1.4,1.8,.75][i]-.02*i*j)/100).toFixed(3),
      vmpp:j%5===0?5.1:null})));
    addTest(cell,"iv",{start:6.5,step:.1},Array.from({length:66},(_,j)=>{
      const voltage=(65-j)/10;
      return {voltage,current:+((.76+i*.016)*(1-(voltage/6.5)**10)).toFixed(4)};
    }));
    addTest(cell,"stability",{dual:false},[0,1,2,3,4,5,7,10,15,20,25,30,35,40,45,50].map(time=>{
      const heat=1-Math.exp(-time/12);
      return {time,temp:+(24+(6+i)*heat).toFixed(1),sampledAt:Date.parse(at)+60000*time,
        output:+(3.86-.09*heat+i*.02).toFixed(3)};
    }));
  }
  return {file,operations};
}
