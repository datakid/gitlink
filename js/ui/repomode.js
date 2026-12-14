import {Net} from "../net.js";
import {State} from "../state.js";
import {els} from "./dom.js";
import {setMode} from "./rail.js";
import {avatarUrl,esc,fmt,safeUrl,toast,hideBanner,icon} from "../util.js";
import {fetchRepoInfo,fetchRepoPage,fmtDay} from "../repo.js";

const TABS=[["stargazers","Stargazers"],["watchers","Watchers"],["forks","Forks"],["contributors","Contributors"]];
const ROW_CAP=1000;
const RESERVE=8;
let R=null;
let ctl=null;
let wired=false;

function newList(){return{items:[],seen:new Set(),page:0,done:false,loading:false}}

function totalFor(kind){
  if(!R.info)return null;
  if(kind==="stargazers")return R.info.stars;
  if(kind==="watchers")return R.info.watchers;
  if(kind==="forks")return R.info.forks;
  return null;
}

function circleSet(kind){
  const S=State.S;
  if(!S.login)return null;
  const src=kind==="mutual"?S.mutual:kind==="followers"?S.followers:S.following;
  if(!src||!src.length)return null;
  return new Set(src.map(u=>u.login.toLowerCase()));
}

function visibleItems(){
  const L=R.lists[R.tab];
  const q=R.filter.trim().toLowerCase();
  let base=L.items;
  let set=null;
  if(R.circle==="missing"){
    const starred=new Set(R.lists.stargazers.items.map(u=>u.login.toLowerCase()));
    base=State.S.followers.filter(u=>!starred.has(u.login.toLowerCase())).map(u=>({login:u.login,id:u.id,type:u.type,avatar_url:u.avatar_url,note:""}));
  }else if(R.circle==="nonfollowers"){
    const f=circleSet("followers");
    base=f?L.items.filter(u=>!f.has(u.login.toLowerCase())):[];
  }else if(R.circle!=="all"){
    set=circleSet(R.circle);
  }
  return base.filter(u=>{
    if(set&&!set.has(u.login.toLowerCase()))return false;
    if(q&&!(u.login.toLowerCase().includes(q)||(u.note||"").toLowerCase().includes(q)))return false;
    return true;
  });
}

export function leaveRepo(){
  ctl?.abort();
  ctl=null;
  R=null;
  els.repoView.replaceChildren();
}

export async function openRepo({owner,name}){
  hideBanner();
  leaveRepo();
  ctl=new AbortController();
  const mine=R={owner,name,info:null,tab:"stargazers",filter:"",circle:"all",error:null,lists:{stargazers:newList(),watchers:newList(),forks:newList(),contributors:newList()}};
  setMode("repo");
  els.input.value=`${owner}/${name}`;
  window.scrollTo({top:0,behavior:'instant'});
  history.replaceState(null,"",location.pathname+location.search+"#r="+encodeURIComponent(owner)+"/"+encodeURIComponent(name));
  document.title=`${owner}/${name} \u2014 gitlink`;
  wire();
  renderFrame();
  try{
    mine.info=await fetchRepoInfo(owner,name,ctl.signal);
  }catch(e){
    if(e.name==="AbortError"||R!==mine)return;
    mine.error=e.status===404?"That repository doesn't exist or isn't public.":e.message;
    renderFrame();
    return;
  }
  if(R!==mine)return;
  renderFrame();
  load(mine.tab,{});
}

async function load(kind,{all=false}){
  const mine=R;
  const L=mine.lists[kind];
  if(!L||L.loading||L.done)return;
  L.loading=true;
  renderBody();
  try{
    do{
      const res=await fetchRepoPage(mine.owner,mine.name,kind,L.page+1,ctl.signal);
      if(R!==mine)return;
      L.page+=1;
      for(const user of res.items){
        if(L.seen.has(user.id))continue;
        L.seen.add(user.id);
        L.items.push(user);
      }
      if(!res.hasNext||!res.items.length)L.done=true;
      if(all&&L.page%5===0&&mine.tab===kind)renderBody();
    }while(all&&!L.done&&Net.budget.core.remaining>RESERVE);
  }catch(e){
    if(e.name!=="AbortError"&&R===mine)toast(e.message,"warn");
  }finally{
    L.loading=false;
    if(R===mine)renderBody();
  }
}

function renderFrame(){
  if(!R)return;
  if(R.error){
    els.repoView.innerHTML=`<div class="rv-empty"><strong>${esc(R.owner)}/${esc(R.name)}</strong><br>${esc(R.error)}</div>`;
    return;
  }
  const i=R.info;
  const head=i?`<div class="rv-head"><img class="rv-av" src="${esc(avatarUrl({avatar_url:i.avatar},112))}" alt="" width="56" height="56">
    <div><h2 class="rv-title"><a href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener noreferrer"><span>${esc(i.owner)}/</span>${esc(i.name)}</a></h2>
    ${i.desc?`<p class="rv-desc">${esc(i.desc)}</p>`:""}
    <div class="rv-stats"><span>${icon('star')}<b>${fmt(i.stars)}</b>stars</span><span title="People watching the repo (subscribers). GitHub's watchers_count field is actually stars.">${icon('eye')}<b>${fmt(i.watchers)}</b>watchers</span><span>${icon('fork')}<b>${fmt(i.forks)}</b>forks</span><span>${icon('alert')}<b>${fmt(i.issues)}</b>open issues</span>${i.lang?`<span>${esc(i.lang)}</span>`:""}${i.archived?"<span>archived</span>":""}</div></div></div>`
    :`<div class="rv-head"><div><h2 class="rv-title"><span>${esc(R.owner)}/</span>${esc(R.name)}</h2><p class="rv-desc">Loading\u2026</p></div></div>`;
  els.repoView.innerHTML=`${head}
    <div class="rv-tabs" role="tablist" id="rvTabs"></div>
    <div class="rv-controls"><input id="rvFilter" type="text" placeholder="Filter" aria-label="Filter results" autocomplete="off" spellcheck="false" value="${esc(R.filter)}"><div class="rv-chips" id="rvChips"></div></div>
    <div class="rv-meta" id="rvMeta"></div>
    <div class="rv-chart" id="rvChart"></div>
    <div class="rv-list" id="rvList"></div>
    <div class="rv-more" id="rvMore"></div>`;
  renderBody();
}

function renderBody(){
  if(!R||R.error||!$("rvList"))return;
  const kind=R.tab;
  const L=R.lists[kind];
  const total=totalFor(kind);
  $("rvTabs").innerHTML=TABS.map(([k,label])=>{
    const t=totalFor(k);
    const n=t!=null?t:(R.lists[k].done?R.lists[k].items.length:null);
    return `<button class="rv-tab" role="tab" type="button" data-rv-tab="${k}" aria-selected="${k===kind}">${label}<span class="n">${n==null?"\u2013":fmt(n)}</span></button>`;
  }).join("");

  const circles=[["all","Everyone"],["mutual","Mutuals"],["followers","Followers"],["following","Following"]].filter(([k])=>k==="all"||circleSet(k));
  if(circleSet("followers")){
    circles.push(["nonfollowers","Not following you"]);
    if(kind==="stargazers"&&L.done)circles.push(["missing","Followers who haven't starred"]);
  }
  if(!circles.some(([k])=>k===R.circle))R.circle="all";
  $("rvChips").innerHTML=circles.length>1?`<span>In @${esc(State.S.login)}'s graph:</span>`+circles.map(([k,label])=>`<button class="rv-chip" type="button" data-rv-circle="${k}" aria-pressed="${R.circle===k}">${label}</button>`).join(""):"";

  const rows=visibleItems();
  const filtered=R.filter.trim()||R.circle!=="all";
  let meta="";
  if(L.items.length){
    meta=filtered?`${fmt(rows.length)} of ${fmt(L.items.length)} loaded`:`${fmt(L.items.length)} loaded`;
    if(R.circle!=="all"&&R.circle!=="missing")meta+=` \u00b7 ${fmt(rows.length)} ${({mutual:"in your mutuals",followers:"among your followers",following:"among people you follow",nonfollowers:"who don't follow you"})[R.circle]}`;
  }
  if(R.circle==="missing")meta=`${fmt(rows.length)} of your ${fmt(State.S.followers.length)} followers haven't starred this`;
  $("rvMeta").textContent=meta;

  renderChart(kind,L);

  if(!rows.length){
    $("rvList").innerHTML=L.loading?`<div class="rv-empty">Loading\u2026</div>`:`<div class="rv-empty">${L.items.length?"Nothing matches this filter.":(L.done?"Nobody here yet.":"")}</div>`;
  }else{
    $("rvList").innerHTML=rows.slice(0,ROW_CAP).map(u=>{
      const href=u.href||`https://github.com/${encodeURIComponent(u.login)}`;
      return `<a class="rrow" href="${esc(safeUrl(href))}" target="_blank" rel="noopener noreferrer"><img src="${esc(avatarUrl(u,64))}" alt="" width="32" height="32" loading="lazy"><span class="rl">@${esc(u.login)}</span>${u.type==="Organization"?`<span class="rn">org</span>`:""}<span class="rn">${esc(u.note||"")}</span></a>`;
    }).join("")+(rows.length>ROW_CAP?`<div class="rv-empty">Showing the first ${fmt(ROW_CAP)} matches \u2014 narrow with the filter.</div>`:"");
  }

  const remainingItems=total!=null?Math.max(0,total-L.items.length):null;
  const pagesLeft=remainingItems!=null?Math.ceil(remainingItems/100):null;
  const spare=Math.max(0,Net.budget.core.remaining-RESERVE);
  let more="";
  if(L.loading)more=`<span>Loading\u2026</span>`;
  else if(!L.done){
    more=`<span>${L.items.length?`Showing ${fmt(L.items.length)}${total!=null?` of ${fmt(total)}`:""}`:"Not loaded yet"}</span><button type="button" data-rv-more="1">${L.items.length?"Load 100 more":"Load first 100"}</button>`;
    if(pagesLeft&&pagesLeft>1)more+=pagesLeft<=spare?`<button type="button" data-rv-more="all">Load all (${fmt(pagesLeft)} requests)</button>`:`<button type="button" disabled title="Not enough requests left this hour">Load all (${fmt(pagesLeft)} requests, ${fmt(spare)} available)</button>`;
  }else if(total!=null&&L.items.length<total){
    more=`<span>GitHub listed ${fmt(L.items.length)} of ${fmt(total)}; it doesn't return the rest.</span>`;
  }else if(L.items.length){
    more=`<span>All ${fmt(L.items.length)} loaded.</span>`;
  }
  $("rvMore").innerHTML=more;
}

function renderChart(kind,L){
  const box=$("rvChart");
  const key=`${kind}-${L.page}-${L.done}`;
  if(box.dataset.series===key)return;
  box.dataset.series=key;
  const pts=kind==="stargazers"?L.items.filter(u=>u.t).slice().sort((x,y)=>new Date(x.t)-new Date(y.t)):[];
  if(pts.length<2){box.innerHTML="";return}
  const t0=new Date(pts[0].t).getTime(),t1=new Date(pts[pts.length-1].t).getTime();
  const span=Math.max(1,t1-t0);
  const step=Math.max(1,Math.floor(pts.length/120));
  const coords=[];
  for(let i=0;i<pts.length;i+=step)coords.push([i,pts[i]]);
  if(coords[coords.length-1][0]!==pts.length-1)coords.push([pts.length-1,pts[pts.length-1]]);
  const d=coords.map(([i,u],k)=>`${k?"L":"M"}${((new Date(u.t).getTime()-t0)/span*600).toFixed(1)} ${(76-(i+1)/pts.length*72).toFixed(1)}`).join("");
  box.innerHTML=`<svg viewBox="0 0 600 80" preserveAspectRatio="none" role="img" aria-label="Cumulative stars over time"><defs><linearGradient id="skyfill" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".23"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".02"/></linearGradient></defs><path d="${d} L600 80 H0 Z" style="fill:url(#skyfill);stroke:none"/><path d="${d}"/></svg><div class="rv-cap"><span>${esc(fmtDay(pts[0].t))}</span><span>${fmt(pts.length)} stars${L.done?"":" loaded so far"}</span><span>${esc(fmtDay(pts[pts.length-1].t))}</span></div>`;
}

function $(id){return document.getElementById(id)}

function wire(){
  if(wired)return;
  wired=true;
  els.repoView.addEventListener("click",e=>{
    if(!R)return;
    const tab=e.target.closest("[data-rv-tab]");
    if(tab){
      R.tab=tab.dataset.rvTab;
      renderBody();
      if(R.info&&!R.lists[R.tab].items.length)load(R.tab,{});
      return;
    }
    const chip=e.target.closest("[data-rv-circle]");
    if(chip){R.circle=chip.dataset.rvCircle;renderBody();return}
    const more=e.target.closest("[data-rv-more]");
    if(R.info&&more&&!more.disabled)load(R.tab,{all:more.dataset.rvMore==="all"});
  });
  els.repoView.addEventListener("input",e=>{
    if(e.target.id==="rvFilter"&&R){R.filter=e.target.value;renderBody()}
  });
}
