import {Net} from "../net.js";
import {State} from "../state.js";
import {LANG_COLORS, esc, fmt, muteLang, safeUrl} from "../util.js";
import {fmtDay} from "../repo.js";

const RESERVE=8;
let loadedFor=null;

function body(){return document.getElementById("starsBody")}

function prompt(){
  const el=body();
  if(!el)return;
  loadedFor=null;
  el.innerHTML=`<div class="cell-empty">What this account has starred and watches. <button type="button" class="src-act" data-stars-load>Load (2 requests)</button></div>`;
}

function repoLink(r){
  return `<a href="${esc(safeUrl(r.html_url))}" target="_blank" rel="noopener noreferrer">${esc(r.full_name)}</a>`;
}

function langDot(lang){
  return `<i style="background:${esc(muteLang(LANG_COLORS[lang]||"#999"))}"></i>`;
}

function render(stars,watching){
  const el=body();
  const langs=new Map();
  for(const s of stars)if(s.repo&&s.repo.language)langs.set(s.repo.language,(langs.get(s.repo.language)||0)+1);
  const top=[...langs.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6);
  const recent=stars.slice(0,8).map(s=>`<div class="ev"><span>${repoLink(s.repo)}</span>${s.repo.language?` <span class="lang-item">${langDot(s.repo.language)}${esc(s.repo.language)}</span>`:""} <span class="ev-t">${esc(fmtDay(s.starred_at))}</span></div>`).join("");
  const watch=watching.slice(0,10).map(r=>`<div class="ev">${repoLink(r)}${r.language?` <span class="lang-item">${langDot(r.language)}${esc(r.language)}</span>`:""}</div>`).join("");
  el.innerHTML=`
    <div class="cell-sub">Recently starred</div>${recent||`<div class="cell-empty">No public stars</div>`}
    ${top.length?`<div class="cell-sub">Languages they star <span class="ev-t">(latest ${fmt(stars.length)})</span></div><div class="lang-legend">${top.map(([l,n])=>`<span class="lang-item">${langDot(l)}${esc(l)} <b>${fmt(n)}</b></span>`).join("")}</div>`:""}
    <div class="cell-sub">Watching${watching.length?` <span class="ev-t">(${watching.length>=100?"first 100":fmt(watching.length)})</span>`:""}</div>${watch||`<div class="cell-empty">Not watching any repositories</div>`}${watching.length>10?`<div class="ev-note">and ${fmt(watching.length-10)} more</div>`:""}`;
}

async function load(){
  const S=State.S;
  const login=S.login;
  if(!login)return;
  const spare=Math.max(0,Net.budget.core.remaining-RESERVE);
  const el=body();
  if(spare<2){el.innerHTML=`<div class="cell-empty">Not enough requests left this hour (${fmt(spare)} available).</div>`;return}
  el.innerHTML=`<div class="cell-empty">Loading\u2026</div>`;
  const u=encodeURIComponent(login);
  try{
    const [st,sub]=await Promise.all([
      Net.request(`/users/${u}/starred?per_page=100`,{fresh:true,accept:"application/vnd.github.star+json"}),
      Net.request(`/users/${u}/subscriptions?per_page=100`,{fresh:true})
    ]);
    if(State.S.login!==login)return;
    loadedFor=login;
    render((Array.isArray(st.body)?st.body:[]).filter(x=>x&&x.repo),Array.isArray(sub.body)?sub.body:[]);
  }catch(e){
    if(State.S.login===login)el.innerHTML=`<div class="cell-empty">${esc(e.message||"Couldn't load")}</div>`;
  }
}

export function initStars(){
  const el=body();
  if(!el)return;
  prompt();
  el.addEventListener("click",e=>{if(e.target.closest("[data-stars-load]"))load()});
  State.on(kind=>{if(kind==="skeleton")prompt()});
}
