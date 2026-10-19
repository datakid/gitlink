import {Net} from "../net.js";
import {Planner} from "../planner.js";
import {State} from "../state.js";
import {Store} from "../store.js";
import {els} from "./dom.js";
import {drawGraph, graph} from "./graph.js";
import {$, VIEW_LABEL, avatarUrl, esc, fmt, fmtDate, icon, plural, safeUrl, timeAgo, toast} from "../util.js";

export const theme={modes:["system","light","dark"],cur:"system",
  init(){
    this.cur=Store.lsGet("gl-theme","system");
    this.apply();
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change",()=>{if(this.cur==="system")this.apply()});
    els.themeBtn.addEventListener("click",()=>this.cycle());
  },
  cycle(){this.cur=this.modes[(this.modes.indexOf(this.cur)+1)%this.modes.length];
    Store.lsSet("gl-theme",this.cur);
    this.apply()},
  apply(){
    const sys=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";
    const eff=this.cur==="system"?sys:this.cur;
    document.documentElement.setAttribute("data-theme",eff);
    els.metaTheme.content=eff==="dark"?"#0B0B0D":"#F6F6F4";
    const icons={system:"monitor",light:"sun",dark:"moon"};
    els.themeBtn.innerHTML=icon(icons[this.cur]);
    els.themeBtn.setAttribute("aria-label",`Theme: ${this.cur}`);
    els.themeBtn.title=`Theme — ${this.cur} (T)`;
    graph.pal=null;
    if(graph.ctx)drawGraph();
  }};

export const tok={
  init(){
    this.render();
    els.tokenToggle.addEventListener("click",()=>{
      const open=els.tokenPanel.hidden;
      els.tokenPanel.hidden=!open;
      els.tokenToggle.setAttribute("aria-expanded",String(open));
      if(open){els.tokenInput.value=Net.getToken();els.tokenInput.focus()}
    });
    els.tokenShow.addEventListener("click",()=>{
      els.tokenInput.type=els.tokenInput.type==="password"?"text":"password";
    });
    els.tokenSave.addEventListener("click",()=>{
      const v=els.tokenInput.value.trim();
      if(!v){toast("Enter a token first","warn");return}
      Net.setToken(v);
      els.tokenPanel.hidden=true;
      els.tokenToggle.setAttribute("aria-expanded","false");
      this.render();
      Net.refreshRateLimit();
      toast("Token saved · 5,000 req/hr","ok");
    });
    els.tokenClear.addEventListener("click",()=>{
      Net.setToken("");
      els.tokenInput.value="";
      this.render();
      Net.refreshRateLimit();
      toast("Token removed","info");
    });
  },
  render(){
    const has=Net.hasToken();
    els.tokenToggle.textContent=has?"Using a token — 5,000 req/hr":"Add a token — 5,000 req/hr";
    els.tokenClear.hidden=!has;
    els.apiNote.textContent=has?"authenticated · higher rate limit · runs entirely in your browser":"public data only · runs entirely in your browser";
  }
};

export function renderMeter(){
  els.tbMeter.hidden=false;
  const b=Net.budget;
  const paint=(node,bucket,label)=>{
    const pct=Math.max(0,Math.min(100,bucket.remaining/Math.max(1,bucket.limit)*100));
    const ml=node.querySelector(".ml");
    if(ml)ml.textContent=`${label}${bucket.remaining}/${bucket.limit}`;
    node.classList.toggle("crit",pct<=8);
    node.classList.toggle("warn",pct>8&&pct<=30);
    node.hidden=label!==""&&pct>30;
    node.title=`${bucket.remaining}/${bucket.limit} left`;
  };
  paint(els.meterCore,b.core,"");
  paint(els.meterSearch,b.search,"search ");
}

export function renderRecents(){
  const r=Store.getRecents();
  if(!r.length){els.recents.hidden=true;return}
  els.recents.hidden=false;
  els.recents.innerHTML=`<span class="rc-l">recent</span>`+
    r.map(u=>`<button class="rc-btn" type="button" data-user="${esc(u)}">${esc(u)}</button>`).join("");
}

export function setMode(mode){
  const ws=mode==="workspace",rp=mode==="repo";
  document.body.dataset.mode=mode;
  els.hero.hidden=ws||rp;
  els.landing.hidden=ws||rp;
  els.workspace.hidden=!ws;
  els.repoView.hidden=!rp;
}

export function setBusy(b){
  for(const btn of [els.btn,els.heroGo]){
    btn.disabled=b;
    btn.classList.toggle("busy",b);
  }
  els.btn.textContent=b?"Reading":"Analyze";
}

export function syncInputs(){
  const S=State.S;
  if(!S.login)return;
  els.input.value=S.login;
  els.heroInput.value=S.login;
  document.title=`@${S.login} — gitlink`;
}

export function focusSearch(){
  (document.body.dataset.mode==="workspace"?els.input:els.heroInput).focus();
}

export function showSkeletons(){
  setMode("workspace");
  els.profile.innerHTML=`
    <div class="pcard">
    <div class="p-top">
      <div class="sk" style="width:80px;height:80px;border-radius:50%"></div>
      <div class="p-main">
        <div class="sk sk-line" style="width:60%;height:16px"></div>
        <div class="sk sk-line" style="width:35%;height:11px;margin-top:10px"></div>
      </div>
    </div>
    <div class="p-chips">${'<div class="sk sk-line" style="width:72px;height:24px"></div>'.repeat(3)}</div>
    </div>`;
  els.stats.innerHTML=Array.from({length:5},()=>`
    <div class="rstat">
      <div class="sk sk-line" style="width:55%;height:10px"></div>
      <div class="sk sk-line" style="width:65%;height:22px;margin-top:6px;border-radius:8px"></div>
    </div>`).join("");
  els.readout.innerHTML=`<span class="sk sk-line" style="width:140px;height:14px;display:inline-block"></span>`;
  els.langCard.hidden=true;
  els.canvas.innerHTML=Array.from({length:8},()=>`
    <div class="sk-row">
      <div class="sk" style="width:36px;height:36px;border-radius:50%"></div>
      <div class="sk sk-line" style="width:26%;height:11px"></div>
    </div>`).join("");
  const cellSk=Array.from({length:4},()=>`
    <div class="sk-row"><div class="sk" style="width:26px;height:26px;border-radius:50%"></div>
    <div class="sk sk-line" style="width:70%;height:10px"></div></div>`).join("");
  els.repos.innerHTML=cellSk;els.orgs.innerHTML=cellSk;els.activity.innerHTML=cellSk;
}

export function renderProfile(p){
  setMode("workspace");
  const location=p.location?`<span class="chip">${icon("pin")}${esc(p.location)}</span>`:"";
  const company=p.company?`<span class="chip">${icon("brief")}${esc(p.company)}</span>`:"";
  const blog=p.blog?`<a class="chip" href="${esc(safeUrl(p.blog))}" target="_blank" rel="noopener noreferrer">${icon("link")}${esc(p.blog.replace(/^https?:\/\//,""))}</a>`:"";
  const twitter=p.twitter_username?`<a class="chip" href="${esc(safeUrl("https://x.com/"+p.twitter_username))}" target="_blank" rel="noopener noreferrer">${icon("at")}${esc(p.twitter_username)}</a>`:"";
  const counts=`${p.public_repos!=null?`<span class="chip">${fmt(p.public_repos)} repos</span>`:""}${p.public_gists?`<span class="chip">${fmt(p.public_gists)} gists</span>`:""}${p.hireable?`<span class="chip">Hireable</span>`:""}`;
  const joined=p.created_at?`<span class="chip">${icon("cal")}Joined ${esc(fmtDate(p.created_at))}</span>`:"";
  els.profile.innerHTML=`
    <div class="pcard">
    <div class="p-top">
      <img class="p-avatar" src="${esc(avatarUrl(p,128))}" alt="" width="64" height="64" loading="eager">
      <div class="p-main">
        <div class="p-name-row">
          <span class="p-name">${esc(p.name||p.login)}</span>
          <a class="p-login" href="${esc(safeUrl(p.html_url))}" target="_blank" rel="noopener noreferrer">@${esc(p.login)}</a>
        </div>
        ${p.bio?`<p class="p-bio">${esc(p.bio)}</p>`:""}
      </div>
    </div>
    <div class="p-chips">${location}${company}${blog}${twitter}${counts}${joined}</div>
    </div>`;
  els.railOrgs.hidden=true;
  renderStats();
}

function certLabel(c){return c==="exact"?"exact":"count only"}

export function renderStats(){
  const S=State.S,p=S.profile;
  if(!p)return;
  const reciprocityPct=(S.mutualCount!=null&&p.followers)?Math.round(S.mutualCount/p.followers*100):null;
  const d=S.countDelta;
  const rows=[
    {key:"followers",label:"Followers",val:p.followers,delta:d?d.followers:0},
    {key:"following",label:"Following",val:p.following,delta:d?d.following:0},
    {key:"mutual",label:"Mutual",val:S.mutualCount},
    {key:"notReturned",label:"Not back",val:S.notReturnedCount},
    {key:"fans",label:"Fans",val:S.fansCount}
  ];
  els.stats.innerHTML=rows.map(r=>{
    const approx=r.key!=="followers"&&r.key!=="following"&&S.certainty[r.key]==="countOnly";
    const chip=r.delta?`<span class="rs-d ${r.delta>0?"up":"down"}" title="Since last check (${esc(timeAgo(new Date(d.since).toISOString()))})">${r.delta>0?"+":"−"}${fmt(Math.abs(r.delta))}</span>`:"";
    return `
    <button class="rstat${S.view===r.key?" active":""}${approx?" approx":""}" type="button" data-view="${r.key}" aria-pressed="${S.view===r.key}">
      <span class="rs-l">${esc(r.label)}</span>
      <span class="rs-row"><span class="rs-v"${(r.key==="followers"||r.key==="following")&&r.val>=1000?` title="GitHub rounds this to ${esc((r.val/1000).toFixed(1).replace(/\.0$/,""))}k on the profile page."`:""}>${r.val==null?"–":fmt(r.val)}</span>${chip}</span>
    </button>`;
  }).join("");
  if(reciprocityPct==null){
    els.dialBlock.hidden=true;
  }else{
    els.dialBlock.hidden=false;
    els.dialFill.style.setProperty("--p",reciprocityPct);
    els.dialNum.textContent=reciprocityPct+"%";
    const back=(S.mutualCount!=null&&p.following)?Math.round(S.mutualCount/p.following*100):null;
    $("dialLabel2").hidden=$("dialNum2").hidden=back==null;
    if(back!=null)$("dialNum2").textContent=back+"%";
  }
  updateReadout();
}

export function updateReadout(){
  const S=State.S,p=S.profile;
  if(!p)return;
  const showReadout=!S.scanning&&!S.plan;
  els.readout.hidden=!showReadout;
  if(!showReadout){els.changes.hidden=true;return}
  const certBits=[];
  if(S.certainty.mutual==="countOnly")certBits.push("estimated");
  if(S.indeterminate&&S.indeterminate.length)certBits.push(`${fmt(S.indeterminate.length)} unknown`);
  let src=`<span class="src live"><i></i>live</span>`;
  if(S.profileStale)src=`<span class="src">profile saved ${esc(timeAgo(new Date(S.profileStale).toISOString()))}</span>`;
  else if(S.cachedAt){
    const reqs=Planner.pages(p.followers||0)+Planner.pages(p.following||0);
    src=`<span class="src stale">lists saved ${esc(timeAgo(new Date(S.cachedAt).toISOString()))}<button type="button" class="src-act" data-rescan>Re-scan (${fmt(reqs)} req)</button></span>`;
  }
  els.readout.innerHTML=`<strong>@${esc(p.login)}</strong>${src}${certBits.length?`<span class="cert partial"><i></i>${esc(certBits.join(", "))}</span>`:""}<button type="button" class="src-act tl-open" data-timeline>Timeline</button><button type="button" class="src-info" data-src-info aria-label="How this was measured" title="How this was measured">&#9432;</button>`;
  if(S.changes){
    const c=S.changes;
    const parts=[];
    if(c.newFollowers)parts.push(`<b>+${c.newFollowers}</b> new follower${plural(c.newFollowers,"","s")}`);
    if(c.lostFollowers)parts.push(`<b>−${c.lostFollowers}</b> unfollowed`);
    if(c.newFollowing)parts.push(`<b>+${c.newFollowing}</b> newly followed`);
    if(c.lostFollowing)parts.push(`<b>−${c.lostFollowing}</b> unfollowed by them`);
    els.changes.hidden=!parts.length;
    els.changes.innerHTML=parts.length?`<i class="ch-dot"></i>Since ${esc(timeAgo(new Date(c.since).toISOString()))}: ${parts.join(" · ")}`:"";
  }else{
    els.changes.hidden=true;
  }
}

export function renderPlanCard(){
  const S=State.S,plan=S.plan;
  if(!plan||S.scanning){els.planCard.hidden=true;return}
  els.planCard.hidden=false;
  const remaining=Net.budget.core.remaining;
  const pct=remaining>0?Math.min(100,Math.round(plan.cost/remaining*100)):100;
  const exact=Object.entries(plan.views).filter(([,v])=>v==="exact").map(([k])=>VIEW_LABEL[k]);
  const partial=Object.entries(plan.views).filter(([,v])=>v!=="exact").map(([k])=>VIEW_LABEL[k]);
  const pt=$("planText");
  pt.innerHTML=`<strong>Plan: ${esc(plan.name)}</strong> · ${fmt(plan.cost)} request${plural(plan.cost,"","s")} (${pct}% of what's left)${partial.length?` · estimated: ${esc(partial.join(", "))}`:""}`;
  pt.title=`Exact: ${exact.join(", ")||"none"}${partial.length?` · Estimated: ${partial.join(", ")}`:""}`;
  const fullCost=plan.pagesFollowers+plan.pagesFollowing;
  els.planActions.innerHTML=`
    <button class="pl-run" id="planRun" type="button">Run</button>
    ${plan.id!=="full"?`<button id="planDeep" type="button">Deep scan (${fmt(fullCost)} req)</button>`:""}
    ${plan.id!=="browse"?`<button id="planBrowse" type="button">Browse only</button>`:""}
  `;
  $("planRun").addEventListener("click",()=>State.runPlan(plan.id));
  const deepBtn=$("planDeep");
  if(deepBtn)deepBtn.addEventListener("click",()=>State.runPlan("full"));
  const browseBtn=$("planBrowse");
  if(browseBtn)browseBtn.addEventListener("click",()=>State.runPlan("browse"));
}

export function renderProgress(){
  const S=State.S;
  if(!S.scanning||!S.scanProgress){els.progressStrip.hidden=true;return}
  els.progressStrip.hidden=false;
  const p=S.scanProgress;
  const pagesTotal=p.pagesTotal||0;
  const pagesDone=p.pagesFetched||0;
  els.psPages.textContent=pagesTotal?`${pagesDone} / ${pagesTotal}`:"–";
  els.psSpent.textContent=fmt(p.spent||0);
  els.psLeft.textContent=fmt(Net.budget.core.remaining);
  const elapsedS=Math.max(0,Math.round((Date.now()-p.startedAt)/1000));
  els.psElapsed.textContent=elapsedS+"s";
  const frac=p.pct!=null?p.pct:(pagesTotal?pagesDone/pagesTotal:0);
  els.psBar.style.width=Math.round(frac*100)+"%";
  if(frac>0.02&&frac<1){
    const eta=Math.round(elapsedS/frac-elapsedS);
    els.psEta.textContent=eta>0?eta+"s":"–";
  }else{
    els.psEta.textContent="–";
  }
}

export function renderResume(){
  const S=State.S;
  if(!S.resume){els.resumeBanner.hidden=true;return}
  els.resumeBanner.hidden=false;
  const multi=S.resume.length>1;
  const desc=S.resume.map(p=>multi?`${p.kind} ${p.pagesFetched}/${p.pagesTotal}`:`${p.pagesFetched}/${p.pagesTotal}`).join(", ");
  els.resumeText.textContent=`Paused at ${desc} pages.`;
}
