import {openRepo} from "./ui/repomode.js";
import {setMode} from "./ui/rail.js";
import {initStars} from "./ui/stars.js";
import {initSuperfans} from "./ui/superfans.js";
import {Net} from "./net.js";
import {State} from "./state.js";
import {cacheEls, els} from "./ui/dom.js";
import {syncFilterClear, syncSortUI, wireDropdowns, wireFilterCopyExport} from "./ui/filters.js";
import {initGraph} from "./ui/graph.js";
import {initVirtualizer, renderTabs, renderView, resetListScroll} from "./ui/list.js";
import {renderCompare, renderSuggestions} from "./ui/panels.js";
import {focusSearch, renderMeter, renderPlanCard, renderProfile, renderProgress, renderRecents, renderResume, renderStats, setBusy, showSkeletons, syncInputs, theme, tok, updateReadout} from "./ui/rail.js";
import {renderActivity, renderOrgs, renderRepos} from "./ui/repo.js";
import {wireCacheInspector, wireCmdk, wireCompare, wireKeyboard, wireProgressAndResume, wireResultMode, wireSearch, wireSuggestions, wireTabs} from "./ui/wire.js";
import {$} from "./util.js";

function dispatch(kind,payload){
  switch(kind){
    case "busy": setBusy(State.S.scanning);break;
    case "skeleton": showSkeletons();break;
    case "failed": setMode("landing");break;
    case "profile": renderProfile(State.S.profile);syncInputs();break;
    case "recents": renderRecents();break;
    case "plan": renderPlanCard();updateReadout();break;
    case "planPending": renderPlanCard();updateReadout();break;
    case "scanStart": renderPlanCard();renderProgress();updateReadout();break;
    case "scanProgress": renderProgress();break;
    case "resume": renderResume();break;
    case "results":
      renderProgress();renderPlanCard();renderResume();renderStats();
      renderView();renderRepos();renderOrgs();renderActivity();renderSuggestions();
      break;
    case "view": resetListScroll();renderStats();renderView();renderSuggestions();break;
    case "sort": syncSortUI();resetListScroll();renderView();break;
    case "filter": if(els.filter.value!==State.S.filter)els.filter.value=State.S.filter;syncFilterClear();resetListScroll();renderView();break;
    case "resultMode": break;
    case "tab": if(State.S.view===payload)renderView();break;
    case "repos": renderRepos();break;
    case "events": renderActivity();break;
    case "orgs": renderOrgs();break;
    case "compareOpen": renderCompare();break;
    case "compareResult": renderCompare();break;
    case "compareClose": renderCompare();break;
    case "suggestions": renderSuggestions();break;
    case "focusInput": focusSearch();break;
  }
}

function boot(){
  cacheEls();
  theme.init();
  tok.init();
  initVirtualizer();
  initGraph();
  wireDropdowns();
  wireTabs();
  wireSearch();
  wireFilterCopyExport();
  wireResultMode();
  wireProgressAndResume();
  wireCompare();
  wireSuggestions();
  wireCacheInspector();
  wireCmdk();
  wireKeyboard();
  initStars();
  initSuperfans();
  renderRecents();
  Net.onBudgetChange(()=>{renderMeter();if(State.S.plan&&!State.S.scanning)renderPlanCard();if(State.S.scanning)renderProgress()});
  new ResizeObserver(()=>{if(State.S.profile)renderTabs()}).observe($("tabs"));
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{if(State.S.profile)renderTabs()});
  window.addEventListener("hashchange",()=>{
    const u=State.hashUser();
    if(u&&(!State.S.login||u.toLowerCase()!==State.S.login.toLowerCase()))State.analyze(u);
  });
  State.on((kind,payload)=>dispatch(kind,payload));
  State.init();
  const rm=location.hash.match(/^#r=([^/&]+)\/([^&]+)/);
  if(rm)openRepo({owner:decodeURIComponent(rm[1]),name:decodeURIComponent(rm[2])});
}

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);
else boot();
