import {State} from "../state.js";
import {Store} from "../store.js";
import {els} from "./dom.js";
import {copyList, copyUrls} from "./filters.js";
import {setResultMode} from "./graph.js";
import {closeCacheInspector, closeCmdk, openCacheInspector, openCmdk, refreshCacheInspector, runCmdkSearch} from "./panels.js";
import {setMode, theme} from "./rail.js";
import {hideBanner, toast} from "../util.js";

function switchTab(view){
  State.setView(view);
}

export function wireTabs(){
  els.tabs.addEventListener("click",e=>{
    const btn=e.target.closest(".tab");
    if(btn)switchTab(btn.dataset.view);
  });
  els.stats.addEventListener("click",e=>{
    const btn=e.target.closest(".rstat");
    if(btn&&btn.dataset.view)switchTab(btn.dataset.view);
  });
}

import {discover} from "./discover.js";
import {parseRepoInput,parseRepoTab} from "../repo.js";
import {bulkCopy,closeRepoMenu,leaveRepo,openAccount,openRepo,repoTab} from "./repomode.js";

export function wireSearch(){
  function submit(value){
    const repo=parseRepoInput(value);
    if(repo)openRepo({...repo,tab:parseRepoTab(value)});
    else State.analyze(value);
  }
  discover(els.input,submit);
  discover(els.heroInput,submit);
  els.form.addEventListener("submit",e=>{e.preventDefault();submit(els.input.value)});
  els.heroForm.addEventListener("submit",e=>{e.preventDefault();submit(els.heroInput.value)});
  els.repos.addEventListener("click",e=>{
    if(e.target.closest("[data-all-repos]")&&State.S.login)openAccount({login:State.S.login});
  });
  els.recents.addEventListener("click",e=>{
    const btn=e.target.closest("[data-user]");
    if(btn)submit(btn.dataset.user);
  });
  document.querySelectorAll(".try").forEach(btn=>{
    btn.addEventListener("click",()=>submit(btn.dataset.user));
  });
  els.brandHome.addEventListener("click",()=>{
    leaveRepo();
    history.replaceState(null,"",location.pathname+location.search);
    document.title="gitlink — GitHub Social Graph";
    hideBanner();
    setMode("landing");
    els.heroInput.focus();
  });
}

export function wireResultMode(){
  els.modeList.addEventListener("click",()=>setResultMode("list"));
  els.modeGraph.addEventListener("click",()=>setResultMode("graph"));
}

export function wireProgressAndResume(){
  els.psCancel.addEventListener("click",()=>State.cancelScan());
  els.resumeGo.addEventListener("click",()=>State.resumeScan());
  els.resumeDismiss.addEventListener("click",()=>State.dismissResume());
  els.refreshBtn.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();if(State.S.login)State.analyze(State.S.login,{force:true})});
}

export function wireCompare(){
  els.compareOpenBtn.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();State.openCompare()});
  els.cmpForm.addEventListener("submit",e=>{e.preventDefault();State.runCompare(els.cmpInput.value)});
  els.cmpClose.addEventListener("click",()=>State.closeCompare());
}

export function wireSuggestions(){
  els.suggestLoad.addEventListener("click",e=>{e.preventDefault();e.stopPropagation();State.loadSuggestions()});
}

export function wireCacheInspector(){
  els.cacheBtn.addEventListener("click",openCacheInspector);
  els.ciClose.addEventListener("click",closeCacheInspector);
  els.ciScrim.addEventListener("click",e=>{if(e.target===els.ciScrim)closeCacheInspector()});
  els.ciClearAll.addEventListener("click",async()=>{
    const v=await Store.clearAll();
    if(v)toast("Cache cleared","ok");
    refreshCacheInspector();
  });
}

export function wireCmdk(){
  els.cmdkBtn.addEventListener("click",openCmdk);
  els.cmdkScrim.addEventListener("click",e=>{if(e.target===els.cmdkScrim)closeCmdk()});
  els.cmdkInput.addEventListener("input",()=>runCmdkSearch(els.cmdkInput.value.trim()));
  els.cmdkInput.addEventListener("keydown",e=>{
    const rows=[...els.cmdkList.querySelectorAll(".cmdk-row")];
    const i=rows.findIndex(r=>r.classList.contains("sel"));
    if(e.key==="ArrowDown"){e.preventDefault();if(rows[i])rows[i].classList.remove("sel");const n=rows[Math.min(rows.length-1,i+1)];if(n)n.classList.add("sel")}
    else if(e.key==="ArrowUp"){e.preventDefault();if(rows[i])rows[i].classList.remove("sel");const p=rows[Math.max(0,i-1)];if(p)p.classList.add("sel")}
    else if(e.key==="Enter"){const sel=rows[i]||rows[0];if(sel){closeCmdk();State.analyze(sel.dataset.login)}}
  });
}

function isTypingTarget(t){return t&&((t.tagName==="INPUT"&&t.type!=="checkbox")||t.tagName==="TEXTAREA"||t.isContentEditable)}

export function wireKeyboard(){
  document.addEventListener("keydown",e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){
      e.preventDefault();
      if(els.cmdkScrim.hidden)openCmdk();else closeCmdk();
      return;
    }
    if(e.key==="Escape"){
      if(!els.cmdkScrim.hidden){closeCmdk();return}
      if(!els.ciScrim.hidden){closeCacheInspector();return}
      if(closeRepoMenu())return;
      if(!els.sortDDMenu.hidden){els.sortDDBtn.click();return}
      if(!els.exportDDMenu.hidden){els.exportDDBtn.click();return}
      if(document.activeElement===els.filter&&els.filter.value){els.filter.value="";State.setFilter("");return}
      if(isTypingTarget(document.activeElement))document.activeElement.blur();
      return;
    }
    if(e.metaKey||e.ctrlKey||e.altKey||isTypingTarget(e.target))return;
    if(e.key==="/"){
      e.preventDefault();
      (document.body.dataset.mode==="workspace"?els.filter:document.body.dataset.mode==="repo"?els.input:els.heroInput).focus();
      return;
    }
    if(document.body.dataset.mode==="repo"){
      if(/^[1-8]$/.test(e.key))repoTab(+e.key-1);
      else if(["c","u"].includes(e.key.toLowerCase()))bulkCopy();
      else if(e.key.toLowerCase()==="t")theme.cycle();
      else if(e.key==="?")toast("1–8 tabs · C copy URLs · Shift-click selects a range · / search · T theme","info",4200);
      return;
    }
    if(!State.S.profile||document.body.dataset.mode!=="workspace")return;
    if(["1","2","3","4","5"].includes(e.key)){
      const order=["mutual","followers","following","notReturned","fans"];
      switchTab(order[+e.key-1]);
    }else if(e.key.toLowerCase()==="g"){
      setResultMode(State.S.resultMode==="list"?"graph":"list");
    }else if(e.key.toLowerCase()==="c"){
      copyList();
    }else if(e.key.toLowerCase()==="u"){
      copyUrls();
    }else if(e.key.toLowerCase()==="s"){
      e.preventDefault();
      els.exportDDBtn.click();
    }else if(e.key.toLowerCase()==="t"){
      theme.cycle();
    }else if(e.key==="?"){
      toast("/ search · 1–5 views · G graph · C copy usernames · U copy URLs · S export · ⌘K palette · T theme","info",4200);
    }
  });
}
