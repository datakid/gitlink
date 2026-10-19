import {Net} from "../net.js";
import {State} from "../state.js";
import {esc, fmt} from "../util.js";

const TOP=5;
const MAX_PAGES=5;
const RESERVE=8;
let busy=false;

function body(){return document.getElementById("superBody")}

function prompt(){
  busy=false;
  const el=body();
  if(el)el.innerHTML=`<div class="cell-empty">Who starred several of this account's top repositories. <button type="button" class="src-act" data-super-plan>Check cost</button></div>`;
}

function plan(){
  const repos=(State.S.repos||[]).filter(r=>!r.fork&&r.stargazers_count>0).slice(0,TOP);
  const pages=repos.map(r=>Math.min(MAX_PAGES,Math.ceil(r.stargazers_count/100)));
  return{repos,pages,cost:pages.reduce((a,b)=>a+b,0)};
}

function showPlan(){
  const el=body();
  const p=plan();
  if(p.repos.length<2){el.innerHTML=`<div class="cell-empty">Needs at least two repositories with stars.</div>`;return}
  const spare=Math.max(0,Net.budget.core.remaining-RESERVE);
  const capped=p.repos.some(r=>r.stargazers_count>MAX_PAGES*100);
  const run=p.cost<=spare?`<button type="button" class="src-act" data-super-run>Find superfans</button>`:`<span class="cell-empty">Not enough requests left (${fmt(spare)} available).</span>`;
  el.innerHTML=`<div class="cell-empty">Top ${p.repos.length} repositories by stars: ${p.repos.map(r=>esc(r.name)).join(", ")}.<br>${fmt(p.cost)} request${p.cost===1?"":"s"}${capped?`, reading up to ${fmt(MAX_PAGES*100)} stargazers per repository`:""}. ${run}</div>`;
}

async function run(){
  if(busy)return;
  busy=true;
  const S=State.S;
  const login=S.login;
  const p=plan();
  const el=body();
  const u=encodeURIComponent(login);
  const counts=new Map();
  let done=0;
  try{
    for(let i=0;i<p.repos.length;i++){
      const repo=p.repos[i];
      for(let page=1;page<=p.pages[i];page++){
        el.innerHTML=`<div class="cell-empty">Reading stargazers\u2026 ${fmt(done)} of ${fmt(p.cost)}</div>`;
        const r=await Net.request(`/repos/${u}/${encodeURIComponent(repo.name)}/stargazers?per_page=100&page=${page}`,{fresh:true});
        if(State.S.login!==login){busy=false;return}
        done++;
        const list=Array.isArray(r.body)?r.body:[];
        for(const x of list){
          const k=x&&(x.login||(x.user&&x.user.login));
          if(!k||k.toLowerCase()===login.toLowerCase())continue;
          if(!counts.has(k))counts.set(k,new Set());
          counts.get(k).add(repo.name);
        }
        if(list.length<100)break;
      }
    }
  }catch(e){
    busy=false;
    el.innerHTML=`<div class="cell-empty">${esc(e.message||"Couldn't finish")}</div>`;
    return;
  }
  busy=false;
  const people=[...counts.entries()].filter(([,s])=>s.size>=2).sort((a,b)=>b[1].size-a[1].size||a[0].localeCompare(b[0])).slice(0,20);
  el.innerHTML=people.length?people.map(([name,s])=>`<div class="ev"><a href="https://github.com/${encodeURIComponent(name)}" target="_blank" rel="noopener noreferrer">@${esc(name)}</a> <span class="ev-t" title="${esc([...s].join(", "))}">${s.size} of ${p.repos.length} repos</span></div>`).join(""):`<div class="cell-empty">No one starred more than one of these repositories.</div>`;
}

export function initSuperfans(){
  const el=body();
  if(!el)return;
  prompt();
  el.addEventListener("click",e=>{
    if(e.target.closest("[data-super-plan]"))showPlan();
    else if(e.target.closest("[data-super-run]"))run();
  });
  State.on(kind=>{if(kind==="skeleton")prompt()});
}
