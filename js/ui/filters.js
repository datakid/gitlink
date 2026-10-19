import {State} from "../state.js";
import {els} from "./dom.js";
import {openSourcePanel, openTimeline} from "./panels.js";
import {$, debounce, fmt, toast} from "../util.js";

export function syncFilterClear(){
  const b=$("filterClear");
  if(b)b.hidden=!els.filter.value;
}

export function syncSortUI(){
  const v=State.S.sort;
  let label="";
  els.sortDDMenu.querySelectorAll(".dd-opt").forEach(o=>{
    const on=o.dataset.value===v;
    o.setAttribute("aria-selected",String(on));
    if(on)label=o.querySelector("span").textContent;
  });
  els.sortDDBtn.setAttribute("aria-label","Sort: "+label);
}

export function updateExportLabel(){
  const S=State.S;
  const span=els.exportDDBtn.querySelector("span");
  const n=State.currentList().length;
  const total=(S[S.view]||[]).length;
  span.textContent=State.isFiltered()?`Export ${fmt(n)} filtered`:(total?`Export all ${fmt(total)}`:"Export");
}

export function copyList(){
  const list=State.currentList();
  if(!list.length){toast("Nothing to copy","warn");return}
  navigator.clipboard.writeText(list.map(u=>u.login).join("\n"))
    .then(()=>toast(`Copied ${fmt(list.length)} usernames`,"ok"))
    .catch(()=>toast("Couldn't copy — clipboard blocked","warn"));
}

export function copyChecklist(){
  const list=State.currentList();
  if(!list.length){toast("Nothing to copy","warn");return}
  const md=list.map(u=>`- [ ] [@${u.login}](https://github.com/${encodeURIComponent(u.login)})`).join("\n");
  navigator.clipboard.writeText(md)
    .then(()=>toast(`Copied a checklist of ${fmt(list.length)}`,"ok"))
    .catch(()=>toast("Couldn't copy — clipboard blocked","warn"));
}

function csvCell(v){const s=String(v);return /^[=+\-@]/.test(s)?"'"+s:s}

function exportList(fmtType){
  const list=State.currentList();
  if(!list.length){toast("Nothing to export","warn");return}
  const name=`gitlink-${State.S.login}-${State.S.view}${State.isFiltered()?"-filtered":""}`;
  let blob,filename;
  if(fmtType==="csv"){
    const rows=[["login","profile_url"],...list.map(u=>[csvCell(u.login),csvCell(u.html_url||"")])];
    const csv=rows.map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(",")).join("\r\n");
    blob=new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"});filename=name+".csv";
  }else if(fmtType==="json"){
    blob=new Blob([JSON.stringify(list.map(u=>({login:u.login,url:u.html_url})),null,2)],{type:"application/json"});filename=name+".json";
  }else if(fmtType==="md"){
    const md="| login | profile |\n|---|---|\n"+list.map(u=>`| @${u.login} | ${u.html_url||""} |`).join("\n");
    blob=new Blob([md],{type:"text/markdown"});filename=name+".md";
  }else if(fmtType==="bundle"){
    const S=State.S;
    const bundle={
      gitlinkBundle:1,login:S.login,generatedAt:new Date().toISOString(),
      followers:S.followers.map(u=>u.login),following:S.following.map(u=>u.login),
      mutual:S.mutual?S.mutual.map(u=>u.login):null,
      notReturned:S.notReturned?S.notReturned.map(u=>u.login):null,
      fans:S.fans?S.fans.map(u=>u.login):null,
      certainty:S.certainty
    };
    blob=new Blob([JSON.stringify(bundle,null,2)],{type:"application/json"});filename=`${S.login}.gitlink.json`;
  }
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=filename;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
  toast(`Exported ${filename}`,"ok");
}

function initDropdown(root,btn,menu,onSelect){
  function open(){root.classList.add("open");btn.setAttribute("aria-expanded","true");menu.hidden=false;
    const sel=menu.querySelector('[aria-selected="true"]')||menu.querySelector(".dd-opt");
    if(sel)sel.focus()}
  function close(returnFocus){root.classList.remove("open");btn.setAttribute("aria-expanded","false");menu.hidden=true;if(returnFocus)btn.focus()}
  btn.addEventListener("click",()=>menu.hidden?open():close(false));
  menu.addEventListener("keydown",e=>{
    const opts=[...menu.querySelectorAll(".dd-opt")];
    const i=opts.indexOf(document.activeElement);
    if(e.key==="ArrowDown"){e.preventDefault();(opts[i+1]||opts[0]).focus()}
    else if(e.key==="ArrowUp"){e.preventDefault();(opts[i-1]||opts[opts.length-1]).focus()}
    else if(e.key==="Escape"){e.preventDefault();close(true)}
    else if(e.key==="Enter"||e.key===" "){e.preventDefault();document.activeElement.click()}
  });
  menu.querySelectorAll(".dd-opt").forEach(opt=>{
    opt.addEventListener("click",()=>{onSelect(opt);close(true)});
  });
  document.addEventListener("click",e=>{
    if(!root.contains(e.target))close(false);
  });
  return {close};
}

export function wireDropdowns(){
  initDropdown(els.sortDD,els.sortDDBtn,els.sortDDMenu,opt=>{
    const v=opt.dataset.value;
    els.sortDDMenu.querySelectorAll(".dd-opt").forEach(o=>o.setAttribute("aria-selected",String(o===opt)));
    els.sortDDBtn.setAttribute("aria-label","Sort: "+opt.querySelector("span").textContent);
    State.setSort(v);
  });
  initDropdown(els.exportDD,els.exportDDBtn,els.exportDDMenu,opt=>{
    if(opt.dataset.fmt==="copy")copyList();
    else if(opt.dataset.fmt==="checklist")copyChecklist();
    else exportList(opt.dataset.fmt);
  });
}

export function wireFilterCopyExport(){
  els.filter.addEventListener("input",debounce(()=>{State.setFilter(els.filter.value)},120));
  els.filter.addEventListener("input",syncFilterClear);
  $("typeSeg").addEventListener("click",e=>{
    const b=e.target.closest("[data-type]");
    if(b)State.setTypeFilter(b.dataset.type);
  });
  $("filterClear").addEventListener("click",()=>{els.filter.value="";syncFilterClear();State.setFilter("");els.filter.focus()});
  els.readout.addEventListener("click",e=>{
    if(e.target.closest("[data-rescan]")){if(State.S.login)State.analyze(State.S.login,{force:true});return}
    if(e.target.closest("[data-timeline]")){openTimeline();return}
    if(e.target.closest("[data-src-info]"))openSourcePanel();
  });
  document.addEventListener("click",e=>{
    if(e.target.closest("[data-clear-filter]")){State.clearFilters();els.filter.focus()}
  });
}
