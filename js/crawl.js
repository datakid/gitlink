export async function crawl({start=0,max=Infinity,width=6,expected=()=>0,room=()=>Infinity,fetchPage,onPage,onWave}){
  let page=start;
  const stop=start+max;
  for(;;){
    const space=room();
    if(space<1)return{page,ended:false};
    const size=Math.max(1,Math.min(width,expected()-page,space,stop-page));
    const wave=await Promise.allSettled(Array.from({length:size},(_,i)=>fetchPage(page+i+1)));
    let failure=null,ended=false;
    for(const r of wave){
      if(r.status==="rejected"){failure=r.reason;break}
      page+=1;
      ended=!!onPage(r.value,page);
      if(ended)break;
    }
    if(onWave)await onWave(page,ended);
    if(failure)throw failure;
    if(ended||page>=stop)return{page,ended};
  }
}
