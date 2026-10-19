export const Planner = (function(){
  const RESERVE = 9;
  function pages(n){return n>0?Math.ceil(n/100):0}

  const NAMES = {
    cached:"Already cached",
    trivial:"Trivial (one side is empty)",
    full:"Full enumeration",
    probeFollowing:"Probe via following",
    probeFollowers:"Probe via followers",
    browse:"Browse only"
  };
  const EXACT_VIEWS = {mutual:"exact",followers:"exact",following:"exact",notReturned:"exact",fans:"exact"};

  function trivialViews(F,G){
    if(F===0&&G===0)return Object.assign({},EXACT_VIEWS);
    if(G===0)return {mutual:"exact",following:"exact",notReturned:"exact",followers:"countOnly",fans:"countOnly"};
    return {mutual:"exact",followers:"exact",fans:"exact",following:"countOnly",notReturned:"countOnly"};
  }
  function viewsFor(id,F,G){
    if(id==="trivial")return trivialViews(F,G);
    if(id==="cached"||id==="full")return Object.assign({},EXACT_VIEWS);
    if(id==="probeFollowing")return {mutual:"exact",following:"exact",notReturned:"exact",followers:"countOnly",fans:"countOnly"};
    if(id==="probeFollowers")return {mutual:"exact",followers:"exact",fans:"exact",following:"countOnly",notReturned:"countOnly"};
    return {mutual:"countOnly",followers:"countOnly",following:"countOnly",notReturned:"countOnly",fans:"countOnly"};
  }

  function choose({followers:F,following:G,budgetRemaining,reserve=RESERVE,cachedComplete=false}){
    const PF=pages(F), PG=pages(G);
    const budget=Math.max(0,budgetRemaining-reserve);
    const candidates=[];
    if(cachedComplete)candidates.push({id:"cached",cost:0});
    if(F===0||G===0)candidates.push({id:"trivial",cost:0});
    candidates.push({id:"full",cost:PF+PG});
    if(G>0)candidates.push({id:"probeFollowing",cost:PG+G});
    if(F>0)candidates.push({id:"probeFollowers",cost:PF+F});
    const affordable=candidates.filter(c=>c.cost<=budget);
    let picked;
    if(affordable.length){
      affordable.sort((a,b)=>a.cost-b.cost);
      picked=affordable[0];
    }else{
      picked={id:"browse",cost:Math.min(1,Math.max(0,budgetRemaining))};
    }
    return Object.assign({name:NAMES[picked.id],views:viewsFor(picked.id,F,G),pagesFollowers:PF,pagesFollowing:PG,budgetConsideredAfterReserve:budget},picked);
  }

  return {choose,pages,viewsFor,RESERVE,NAMES};
})();
