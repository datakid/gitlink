import {Net} from "../net.js";
import {State} from "../state.js";
import {Store} from "../store.js";
import {buildTimeline} from "../timeline.js";
import {els} from "./dom.js";
import {$, avatarUrl, debounce, esc, fmt, icon, plural, safeUrl, timeAgo} from "../util.js";

export async function openTimeline(){
  const S=State.S;
  if(!S.profile)return;
  const lower=a=>a.map(u=>u.login.toLowerCase());
  const current={
    followers:S.certainty.followers==="exact"?lower(S.followers):null,
    following:S.certainty.following==="exact"?lower(S.following):null
  };
  const tl=await buildTimeline(S.login,current);
  const stamp=new Intl.DateTimeFormat(undefined,{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
  const names=(list,kind)=>{
    const shown=list.slice(0,20).map(l=>`<a href="https://github.com/${encodeURIComponent(l)}" target="_blank" rel="noopener noreferrer">@${esc(l)}</a>`).join(", ");
    return shown+(list.length>20?` and ${fmt(list.length-20)} more`:"");
  };
  const label={followers:{add:"started following",rm:"unfollowed"},following:{add:"followed by this account",rm:"no longer followed by this account"}};
  const body=tl.events.length?tl.events.map(e=>`<section class="tl-sec">
    <h3>${esc(stamp.format(new Date(e.t)))} <span>${e.side}${e.pending?" · since the last saved snapshot":""}</span></h3>
    ${e.added.length?`<p><b class="tl-add">+${fmt(e.added.length)}</b> ${label[e.side].add}: ${names(e.added)}</p>`:""}
    ${e.removed.length?`<p><b class="tl-rm">\u2212${fmt(e.removed.length)}</b> ${label[e.side].rm}: ${names(e.removed)}</p>`:""}
  </section>`).join(""):`<p class="tl-empty">${tl.snapshots?`No changes recorded across ${fmt(tl.snapshots)} saved snapshot${tl.snapshots===1?"":"s"}.`:"No snapshots yet."} gitlink saves one (at most hourly) whenever you scan with exact lists, so changes appear after at least two scans.</p>`;
  let dlg=$("tlDialog");
  if(!dlg){
    dlg=document.createElement("dialog");
    dlg.id="tlDialog";
    dlg.className="src-dialog";
    dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
    document.body.appendChild(dlg);
  }
  dlg.innerHTML=`<form method="dialog"><div class="sd-h"><strong>Timeline for @${esc(S.login)}</strong><button class="sd-x" aria-label="Close">&times;</button></div></form>
    <p class="tl-note">Changes are detected between scans, so each date is when gitlink saw the change, not when it happened.</p>${body}`;
  if(dlg.showModal)dlg.showModal();else dlg.setAttribute("open","");
}

export async function openSourcePanel(){
  const S=State.S,p=S.profile;
  if(!p)return;
  const fe=await Store.getEdges(S.login,"followers");
  const ge=await Store.getEdges(S.login,"following");
  const ago=v=>v?timeAgo(new Date(v).toISOString()):"unknown time";
  const cert=k=>({exact:"exact",countOnly:"estimated",unknown:"not measured"}[S.certainty[k]]||String(S.certainty[k]));
  const edge=e=>e?`${fmt(e.users.length)} listed of ${fmt(e.total)} reported · ${fmt(e.pagesFetched)} of ${fmt(e.pagesTotal)} pages${e.partial?" · partial":""} · saved ${ago(e.updatedAt)}`:"not fetched";
  const u=encodeURIComponent(S.login);
  const unknown=S.indeterminate&&S.indeterminate.length?` (+${fmt(S.indeterminate.length)} unknown)`:"";
  const rows=[
    ["Profile counts",`GET /users/${u}`,S.profileStale?`saved ${ago(S.profileStale)}`:"live",`${fmt(p.followers)} followers, ${fmt(p.following)} following. Exact; GitHub's profile page rounds large numbers.`],
    ["Followers list",`GET /users/${u}/followers`,edge(fe),cert("followers")],
    ["Following list",`GET /users/${u}/following`,edge(ge),cert("following")],
    ["Mutual","Computed from both lists, or by probing individual follow checks",cert("mutual")+unknown,"A count marked estimated is not a full list."],
    ["Not back and Fans","Computed from the two lists",`${cert("notReturned")} / ${cert("fans")}`,"Need both lists, or a scan."],
    ["Top repositories",`GET /search/repositories?q=user:${u}&sort=stars`,"live when loaded","Top 30 by stars; forks are excluded. Languages are counted across these."],
    ["Activity",`GET /users/${u}/events/public`,"live when loaded","The public events feed can lag by minutes to hours, covers only the last 90 days, and doesn't match the contribution graph."]
  ];
  let dlg=$("srcDialog");
  if(!dlg){
    dlg=document.createElement("dialog");
    dlg.id="srcDialog";
    dlg.className="src-dialog";
    dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
    document.body.appendChild(dlg);
  }
  dlg.innerHTML=`<form method="dialog"><div class="sd-h"><strong>How this was measured</strong><button class="sd-x" aria-label="Close">&times;</button></div></form>
    <table class="sd-t"><thead><tr><th>Figure</th><th>Source</th><th>Fetched</th><th>Certainty</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r[0])}</td><td><code>${esc(r[1])}</code></td><td>${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`).join("")}</tbody></table>`;
  if(dlg.showModal)dlg.showModal();else dlg.setAttribute("open","");
}

export function renderCompare(){
  const S=State.S;
  els.cmpCell.hidden=!S.compareWith;
  if(!S.compareWith)return;
  els.cmpInput.value=S.compareWith;
  if(S.compareBusy){
    els.cmpBody.innerHTML=`<div class="sk-row"><div class="sk" style="width:40px;height:40px;border-radius:12px"></div><div class="sk sk-line" style="width:40%;height:12px"></div></div>`;
    return;
  }
  const d=S.compareData;
  if(!d){els.cmpBody.innerHTML="";return}
  const o=d.other;
  const yf=d.youFollowThem,tf=d.theyFollowYou;
  const known=v=>v===true||v===false;
  let tie;
  if(known(yf)&&known(tf)){
    tie=yf&&tf?"You follow each other — a confirmed mutual.":
      yf?"You follow them; they don't follow you back.":
      tf?"They follow you; you don't follow them back.":
      "Neither of you follows the other.";
  }else if(!known(yf)&&!known(tf)){
    tie="Couldn't check who follows whom right now — try again shortly.";
  }else if(known(yf)){
    tie=(yf?"You follow them":"You don't follow them")+"; whether they follow you couldn't be checked.";
  }else{
    tie=(tf?"They follow you":"They don't follow you")+"; whether you follow them couldn't be checked.";
  }
  els.cmpBody.innerHTML=`
    <div class="p-top">
      <img class="p-avatar" style="width:44px;height:44px;border-radius:13px" src="${esc(avatarUrl(o,88))}" alt="">
      <div class="p-main">
        <div class="p-name-row"><span class="p-name" style="font-size:14px">${esc(o.name||o.login)}</span>
        <a class="p-login" href="${esc(safeUrl(o.html_url))}" target="_blank" rel="noopener noreferrer">@${esc(o.login)}</a></div>
      </div>
    </div>
    <p class="cmp-tie">${esc(tie)}</p>
    <div class="cmp-stats">
      <div class="cmp-stat"><span class="cmp-n">${d.sharedFollowersCount==null?"–":fmt(d.sharedFollowersCount)}</span><span class="cmp-l">shared followers</span></div>
      <div class="cmp-stat"><span class="cmp-n">${d.sharedFollowingCount==null?"–":fmt(d.sharedFollowingCount)}</span><span class="cmp-l">shared following</span></div>
      <div class="cmp-stat"><span class="cmp-n">${fmt(d.sharedOrgs.length)}</span><span class="cmp-l">shared orgs</span></div>
    </div>
    ${d.sharedOrgs.length?`<div class="cmp-block"><h3>Shared organizations</h3><div class="orgs-g">${
      d.sharedOrgs.map(org=>`<a class="org-c" href="${esc(safeUrl("https://github.com/"+org.login))}" target="_blank" rel="noopener noreferrer">
        <img src="${esc(avatarUrl(org,48))}" alt="" width="24" height="24"><span>${esc(org.login)}</span></a>`).join("")
    }</div></div>`:""}
    ${d.theirSidePartial?`<p class="note" style="margin-top:12px">Their side: counts only.</p>`:""}
    ${d.mySidePartial?`<p class="note" style="margin-top:4px">Your side: counts only.</p>`:""}
  `;
}

export function renderSuggestions(){
  const S=State.S;
  const hasMutual=S.mutual&&S.mutual.length;
  els.suggestCell.hidden=!(hasMutual&&S.view==="mutual");
  if(hasMutual)els.suggestLoad.textContent=`Find (${Math.min(8,S.mutual.length)} req)`;
  if(!S.suggestions){els.suggestBody.innerHTML="";return}
  els.suggestCell.open=true;
  if(S.suggestions.loading){
    els.suggestBody.innerHTML=`<div class="sk-row"><div class="sk" style="width:28px;height:28px;border-radius:9px"></div><div class="sk sk-line" style="width:50%;height:10px"></div></div>`.repeat(3);
    return;
  }
  if(!S.suggestions.items.length){
    els.suggestBody.innerHTML=`<div class="cell-empty">No standout suggestions found</div>`;
    return;
  }
  els.suggestBody.innerHTML=S.suggestions.items.map(s=>`
    <a class="sug" href="${esc(safeUrl(s.user.html_url))}" target="_blank" rel="noopener noreferrer">
      <img class="sug-av" src="${esc(avatarUrl(s.user,56))}" alt="">
      <span class="sug-t">@${esc(s.user.login)}</span>
      <span class="sug-n">×${s.count}</span>
    </a>`).join("");
}

export function openCacheInspector(){
  els.ciScrim.hidden=false;
  refreshCacheInspector();
}

export function closeCacheInspector(){els.ciScrim.hidden=true}

export async function refreshCacheInspector(){
  const accounts=await Store.listAccounts();
  if(!accounts.length){
    els.ciList.innerHTML=`<div class="cell-empty">Nothing cached yet</div>`;
    els.ciTotal.textContent="";
    return;
  }
  els.ciList.innerHTML=accounts.map(a=>`
    <div class="ci-row">
      <span class="ci-login">@${esc(a.login)}</span>
      <span class="ci-meta">${(a.size/1024).toFixed(1)} KB · ${esc(timeAgo(new Date(a.fetchedAt).toISOString()))}</span>
      <button class="ibtn ci-del" type="button" data-login="${esc(a.login)}" title="Evict" aria-label="Evict ${esc(a.login)}">${icon("x","ic-s")}</button>
    </div>`).join("");
  els.ciTotal.textContent=`${accounts.length} account${plural(accounts.length,"","s")} cached`;
  els.ciList.querySelectorAll(".ci-del").forEach(btn=>{
    btn.addEventListener("click",async()=>{
      await Store.deleteAccount(btn.dataset.login);
      refreshCacheInspector();
    });
  });
}

export function openCmdk(){
  els.cmdkScrim.hidden=false;
  els.cmdkInput.value="";
  els.cmdkList.innerHTML="";
  els.cmdkInput.focus();
}

export function closeCmdk(){els.cmdkScrim.hidden=true}

export const runCmdkSearch = debounce(async q=>{
  if(!q){els.cmdkList.innerHTML=`<div class="cmdk-empty">Type to search GitHub accounts</div>`;return}
  els.cmdkList.innerHTML=`<div class="cmdk-empty">Searching…</div>`;
  try{
    const res=await Net.search(`${q} in:login`);
    const items=(res.items||[]).slice(0,8);
    if(!items.length){els.cmdkList.innerHTML=`<div class="cmdk-empty">No accounts found</div>`;return}
    els.cmdkList.innerHTML=items.map((u,i)=>`
      <button class="cmdk-row${i===0?" sel":""}" type="button" data-login="${esc(u.login)}">
        <img src="${esc(avatarUrl(u,52))}" alt="" width="26" height="26">@${esc(u.login)}
      </button>`).join("");
    els.cmdkList.querySelectorAll(".cmdk-row").forEach(btn=>{
      btn.addEventListener("click",()=>{closeCmdk();State.analyze(btn.dataset.login)});
    });
  }catch(err){
    els.cmdkList.innerHTML=`<div class="cmdk-empty">${err instanceof Net.BudgetExhausted?"Search budget exhausted for now":"Search failed"}</div>`;
  }
},400);
