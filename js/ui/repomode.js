import {Net} from "../net.js";
import {State} from "../state.js";
import {els} from "./dom.js";
import {setMode} from "./rail.js";
import {$,avatarUrl,esc,fmt,safeUrl,toast,hideBanner,icon} from "../util.js";
import {fetchAccountInfo,fetchRepoInfo,fetchPage,fmtDay} from "../repo.js";
import {crawl} from "../crawl.js";
import {FORMATS,copyLines,download,toCsv,toLines,toRecord,urlOf} from "../bulk.js";

const TABS={
  repo:[["stargazers","Stargazers"],["watchers","Watchers"],["forks","Forks"],["contributors","Contributors"],["commits","Commits"],["issues","Issues & PRs"],["releases","Releases"],["files","Files"]],
  account:[["repos","Repositories"],["starred","Starred"],["gists","Gists"]]
};
const PEOPLE=new Set(["stargazers","watchers","forks","contributors"]);
const TOTALS={stargazers:"stars",watchers:"watchers",forks:"forks",repos:"repos",gists:"gists"};
const RANGES=[[0,"All time"],[30,"30 days"],[90,"90 days"],[365,"1 year"]];
const ROW_ICON={files:"book",commits:"commit",issues:"alert",releases:"tag",gists:"book"};
const ROW_CAP=1000;
const RESERVE=8;
let R=null;
let ctl=null;
let wired=false;

function newList(){return{items:[],seen:new Set(),page:0,last:0,done:false,loading:false,sel:new Set(),anchor:null,ctl:null}}

function totalFor(kind){
  const v=R.info&&TOTALS[kind]?R.info[TOTALS[kind]]:null;
  return v==null?null:v;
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
  const words=R.filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let base=L.items;
  let set=null;
  if(R.circle==="missing"){
    const starred=new Set(L.items.map(u=>u.login.toLowerCase()));
    base=State.S.followers.filter(u=>!starred.has(u.login.toLowerCase())).map(u=>({login:u.login,id:u.id,type:u.type,avatar_url:u.avatar_url,note:""}));
  }else if(R.circle==="nonfollowers"){
    const f=circleSet("followers");
    base=f?L.items.filter(u=>!f.has(u.login.toLowerCase())):[];
  }else if(R.circle!=="all"){
    set=circleSet(R.circle);
  }
  if(!set&&!words.length)return base;
  return base.filter(u=>{
    if(set&&!set.has(u.login.toLowerCase()))return false;
    if(!words.length)return true;
    const hay=`${u.login||""} ${u.title||""} ${u.note||""} ${u.sha||""} ${(u.labels||[]).join(" ")}`.toLowerCase();
    return words.every(w=>hay.includes(w));
  });
}

function chosen(){
  const L=R.lists[R.tab];
  if(!L.sel.size)return R.rows;
  return (R.circle==="missing"?R.rows:L.items).filter(u=>L.sel.has(u.id));
}

export function leaveRepo(){
  ctl?.abort();
  ctl=null;
  if(R)for(const L of Object.values(R.lists))L.ctl?.abort();
  R=null;
  els.repoView.replaceChildren();
}

function syncUrl(){
  const e=encodeURIComponent;
  const first=TABS[R.scope][0][0];
  const h=R.scope==="repo"?`#r=${e(R.owner)}/${e(R.name)}`:`#a=${e(R.owner)}`;
  history.replaceState(null,"",location.pathname+location.search+h+(R.tab===first?"":"&t="+R.tab));
}

async function open(scope,owner,name,tab,getInfo){
  hideBanner();
  leaveRepo();
  ctl=new AbortController();
  const tabs=TABS[scope].map(t=>t[0]);
  const mine=R={scope,owner,name,info:null,tab:tabs.includes(tab)?tab:tabs[0],filter:"",circle:"all",days:0,menu:false,rows:[],error:null,lists:Object.fromEntries(tabs.map(k=>[k,newList()]))};
  const label=name?`${owner}/${name}`:owner;
  setMode("repo");
  els.input.value=label;
  window.scrollTo({top:0,behavior:'instant'});
  syncUrl();
  document.title=`${label} \u2014 gitlink`;
  wire();
  renderFrame();
  try{
    mine.info=await getInfo(ctl.signal);
  }catch(e){
    if(e.name==="AbortError"||R!==mine)return;
    mine.error=e.status===404&&name?"That repository doesn't exist or isn't public.":e.message;
    renderFrame();
    return;
  }
  if(R!==mine)return;
  renderFrame();
  load(mine.tab);
}

export function openRepo({owner,name,tab}){
  return open("repo",owner,name,tab,s=>fetchRepoInfo(owner,name,s));
}

export function openAccount({login,tab}){
  return open("account",login,"",tab,s=>fetchAccountInfo(login,s));
}

async function load(kind,{all=false}={}){
  const mine=R;
  const L=mine.lists[kind];
  if(!L||L.loading||L.done)return;
  const ctx=mine.scope==="account"?{login:mine.info.owner}:{owner:mine.info.owner,name:mine.info.name,branch:mine.info.branch,since:L.since};
  L.loading=true;
  L.ctl=new AbortController();
  renderBody();
  try{
    await crawl({
      start:L.page,
      max:all?Infinity:1,
      expected:()=>L.last,
      room:()=>all?Net.budget.core.remaining-RESERVE:1,
      fetchPage:p=>fetchPage(kind,ctx,p,L.ctl.signal),
      onPage(res,p){
        L.page=p;
        if(res.last)L.last=res.last;
        if(res.truncated)L.truncated=true;
        for(const x of res.items){
          if(L.seen.has(x.id))continue;
          L.seen.add(x.id);
          L.items.push(x);
        }
        L.done=!res.hasNext;
        return L.done;
      },
      onWave(){if(R===mine&&mine.tab===kind)renderBody()}
    });
  }catch(e){
    if(e.status===409||e.status===422)L.done=true;
    else if(e.name!=="AbortError"&&R===mine)toast(e.status===404?"GitHub has nothing public to list here.":e.message,"warn");
  }finally{
    L.loading=false;
    if(R===mine)renderBody();
  }
}

function renderFrame(){
  if(!R)return;
  const label=R.name?`${esc(R.owner)}/${esc(R.name)}`:`@${esc(R.owner)}`;
  if(R.error){
    els.repoView.innerHTML=`<div class="rv-empty"><strong>${label}</strong><br>${esc(R.error)}</div>`;
    return;
  }
  const i=R.info;
  const repo=R.scope==="repo";
  let head=`<div class="rv-head"><div><h2 class="rv-title">${label}</h2><p class="rv-desc">Loading\u2026</p></div></div>`;
  if(i){
    const title=repo?`<span>${esc(i.owner)}/</span>${esc(i.name)}`:`<span>@</span>${esc(i.owner)}`;
    const stats=repo?`<span>${icon('star')}<b>${fmt(i.stars)}</b>stars</span><span title="People watching the repo (subscribers). GitHub's watchers_count field is actually stars.">${icon('eye')}<b>${fmt(i.watchers)}</b>watchers</span><span>${icon('fork')}<b>${fmt(i.forks)}</b>forks</span><span title="GitHub counts open pull requests here too">${icon('alert')}<b>${fmt(i.issues)}</b>open issues</span>${i.lang?`<span>${esc(i.lang)}</span>`:""}${i.archived?"<span>archived</span>":""}`
      :`<span>${icon('book')}<b>${fmt(i.repos)}</b>repositories</span><span>${icon('users')}<b>${fmt(i.followers)}</b>followers</span>`;
    head=`<div class="rv-head"><img class="rv-av" src="${esc(avatarUrl({avatar_url:i.avatar},112))}" alt="" width="56" height="56">
      <div><h2 class="rv-title"><a href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener noreferrer">${title}</a></h2>
      ${i.desc?`<p class="rv-desc">${esc(i.desc)}</p>`:""}
      <div class="rv-stats">${stats}</div>
      <div class="rv-jump">${repo?`<button class="rv-chip" type="button" data-rv-account>All repos by @${esc(i.owner)}</button>`:""}<button class="rv-chip" type="button" data-rv-graph>Follow graph of @${esc(i.owner)}</button></div></div></div>`;
  }
  els.repoView.innerHTML=`${head}
    <div class="rv-tabs" role="tablist" id="rvTabs"></div>
    <div class="rv-controls"><input id="rvFilter" type="text" placeholder="Filter" aria-label="Filter results" autocomplete="off" spellcheck="false" value="${esc(R.filter)}"><div class="rv-chips" id="rvChips"></div><div class="rv-act" id="rvAct"></div></div>
    <div class="rv-meta" id="rvMeta"></div>
    <div class="rv-chart" id="rvChart"></div>
    <div class="rv-list" id="rvList"></div>
    <div class="rv-more" id="rvMore"></div>`;
  renderBody();
}

function renderChips(kind,L){
  if(kind==="commits"){
    $("rvChips").innerHTML=RANGES.map(([d,label])=>`<button class="rv-chip" type="button" data-rv-range="${d}" aria-pressed="${R.days===d}">${label}</button>`).join("");
    R.circle="all";
    return;
  }
  const circles=PEOPLE.has(kind)?[["all","Everyone"],["mutual","Mutuals"],["followers","Followers"],["following","Following"]].filter(([k])=>k==="all"||circleSet(k)):[];
  if(circles.length&&circleSet("followers")){
    circles.push(["nonfollowers","Not following you"]);
    if(kind==="stargazers"&&L.done)circles.push(["missing","Followers who haven't starred"]);
  }
  if(!circles.some(([k])=>k===R.circle))R.circle="all";
  $("rvChips").innerHTML=circles.length>1?`<span>In @${esc(State.S.login)}'s graph:</span>`+circles.map(([k,label])=>`<button class="rv-chip" type="button" data-rv-circle="${k}" aria-pressed="${R.circle===k}">${label}</button>`).join(""):"";
}

function renderActions(){
  const L=R.lists[R.tab];
  const n=chosen().length;
  if(!n)R.menu=false;
  const every=R.rows.length>0&&R.rows.every(u=>L.sel.has(u.id));
  const html=n?`<label class="rv-all"><input type="checkbox" data-rv-all${every?" checked":""}>${L.sel.size?`${fmt(L.sel.size)} selected`:"Select all"}</label>
    <div class="dd${R.menu?" open":""}"><button class="dd-btn" type="button" data-rv-fmt="url" title="Copy URLs (C)">${icon("copy","ic-s")}<span>Copy ${fmt(n)} ${n===1?"URL":"URLs"}</span></button><button class="dd-btn" type="button" data-rv-menu aria-haspopup="menu" aria-expanded="${R.menu}" aria-label="More copy and export formats">${icon("chev","ic-s dd-chev")}</button>
    ${R.menu?`<div class="dd-menu" role="menu">${FORMATS[R.tab].map(([id,label])=>`<button class="dd-opt" role="menuitem" type="button" data-rv-fmt="${id}"><span>${esc(label)}</span></button>`).join("")}<button class="dd-opt" role="menuitem" type="button" data-rv-fmt="csv"><span>Download CSV</span></button><button class="dd-opt" role="menuitem" type="button" data-rv-fmt="json"><span>Download JSON</span></button></div>`:""}</div>`:"";
  const box=$("rvAct");
  if(R.actHtml===html&&box.childElementCount)return;
  R.actHtml=html;
  box.innerHTML=html;
}

function rowHtml(u,kind,sel){
  const av=avatarUrl(u,64);
  const name=u.title||"@"+u.login;
  return `<div class="rpick"><input type="checkbox" data-rv-pick="${esc(u.id)}" aria-label="Select ${esc(name)}"${sel.has(u.id)?" checked":""}><a class="rrow${u.title?" wide":""}" href="${esc(safeUrl(urlOf(u)))}" target="_blank" rel="noopener noreferrer">${av?`<img src="${esc(av)}" alt="" width="32" height="32" loading="lazy">`:`<span class="ri">${icon(ROW_ICON[kind]||"user")}</span>`}<span class="rl" title="${esc(name)}">${esc(name)}</span>${u.type==="Organization"?`<span class="rn">org</span>`:""}<span class="rn">${esc(u.note||"")}</span></a></div>`;
}

function renderBody(){
  if(!R||R.error||!$("rvList"))return;
  const kind=R.tab;
  const L=R.lists[kind];
  const total=totalFor(kind);
  $("rvTabs").innerHTML=TABS[R.scope].map(([k,label])=>{
    const t=totalFor(k);
    const n=t!=null?t:(R.lists[k].done?R.lists[k].items.length:null);
    return `<button class="rv-tab" role="tab" type="button" data-rv-tab="${k}" aria-selected="${k===kind}">${esc(label)}<span class="n">${n==null?"\u2013":fmt(n)}</span></button>`;
  }).join("");
  renderChips(kind,L);

  const rows=R.rows=visibleItems();
  let meta="";
  if(L.items.length){
    meta=R.filter.trim()||R.circle!=="all"?`${fmt(rows.length)} of ${fmt(L.items.length)} loaded`:`${fmt(L.items.length)} loaded`;
    if(R.circle!=="all"&&R.circle!=="missing")meta+=` \u00b7 ${fmt(rows.length)} ${({mutual:"in your mutuals",followers:"among your followers",following:"among people you follow",nonfollowers:"who don't follow you"})[R.circle]}`;
  }
  if(R.circle==="missing")meta=`${fmt(rows.length)} of your ${fmt(State.S.followers.length)} followers haven't starred this`;
  if(L.truncated)meta+=" \u00b7 GitHub cut this file list short because the repository is very large";
  $("rvMeta").textContent=meta;
  renderActions();
  renderChart(kind,L);

  if(!rows.length){
    $("rvList").innerHTML=`<div class="rv-empty">${L.loading||!R.info?"Loading\u2026":L.items.length?"Nothing matches this filter.":L.done?"Nothing here yet.":""}</div>`;
  }else{
    $("rvList").innerHTML=rows.slice(0,ROW_CAP).map(u=>rowHtml(u,kind,L.sel)).join("")+(rows.length>ROW_CAP?`<div class="rv-empty">Showing the first ${fmt(ROW_CAP)} matches. Copy and export still include all ${fmt(rows.length)}.</div>`:"");
  }

  const pagesLeft=L.last?Math.max(0,L.last-L.page):total!=null?Math.ceil(Math.max(0,total-L.items.length)/100):0;
  const spare=Math.max(0,Net.budget.core.remaining-RESERVE);
  let more="";
  if(L.loading)more=`<span>Loading\u2026 ${L.items.length?fmt(L.items.length)+" so far":""}${L.last>1?` \u00b7 page ${fmt(L.page)} of ${fmt(L.last)}`:""}</span><button type="button" data-rv-stop>Stop</button>`;
  else if(!L.done){
    more=`<span>${L.items.length?`Showing ${fmt(L.items.length)}${total!=null?` of ${fmt(total)}`:""}`:"Not loaded yet"}</span><button type="button" data-rv-more="1">${L.items.length?"Load 100 more":"Load first 100"}</button>`;
    if(pagesLeft>1){
      const run=Math.min(pagesLeft,spare);
      more+=run>1?`<button type="button" data-rv-more="all">${run===pagesLeft?"Load all":"Load as many as possible"} (${fmt(run)} requests)</button>`:`<button type="button" disabled title="Not enough requests left this hour">Load all (${fmt(pagesLeft)} requests, ${fmt(spare)} available)</button>`;
    }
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

export function bulkCopy(id="url"){
  if(!R||!R.info)return;
  const kind=R.tab;
  const rows=chosen();
  if(!rows.length){toast("Nothing to copy","warn");return}
  const name=`gitlink-${R.owner}${R.name?"-"+R.name:""}-${kind}`;
  if(id==="csv")download("\uFEFF"+toCsv(rows.map(u=>toRecord(kind,u))),"text/csv;charset=utf-8",name+".csv");
  else if(id==="json")download(JSON.stringify(rows.map(u=>toRecord(kind,u)),null,2),"application/json",name+".json");
  else copyLines(toLines(kind,id,rows),FORMATS[kind].find(f=>f[0]===id)[1]);
}

export function repoTab(i){
  const t=R&&TABS[R.scope][i];
  if(t)showTab(t[0]);
}

export function closeRepoMenu(){
  if(!R||!R.menu)return false;
  R.menu=false;
  renderActions();
  els.repoView.querySelector("[data-rv-menu]")?.focus();
  return true;
}

function showTab(kind){
  R.tab=kind;
  R.menu=false;
  syncUrl();
  renderBody();
  if(R.info&&!R.lists[kind].items.length)load(kind);
}

function pick(box,shift){
  const L=R.lists[R.tab];
  const i=R.rows.findIndex(u=>String(u.id)===box.dataset.rvPick);
  if(i<0)return;
  const from=shift&&L.anchor!=null?R.rows.findIndex(u=>u.id===L.anchor):i;
  const [a,b]=from<0?[i,i]:[Math.min(from,i),Math.max(from,i)];
  for(let k=a;k<=b;k++)L.sel[box.checked?"add":"delete"](R.rows[k].id);
  L.anchor=R.rows[i].id;
  syncPicks();
}

function syncPicks(){
  const sel=R.lists[R.tab].sel;
  els.repoView.querySelectorAll("[data-rv-pick]").forEach((b,i)=>{b.checked=sel.has(R.rows[i].id)});
  renderActions();
}

function showGraph(login){
  const S=State.S;
  if(!S.profile||!S.login||S.login.toLowerCase()!==login.toLowerCase()){State.analyze(login);return}
  leaveRepo();
  setMode("workspace");
  els.input.value=S.login;
  history.replaceState(null,"",location.pathname+location.search+"#u="+encodeURIComponent(S.login));
  document.title=`@${S.login} \u2014 gitlink`;
}

function wire(){
  if(wired)return;
  wired=true;
  els.repoView.addEventListener("click",e=>{
    if(!R)return;
    const hit=s=>e.target.closest(s);
    let b;
    if(b=hit("[data-rv-pick]"))pick(b,e.shiftKey);
    else if(b=hit("[data-rv-all]")){
      const sel=R.lists[R.tab].sel;
      if(b.checked)R.rows.forEach(u=>sel.add(u.id));
      else sel.clear();
      syncPicks();
    }
    else if(b=hit("[data-rv-fmt]")){
      bulkCopy(b.dataset.rvFmt);
      closeRepoMenu();
    }
    else if(hit("[data-rv-menu]")){
      R.menu=!R.menu;
      renderActions();
      els.repoView.querySelector(R.menu?".rv-act .dd-opt":"[data-rv-menu]")?.focus();
    }
    else if(b=hit("[data-rv-tab]"))showTab(b.dataset.rvTab);
    else if(b=hit("[data-rv-circle]")){R.circle=b.dataset.rvCircle;R.lists[R.tab].sel.clear();renderBody()}
    else if((b=hit("[data-rv-range]"))&&R.info){
      R.days=+b.dataset.rvRange;
      R.lists.commits.ctl?.abort();
      const L=R.lists.commits=newList();
      if(R.days)L.since=new Date(Date.now()-R.days*864e5).toISOString();
      load("commits");
    }
    else if(hit("[data-rv-stop]"))R.lists[R.tab].ctl?.abort();
    else if((b=hit("[data-rv-more]"))&&R.info)load(R.tab,{all:b.dataset.rvMore==="all"});
    else if(hit("[data-rv-account]"))openAccount({login:R.info.owner});
    else if(hit("[data-rv-graph]"))showGraph(R.info.owner);
  });
  els.repoView.addEventListener("keydown",e=>{
    if(!R||!R.menu||!["ArrowDown","ArrowUp"].includes(e.key))return;
    e.preventDefault();
    const opts=[...els.repoView.querySelectorAll(".rv-act .dd-opt")];
    const i=opts.indexOf(document.activeElement);
    opts[(i+(e.key==="ArrowDown"?1:-1)+opts.length)%opts.length].focus();
  });
  els.repoView.addEventListener("input",e=>{
    if(e.target.id==="rvFilter"&&R){R.filter=e.target.value;renderBody()}
  });
  document.addEventListener("click",e=>{
    if(R&&R.menu&&e.target.isConnected&&!e.target.closest(".rv-act"))closeRepoMenu();
  });
}
