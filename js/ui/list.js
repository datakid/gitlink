import {State} from "../state.js";
import {els} from "./dom.js";
import {updateExportLabel} from "./filters.js";
import {renderGraph} from "./graph.js";
import {EMPTY, VIEW_META, avatarFromId, avatarUrl, esc, fmt, icon, safeUrl} from "../util.js";

const ROW_H = 52;

const virt = {pool:[],io:null,list:[],total:0,scrollTop:0,mounted:false,loadMoreEl:null};

function ensureLoadMoreRow(){
  if(virt.loadMoreEl)return virt.loadMoreEl;
  const row=document.createElement("div");
  row.className="load-more-row";
  row.innerHTML=`<button class="btn ghost sm" type="button">${icon("down")}Load more</button>`;
  row.querySelector("button").addEventListener("click",()=>State.loadMoreBrowse(State.S.view));
  virt.loadMoreEl=row;
  return row;
}

export function initVirtualizer(){
  els.wrap.addEventListener("scroll",()=>{virt.scrollTop=els.wrap.scrollTop;paintVisible()},{passive:true});
  const ro=new ResizeObserver(()=>paintVisible());
  ro.observe(els.wrap);
  virt.io=new IntersectionObserver(entries=>{
    for(const e of entries){
      if(e.isIntersecting){
        const img=e.target;
        if(img.dataset.src&&img.src!==img.dataset.src)img.src=img.dataset.src;
      }
    }
  },{root:els.wrap,rootMargin:"200px 0px"});
}

function poolSize(){return Math.ceil(els.wrap.clientHeight/ROW_H)+6}

function ensurePool(){
  const need=poolSize();
  while(virt.pool.length<need){
    const row=document.createElement("a");
    row.className="urow";
    row.target="_blank";row.rel="noopener noreferrer";
    row.innerHTML=`
      <span class="uava-wrap"><img class="uava" alt=""><b class="uava-fb"></b></span>
      <span class="ulogin"></span>
      <span class="uname"></span>
      <span class="uspace"></span>
      <span class="ufc"></span>
      <span class="uflags"></span>
      <svg class="icon uarrow" aria-hidden="true"><use href="#i-arrow"/></svg>`;
    els.canvas.appendChild(row);
    virt.io.observe(row.querySelector(".uava"));
    virt.pool.push(row);
  }
  while(virt.pool.length>need){
    const row=virt.pool.pop();
    virt.io.unobserve(row.querySelector(".uava"));
    row.remove();
  }
  for(const row of virt.pool){
    if(row.parentNode!==els.canvas)els.canvas.appendChild(row);
  }
}

function rowContent(row,u,idx){
  row.style.transform=`translateY(${idx*ROW_H}px)`;
  row.href=safeUrl(u.html_url||`https://github.com/${u.login}`);
  const wrap=row.querySelector(".uava-wrap");
  const img=row.querySelector(".uava");
  const fb=row.querySelector(".uava-fb");
  const wanted=avatarUrl(u,72)||avatarFromId(u.id,72);
  if(img.dataset.login!==u.login){
    img.dataset.login=u.login;
    img.dataset.src=wanted;
    img.removeAttribute("src");
    wrap.classList.remove("fb");
    fb.textContent="";
    img.onerror=()=>{
      const hue=[...u.login].reduce((a,c)=>a+c.charCodeAt(0),0)%360;
      wrap.style.setProperty("--h",hue);
      wrap.classList.add("fb");
      img.onerror=null;
      img.removeAttribute("src");
      fb.textContent=u.login[0].toUpperCase();
    };
    if(isRowVisible(row))img.src=wanted;
  }
  row.querySelector(".ulogin").textContent="@"+u.login;
  const en=State.enrichOf(u.login);
  row.querySelector(".uname").textContent=en&&en.name?en.name:"";
  const ufc=row.querySelector(".ufc");
  ufc.textContent=en&&en.fc!=null?new Intl.NumberFormat(undefined,{notation:"compact"}).format(en.fc):"";
  ufc.title=en&&en.fc!=null?`${fmt(en.fc)} followers`:"";
  const flags=row.querySelector(".uflags");
  let flagHtml="";
  if(u.site_admin)flagHtml+=`<span class="mini-b">staff</span>`;
  if(u.type==="Organization")flagHtml+=`<span class="mini-b">org</span>`;
  flags.innerHTML=flagHtml;
}

function isRowVisible(row){
  const top=els.wrap.scrollTop,bottom=top+els.wrap.clientHeight;
  const y=parseFloat(row.style.transform.replace(/[^-\d.]/g,""))||0;
  return y+ROW_H>=top-50&&y<=bottom+50;
}

function paintVisible(){
  const S=State.S;
  const list=virt.list;
  ensurePool();
  const start=Math.max(0,Math.floor(virt.scrollTop/ROW_H)-3);
  for(let i=0;i<virt.pool.length;i++){
    const idx=start+i;
    const row=virt.pool[i];
    if(idx<list.length){
      row.style.display="";
      rowContent(row,list[idx],idx);
    }else{
      row.style.display="none";
    }
  }
  const tabState=S.tabState[S.view];
  const canLoadMore=tabState&&tabState.status==="browsing"&&!tabState.loading;
  const lm=ensureLoadMoreRow();
  const showMore=tabState&&tabState.status==="browsing";
  const lmBtn=lm.querySelector("button");
  lmBtn.disabled=!!tabState&&!!tabState.loading;
  const lmState=lmBtn.disabled?"l":"n";
  if(lm.dataset.s!==lmState){
    lm.dataset.s=lmState;
    lmBtn.innerHTML=lmBtn.disabled?`<span class="ld-spin" aria-hidden="true"></span>Loading 100 more…`:`${icon("down")}Load more`;
  }
  if(showMore){
    lm.style.transform=`translateY(${list.length*ROW_H}px)`;
    if(!lm.isConnected)els.canvas.appendChild(lm);
  }else if(lm.isConnected){
    lm.remove();
  }
}

export function resetListScroll(){
  els.wrap.scrollTop=0;
  virt.scrollTop=0;
}

export function listEmptyHTML(){
  const S=State.S;
  if(State.currentList().length)return null;
  if(State.isFiltered()){
    const activeTab=document.querySelector(".tab.active");
    const tabName=(activeTab&&activeTab.firstChild&&activeTab.firstChild.textContent)||"this list";
    const kind=S.typeFilter==="Organization"?"organizations":"user accounts";
    const desc=S.filter?`Nothing in ${tabName.trim()} matches \u201c${S.filter}\u201d${S.typeFilter!=="all"?` among ${kind}`:""}.`:`${tabName.trim()} has no ${kind}.`;
    return `<div class="empty">${icon("user","ic-xl")}<strong>No matches</strong><span>${esc(desc)}</span><button type="button" class="empty-clear" data-clear-filter>Clear filter</button></div>`;
  }
  if(S.certainty[S.view]!=="countOnly"){
    const meta=EMPTY[S.view];
    const isCelebrate=meta.celebrate&&(S.followers.length||S.following.length||S.mutualCount!=null);
    return `<div class="empty${isCelebrate?" celebrate":""}">${icon(meta.icon,"ic-xl")}<strong>${esc(meta.title)}</strong><span>${esc(meta.sub)}</span></div>`;
  }
  return null;
}

export function renderList(){
  const S=State.S;
  virt.list=State.currentList();
  virt.total=virt.list.length;
  els.canvas.style.height=(virt.total*ROW_H+(State.S.tabState[S.view]&&State.S.tabState[S.view].status==="browsing"?64:0))+"px";
  const emptyHTML=virt.total?null:listEmptyHTML();
  if(emptyHTML){
    virt.mounted=false;
    els.canvas.style.height="";
    els.canvas.innerHTML=emptyHTML;
  }else{
    if(!virt.mounted){
      els.canvas.innerHTML="";
      virt.mounted=true;
    }
    ensurePool();
    paintVisible();
  }
  renderStatusLine();
}

export function renderStatusLine(){
  const S=State.S;
  const ts=S.tabState[S.view];
  if(S.certainty[S.view]==="countOnly"){
    if(ts&&ts.status==="browsing"){
      els.status.hidden=false;
      els.statusText.textContent=`Not enumerated up front — browsing ${fmt(virt.list.length)} loaded so far, ${ts.loading?"loading more…":"scroll for more"}`;
    }else if(ts&&ts.status==="unavailable"){
      els.status.hidden=false;
      els.statusText.textContent="Needs a scan — run a deep scan to compute this list.";
    }else if(!ts||ts.status==="idle"){
      els.status.hidden=false;
      els.statusText.textContent="Browse 100 at a time.";
    }else{
      els.status.hidden=true;
    }
  }else{
    els.status.hidden=true;
  }
}

export function renderTabs(){
  const S=State.S;
  document.querySelectorAll(".tab").forEach(btn=>{
    const v=btn.dataset.view;
    const active=v===S.view;
    btn.classList.toggle("active",active);
    btn.setAttribute("aria-selected",String(active));
    const c=btn.querySelector(".t-c");
    let val=S[v+"Count"]!=null?S[v+"Count"]:(v==="followers"?S.profile&&S.profile.followers:v==="following"?S.profile&&S.profile.following:null);
    if(val==null&&S[v])val=S[v].length;
    c.textContent=val==null?"–":fmt(val);
    c.style.opacity=State.isFiltered()&&!active?".4":"";
    c.classList.toggle("approx",S.certainty[v]==="countOnly");
    if(active){
      const r=btn.getBoundingClientRect(),pr=btn.parentElement.getBoundingClientRect();
      els.tabInd.style.left=(r.left-pr.left+btn.parentElement.scrollLeft)+"px";
      els.tabInd.style.width=r.width+"px";
      els.tabInd.style.opacity="1";
      btn.scrollIntoView({inline:"nearest",block:"nearest"});
      els.listWrap.setAttribute("aria-labelledby",btn.id);
      els.graphWrap.setAttribute("aria-labelledby",btn.id);
    }
  });
  const meta=VIEW_META[S.view];
  els.viewTitle.textContent=meta.title(S.login||"");
  if(State.isFiltered()&&S[S.view]){
    const vc=document.createElement("span");
    vc.className="v-count";
    vc.textContent=`${fmt(State.currentList().length)} of ${fmt(S[S.view].length)}`;
    els.viewTitle.appendChild(vc);
  }
  const descText=meta.desc(S.login||"");
  els.viewDesc.textContent=descText;
  els.viewDesc.hidden=!descText;
}

export function renderView(){
  const seg=document.getElementById("typeSeg");
  if(seg){
    const hasOrgs=(State.S[State.S.view]||[]).some(u=>u.type==="Organization");
    if(!hasOrgs&&State.S.typeFilter!=="all"){State.S.typeFilter="all"}
    seg.hidden=!hasOrgs;
    seg.querySelectorAll("[data-type]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.type===State.S.typeFilter)));
  }
  const fcOpt=els.sortDDMenu.querySelector('[data-value="fc"]');
  if(fcOpt)fcOpt.hidden=!State.hasEnrichment();
  renderTabs();
  const S=State.S;
  const ts=S.tabState[S.view];
  if(S.certainty[S.view]==="countOnly"&&(!ts||ts.status==="idle")){
    State.loadTabBrowse(S.view);
  }
  if(S.resultMode==="graph")renderGraph();
  else renderList();
  updateExportLabel();
}
