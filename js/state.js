import {Engine} from "./engine.js";
import {Net} from "./net.js";
import {Planner} from "./planner.js";
import {Store} from "./store.js";
import {els} from "./ui/dom.js";
import {syncFilterClear, syncSortUI} from "./ui/filters.js";
import {USERNAME_RE, fmt, hideBanner, plural, showBanner, timeAgo, toast} from "./util.js";

export const State = (function(){
  const ANC_TTL = 6e5;
  const AUTO_RUN_PCT = 0.25;

  const S = {
    profile:null, login:null, analyzed:null,
    followers:[], following:[], mutual:null, notReturned:null, fans:null,
    mutualCount:null, notReturnedCount:null, fansCount:null,
    certainty:{mutual:"unknown",followers:"unknown",following:"unknown",notReturned:"unknown",fans:"unknown"},
    indeterminate:[],
    view:"mutual", sort:"default", filter:"", typeFilter:"all", resultMode:"list",
    plan:null, gen:0, scanAbort:null, scanning:false, scanProgress:null,
    changes:null, resume:null, cachedAt:null, profileStale:null, countDelta:null,
    repos:[], events:[], orgs:[], reposErr:false, eventsErr:false, orgsErr:false,
    tabState:{followers:{status:"idle"},following:{status:"idle"}},
    compareWith:null, compareData:null, compareBusy:false, compareGen:0, compareAbort:null,
    suggestions:null, suggestAbort:null
  };

  const listeners = new Set();
  function on(cb){listeners.add(cb);return ()=>listeners.delete(cb)}
  function emit(kind,payload){for(const cb of listeners)cb(kind,payload,S)}

  function syncHash(login){
    if(!login){history.replaceState(null,"",location.pathname+location.search);return}
    const parts=["u="+encodeURIComponent(login)];
    if(S.view&&S.view!=="mutual")parts.push("v="+S.view);
    if(S.filter)parts.push("q="+encodeURIComponent(S.filter));
    if(S.sort&&S.sort!=="default")parts.push("s="+S.sort);
    history.replaceState(null,"",location.pathname+location.search+"#"+parts.join("&"));
  }
  function applyHashState(){
    const q=new URLSearchParams(location.hash.replace(/^#/,""));
    const v=q.get("v"),f=q.get("q"),so=q.get("s");
    if(["mutual","followers","following","notReturned","fans"].includes(v))S.view=v;
    if(f)S.filter=f;
    if(["az","za"].includes(so))S.sort=so;
    if(f)els.filter.value=f;
    syncFilterClear();
    syncSortUI();
  }
  function hashUser(){
    const m=location.hash.match(/^#u=([^&]+)/);
    try{return m?decodeURIComponent(m[1]):null}catch{return null}
  }

  function resetResults(){
    S.followers=[];S.following=[];S.mutual=null;S.notReturned=null;S.fans=null;
    S.mutualCount=null;S.notReturnedCount=null;S.fansCount=null;
    S.certainty={mutual:"unknown",followers:"unknown",following:"unknown",notReturned:"unknown",fans:"unknown"};
    S.indeterminate=[];
    S.repos=[];S.events=[];S.orgs=[];S.reposErr=S.eventsErr=S.orgsErr=false;
    S.plan=null;S.changes=null;S.resume=null;S.suggestions=null;S.cachedAt=null;S.profileStale=null;S.countDelta=null;
    S.tabState={followers:{status:"idle"},following:{status:"idle"}};
    closeCompare();
  }

  async function loadAncillary(login,signal,gen,force){
    const key="anc:"+login.toLowerCase();
    if(!force){
      const hit=await Store.getMeta(key,null);
      if(S.gen!==gen||signal.aborted)return;
      if(hit&&Date.now()-hit.t<ANC_TTL){
        S.repos=hit.repos||[];S.events=hit.events||[];S.orgs=hit.orgs||[];
        emit("repos");emit("events");emit("orgs");
        return;
      }
    }
    try{
      let top;
      try{
        const r=await Net.request(`/search/repositories?q=${encodeURIComponent("user:"+login)}&sort=stars&order=desc&per_page=30`,{signal,fresh:true,bucket:"search"});
        top=(r.body&&r.body.items)||[];
      }catch(e){
        if(e.name==="AbortError")throw e;
        const r=await Net.request(`/users/${encodeURIComponent(login)}/repos?per_page=100&sort=pushed`,{signal,fresh:true});
        top=(r.body||[]).filter(x=>!x.fork).sort((a,b)=>b.stargazers_count-a.stargazers_count).slice(0,30);
      }
      if(S.gen!==gen)return;
      S.repos=top.map(Engine.trimRepo);
    }catch(e){if(e.name==="AbortError"||S.gen!==gen)return;S.reposErr=true}
    emit("repos");
    try{
      const r=await Net.request(`/users/${encodeURIComponent(login)}/events/public?per_page=30`,{signal,fresh:true});
      if(S.gen!==gen)return;
      S.events=(r.body||[]).slice(0,12).map(Engine.trimEvent);
    }catch(e){if(e.name==="AbortError"||S.gen!==gen)return;S.eventsErr=true}
    emit("events");
    try{
      const r=await Net.request(`/users/${encodeURIComponent(login)}/orgs?per_page=12`,{signal,fresh:true});
      if(S.gen!==gen)return;
      S.orgs=(r.body||[]).map(Engine.trimOrg);
    }catch(e){if(e.name==="AbortError"||S.gen!==gen)return;S.orgsErr=true}
    emit("orgs");
    if(!S.reposErr&&!S.eventsErr&&!S.orgsErr)await Store.setMeta(key,{t:Date.now(),repos:S.repos,events:S.events,orgs:S.orgs});
  }

  async function checkCachedComplete(login){
    const fe=await Store.getEdges(login,"followers");
    const ge=await Store.getEdges(login,"following");
    const haveBoth=fe&&ge&&!fe.partial&&!ge.partial&&fe.total===S.profile.followers&&ge.total===S.profile.following;
    const updatedAt=haveBoth?Math.min(fe.updatedAt||0,ge.updatedAt||0):0;
    return {complete:!!haveBoth,fe,ge,updatedAt};
  }

  async function checkResumable(login){
    const fe=await Store.getEdges(login,"followers");
    const ge=await Store.getEdges(login,"following");
    const parts=[];
    if(fe&&fe.partial&&fe.pagesFetched>0)parts.push({kind:"followers",pagesFetched:fe.pagesFetched,pagesTotal:fe.pagesTotal});
    if(ge&&ge.partial&&ge.pagesFetched>0)parts.push({kind:"following",pagesFetched:ge.pagesFetched,pagesTotal:ge.pagesTotal});
    return parts.length?parts:null;
  }

  function diffCounts(prev,next,at){
    const f=(next.followers||0)-(prev.followers||0);
    const g=(next.following||0)-(prev.following||0);
    if(!f&&!g)return null;
    return {followers:f,following:g,since:at};
  }

  function announceDelta(){
    const d=S.countDelta;
    if(!d)return;
    const parts=[];
    if(d.followers)parts.push(`${d.followers>0?"+":"−"}${fmt(Math.abs(d.followers))} follower${plural(Math.abs(d.followers),"","s")}`);
    if(d.following)parts.push(`${d.following>0?"+":"−"}${fmt(Math.abs(d.following))} following`);
    toast(`${parts.join(" · ")} since your last check`,"info",4200);
  }

  async function analyze(rawName,opts={}){
    const name=String(rawName||"").trim().replace(/^@/,"");
    hideBanner();
    if(!name){showBanner("Type a GitHub username first.");emit("focusInput");return}
    if(!USERNAME_RE.test(name)){showBanner("That doesn't look like a valid GitHub username — letters, digits and hyphens only.");return}
    if(S.scanAbort)S.scanAbort.abort();
    const ctrl=new AbortController();S.scanAbort=ctrl;
    const signal=ctrl.signal;
    const gen=++S.gen;
    S.scanning=true;
    if(S.login&&S.login.toLowerCase()!==name.toLowerCase()){
      S.filter="";S.typeFilter="all";S.sort="default";
      emit("filter");emit("sort");
    }
    resetResults();
    emit("busy",true);
    emit("skeleton");

    try{
      const previous=await Store.getProfile(name.toLowerCase());
      if(S.gen!==gen||signal.aborted)return;

      let fetched=null,fetchError=null;
      try{
        fetched=await Net.request(`/users/${encodeURIComponent(name)}`,{signal,fresh:true});
      }catch(err){
        if(err.name==="AbortError")throw err;
        fetchError=err;
      }
      if(S.gen!==gen||signal.aborted)return;

      if(fetched){
        S.profile=fetched.body;
        S.profileStale=null;
        S.countDelta=previous&&previous.data?diffCounts(previous.data,S.profile,previous.fetchedAt):null;
        await Store.putProfile(S.profile.login,S.profile);
      }else if(previous&&previous.data&&fetchError.status!==404&&fetchError.status!==401){
        S.profile=previous.data;
        S.profileStale=previous.fetchedAt;
        S.countDelta=null;
        const why=fetchError.rateLimited||fetchError instanceof Net.BudgetExhausted?fetchError.message:"Couldn't reach GitHub.";
        toast(`${why} Showing the profile saved ${timeAgo(new Date(previous.fetchedAt).toISOString())}.`,"warn",6500);
      }else{
        throw fetchError;
      }

      S.login=S.profile.login;S.analyzed=S.profile.login;
      emit("profile");
      syncHash(S.profile.login);
      Store.pushRecent(S.profile.login);
      emit("recents");
      announceDelta();

      await afterProfile(gen,signal,{force:!!opts.force});
    }catch(err){
      if(err.name==="AbortError")return;
      if(S.gen===gen){
        S.scanning=false;
        emit("busy",false);
        showBanner(err.message||"Something went wrong talking to GitHub.");
        if(!S.profile)emit("failed");
      }
    }
  }

  async function afterProfile(gen,signal,{force}={}){
    loadAncillary(S.login,signal,gen,force);
    const resumable=await checkResumable(S.login);
    if(resumable&&S.gen===gen){S.resume=resumable;emit("resume")}

    const {complete,updatedAt}=await checkCachedComplete(S.login);
    const F=S.profile.followers||0,G=S.profile.following||0;
    const remaining=Net.budget.core.remaining;
    const canRefetch=Planner.pages(F)+Planner.pages(G)<=Math.max(0,remaining-Planner.RESERVE);
    const useCache=complete&&!force&&(S.profileStale!=null||!canRefetch);
    const plan=Planner.choose({
      followers:F,
      following:G,
      budgetRemaining:remaining,
      cachedComplete:useCache
    });
    if(S.gen!==gen)return;
    S.cachedAt=plan.id==="cached"?updatedAt:null;
    S.plan=plan;
    emit("plan");

    const pct=remaining>0?plan.cost/remaining:1;
    if(plan.cost===0||pct<=AUTO_RUN_PCT){
      await runPlan(plan.id,gen,signal);
    }else{
      S.scanning=false;
      emit("busy",false);
      emit("planPending");
    }
  }

  async function runPlan(strategyId,gen,signal){
    gen=gen||S.gen;
    signal=signal||S.scanAbort.signal;
    const F=S.profile.followers||0, G=S.profile.following||0;
    let strategy=S.plan;
    if(strategyId==="full")strategy={id:"full",name:Planner.NAMES.full,cost:Planner.pages(F)+Planner.pages(G),views:Planner.viewsFor("full",F,G),pagesFollowers:Planner.pages(F),pagesFollowing:Planner.pages(G)};
    else if(strategyId==="browse")strategy={id:"browse",name:Planner.NAMES.browse,cost:1,views:Planner.viewsFor("browse",F,G),pagesFollowers:Planner.pages(F),pagesFollowing:Planner.pages(G)};
    else strategy=S.plan&&S.plan.id===strategyId?S.plan:Planner.choose({followers:F,following:G,budgetRemaining:Net.budget.core.remaining});

    S.scanning=true;
    S.scanProgress={phase:"starting",startedAt:Date.now(),spent:0,budgetAtStart:Net.budget.core.remaining};
    emit("busy",true);
    emit("scanStart",strategy);

    try{
      const result=await Engine.runStrategy(S.profile,strategy,{
        signal,
        onProgress:p=>{S.scanProgress=Object.assign({},S.scanProgress,p,{spent:S.scanProgress.budgetAtStart-Net.budget.core.remaining});emit("scanProgress")}
      });
      if(S.gen!==gen)return;
      Object.assign(S,{
        followers:result.followers.length?result.followers:S.followers,
        following:result.following.length?result.following:S.following,
        mutual:result.mutual,notReturned:result.notReturned,fans:result.fans,
        mutualCount:result.mutualCount,notReturnedCount:result.notReturnedCount,fansCount:result.fansCount,
        certainty:result.certainty,
        indeterminate:result.indeterminate||[]
      });
      if(result.followers.length)S.tabState.followers={status:"complete"};
      if(result.following.length)S.tabState.following={status:"complete"};
      S.plan=null;
      S.resume=null;
      if(strategy.id!=="cached")S.cachedAt=null;
      await computeChanges();
      S.scanning=false;
      emit("busy",false);
      emit("results");
    }catch(err){
      if(S.gen!==gen)return;
      S.scanning=false;
      emit("busy",false);
      if(err.name==="AbortError")return;
      if(err instanceof Net.BudgetExhausted){
        toast("Out of budget. Progress saved.","warn",5000);
        emit("results");
        return;
      }
      showBanner(err.message||"The scan hit an error partway through.");
      emit("results");
    }
  }

  const SNAPSHOT_MIN_INTERVAL_MS = 3600000;
  const SNAPSHOT_RETAIN = 20;
  function snapSide(prev,side){
    if(!prev)return null;
    const key=side==="followers"?"followerLogins":"followingLogins";
    const flag=side==="followers"?"followersExact":"followingExact";
    const t=side==="followers"?"followersT":"followingT";
    const list=prev[key]||[];
    const exact=prev[flag]!=null?prev[flag]:list.length>0;
    return exact?{logins:list,t:prev[t]||prev.t}:null;
  }
  async function computeChanges(){
    const fx=S.certainty.followers==="exact";
    const gx=S.certainty.following==="exact";
    if(!fx&&!gx)return;
    const prev=await Store.getLatestSnapshot(S.login);
    const lower=a=>a.map(u=>u.login.toLowerCase());
    const pf=fx?snapSide(prev,"followers"):null;
    const pg=gx?snapSide(prev,"following"):null;
    if(pf||pg){
      const ch={newFollowers:0,lostFollowers:0,newFollowing:0,lostFollowing:0,since:Infinity};
      if(pf){
        const now=new Set(lower(S.followers)),old=new Set(pf.logins);
        ch.newFollowers=[...now].filter(l=>!old.has(l)).length;
        ch.lostFollowers=[...old].filter(l=>!now.has(l)).length;
        ch.since=Math.min(ch.since,pf.t);
      }
      if(pg){
        const now=new Set(lower(S.following)),old=new Set(pg.logins);
        ch.newFollowing=[...now].filter(l=>!old.has(l)).length;
        ch.lostFollowing=[...old].filter(l=>!now.has(l)).length;
        ch.since=Math.min(ch.since,pg.t);
      }
      S.changes=ch;
    }
    if(!prev||Date.now()-prev.t>SNAPSHOT_MIN_INTERVAL_MS){
      const now=Date.now();
      const carryF=snapSide(prev,"followers"),carryG=snapSide(prev,"following");
      await Store.addSnapshot(S.login,{
        followerLogins:fx?lower(S.followers):(carryF?carryF.logins:[]),
        followersExact:fx||!!carryF,
        followersT:fx?now:(carryF?carryF.t:null),
        followingLogins:gx?lower(S.following):(carryG?carryG.logins:[]),
        followingExact:gx||!!carryG,
        followingT:gx?now:(carryG?carryG.t:null)
      });
      await Store.pruneSnapshots(S.login,SNAPSHOT_RETAIN);
    }
  }

  async function resumeScan(){
    if(!S.resume)return;
    const gen=S.gen;
    const ctrl=new AbortController();S.scanAbort=ctrl;
    S.scanning=true;emit("busy",true);
    S.scanProgress={phase:"starting",startedAt:Date.now(),spent:0,budgetAtStart:Net.budget.core.remaining};
    emit("scanProgress");
    try{
      for(const kind of ["followers","following"]){
        const total=kind==="followers"?S.profile.followers:S.profile.following;
        if(!total)continue;
        const existing=await Store.getEdges(S.login,kind);
        if(existing&&!existing.partial&&existing.total===total)continue;
        const result=await Engine.fetchList(S.login,kind,total,{
          signal:ctrl.signal,
          resume:existing&&existing.partial?{pagesFetched:existing.pagesFetched,items:existing.users,cursor:existing.cursor}:null,
          onPage:p=>{S.scanProgress=Object.assign({},S.scanProgress,{phase:kind},p,{spent:S.scanProgress.budgetAtStart-Net.budget.core.remaining});emit("scanProgress")}
        });
        if(S.gen!==gen)return;
        S[kind]=result.items;
        S.tabState[kind]={status:"complete"};
      }
      S.resume=null;
      S.scanning=false;
      S.cachedAt=null;
      const F=S.profile.followers||0,G=S.profile.following||0;
      S.plan=Planner.choose({followers:F,following:G,budgetRemaining:Net.budget.core.remaining,cachedComplete:true});
      await runPlan("cached",gen,ctrl.signal);
      if(S.gen===gen)toast("Resumed scan completed","ok");
    }catch(err){
      if(S.gen!==gen)return;
      S.scanning=false;emit("busy",false);
      if(err.name==="AbortError")return;
      if(err instanceof Net.BudgetExhausted)toast("Out of budget. Progress saved.","warn",5000);
      else toast("Couldn't resume the scan — try again shortly.","warn");
      emit("results");
    }
  }
  function dismissResume(){S.resume=null;emit("resume")}

  function derivedSource(view){
    if((view==="fans"||view==="notReturned")&&!S.mutual)return null;
    if(view==="fans"){
      if(S.certainty.fans!=="countOnly")return null;
      const mutualSet=new Set((S.mutual||[]).map(u=>u.login.toLowerCase()));
      return {source:"followers",predicate:u=>!mutualSet.has(u.login.toLowerCase())};
    }
    if(view==="notReturned"){
      if(S.certainty.notReturned!=="countOnly")return null;
      const mutualSet=new Set((S.mutual||[]).map(u=>u.login.toLowerCase()));
      return {source:"following",predicate:u=>!mutualSet.has(u.login.toLowerCase())};
    }
    return null;
  }

  async function loadTabBrowse(view){
    if(!S.profile)return;
    if(view==="followers"||view==="following"){
      const kind=view;
      const total=kind==="followers"?S.profile.followers:S.profile.following;
      if(!total){S.tabState[kind]={status:"complete"};emit("tab",kind);return}
      const existing=await Store.getEdges(S.login,kind);
      if(existing&&!existing.partial&&existing.total===total){
        S[kind]=existing.users;
        S.tabState[kind]={status:"complete"};
        emit("tab",kind);
        return;
      }
      S.tabState[kind]={status:"browsing",page:existing&&existing.partial?existing.pagesFetched:0,items:existing&&existing.partial?existing.users:[]};
      await loadMoreBrowse(kind);
      return;
    }
    const d=derivedSource(view);
    if(!d){
      S.tabState[view]={status:"unavailable"};
      emit("tab",view);
      return;
    }
    const total=d.source==="followers"?S.profile.followers:S.profile.following;
    if(!total){S[view]=[];S.tabState[view]={status:"complete"};emit("tab",view);return}
    S.tabState[view]={status:"browsing",sourcePage:0,items:[]};
    await loadMoreBrowse(view);
  }

  async function loadMoreBrowse(view){
    const st=S.tabState[view];
    if(!st||st.status!=="browsing"||st.loading)return;
    const isRaw=view==="followers"||view==="following";
    st.loading=true;emit("tab",view);
    try{
      if(isRaw){
        const kind=view;
        const res=await Engine.browsePage(S.login,kind,st.page+1,{signal:S.scanAbort&&S.scanAbort.signal});
        const seenIds=new Set(st.items.map(u=>u.id));
        st.items=st.items.concat(res.items.filter(u=>!seenIds.has(u.id)));
        st.page+=1;
        st.loading=false;
        S[kind]=st.items;
        await Store.putEdges(S.login,kind,{users:st.items,total:kind==="followers"?S.profile.followers:S.profile.following,pagesFetched:st.page,pagesTotal:Planner.pages(kind==="followers"?S.profile.followers:S.profile.following),partial:res.hasMore});
        if(!res.hasMore)st.status="complete";
      }else{
        const d=derivedSource(view);
        const res=await Engine.browsePage(S.login,d.source,st.sourcePage+1,{signal:S.scanAbort&&S.scanAbort.signal});
        st.sourcePage+=1;
        st.items=st.items.concat(res.items.filter(d.predicate));
        st.loading=false;
        S[view]=st.items;
        if(!res.hasMore)st.status="complete";
      }
      emit("tab",view);
    }catch(err){
      st.loading=false;
      if(err.name!=="AbortError")toast("Couldn't load more right now.","warn");
      emit("tab",view);
    }
  }

  function setView(v){S.view=v;emit("view");syncHash(S.login)}
  function setSort(v){S.sort=v;emit("sort");syncHash(S.login)}
  function setFilter(v){S.filter=v;emit("filter");syncHash(S.login)}
  function setTypeFilter(v){S.typeFilter=v;emit("filter")}
  function clearFilters(){S.filter="";S.typeFilter="all";emit("filter");syncHash(S.login)}
  function isFiltered(){return !!S.filter||S.typeFilter!=="all"}
  function setResultMode(m){S.resultMode=m;emit("resultMode")}

  function cancelScan(){
    if(S.scanAbort)S.scanAbort.abort();
    S.scanning=false;
    emit("busy",false);
    emit("results");
  }

  let enrichSrc=null;
  let enrichLen=-1;
  let enrichMap=new Map();
  function enrichOf(login){
    const src=S.followers;
    if(src!==enrichSrc||src.length!==enrichLen){
      enrichSrc=src;
      enrichLen=src.length;
      enrichMap=new Map();
      for(const u of src)if(u.fc!=null||u.name)enrichMap.set(u.login.toLowerCase(),u);
    }
    return enrichMap.get(login.toLowerCase())||null;
  }
  function hasEnrichment(){
    enrichOf("");
    return enrichMap.size>0;
  }

  function currentList(){
    let list=S[S.view]||[];
    if(S.typeFilter!=="all")list=list.filter(u=>(u.type||"User")===S.typeFilter);
    if(S.filter){
      const f=S.filter.toLowerCase();
      list=list.filter(u=>{
        if(u.login.toLowerCase().includes(f))return true;
        const en=enrichOf(u.login);
        return !!(en&&en.name&&en.name.toLowerCase().includes(f));
      });
    }
    if(S.sort==="az")list=[...list].sort((a,b)=>a.login.localeCompare(b.login));
    else if(S.sort==="za")list=[...list].sort((a,b)=>b.login.localeCompare(a.login));
    else if(S.sort==="fc"){
      const fc=u=>{const en=enrichOf(u.login);return en&&en.fc!=null?en.fc:-1};
      list=[...list].sort((a,b)=>fc(b)-fc(a));
    }
    return list;
  }

  async function openCompare(withLogin){
    S.compareWith=withLogin||S.compareWith;
    emit("compareOpen");
  }
  function closeCompare(){
    if(S.compareAbort)S.compareAbort.abort();
    S.compareGen++;
    S.compareWith=null;S.compareData=null;S.compareBusy=false;emit("compareClose");
  }

  async function runCompare(rawName){
    const name=String(rawName||"").trim().replace(/^@/,"");
    if(!USERNAME_RE.test(name)){toast("That doesn't look like a valid username","warn");return}
    if(name.toLowerCase()===S.login.toLowerCase()){toast("Pick a different account to compare with","warn");return}
    if(S.compareAbort)S.compareAbort.abort();
    const ctrl=new AbortController();S.compareAbort=ctrl;
    const cgen=++S.compareGen;
    const signal=ctrl.signal;
    S.compareBusy=true;S.compareWith=name;S.compareData=null;emit("compareOpen");
    try{
      const pRes=await Net.request(`/users/${encodeURIComponent(name)}`,{signal,fresh:true});
      const other=pRes.body;
      const strat=Planner.choose({followers:other.followers||0,following:other.following||0,budgetRemaining:Net.budget.core.remaining,reserve:8});
      const spare=Math.max(0,Net.budget.core.remaining-8);
      const fullCost=Planner.pages(other.followers||0)+Planner.pages(other.following||0);
      const canEnumerate=((strat.id==="cached"||strat.id==="trivial"||strat.id==="full")&&strat.cost<=spare)||fullCost<=spare;
      let otherFollowers=[],otherFollowing=[];
      if(canEnumerate){
        if((other.followers||0)>0)otherFollowers=(await Engine.fetchList(other.login,"followers",other.followers,{signal})).items;
        if(S.compareGen!==cgen)return;
        if((other.following||0)>0)otherFollowing=(await Engine.fetchList(other.login,"following",other.following,{signal})).items;
        if(S.compareGen!==cgen)return;
      }
      const otherFSet=new Set(otherFollowers.map(u=>u.login.toLowerCase()));
      const otherGSet=new Set(otherFollowing.map(u=>u.login.toLowerCase()));
      const myFollowersOk=S.certainty.followers==="exact";
      const myFollowingOk=S.certainty.following==="exact";
      let sharedFollowersCount=null,sharedFollowingCount=null;
      if(canEnumerate&&myFollowersOk){
        const myFollowersLogins=new Set(S.followers.map(u=>u.login.toLowerCase()));
        sharedFollowersCount=[...myFollowersLogins].filter(l=>otherFSet.has(l)).length;
      }
      if(canEnumerate&&myFollowingOk){
        const myFollowingLogins=new Set(S.following.map(u=>u.login.toLowerCase()));
        sharedFollowingCount=[...myFollowingLogins].filter(l=>otherGSet.has(l)).length;
      }
      const [youFollowThem,theyFollowYou]=await Promise.all([
        Net.probe(S.login,other.login,signal).catch(e=>{if(e&&e.name==="AbortError")throw e;return null}),
        Net.probe(other.login,S.login,signal).catch(e=>{if(e&&e.name==="AbortError")throw e;return null})
      ]);
      if(S.compareGen!==cgen)return;
      const myOrgLogins=new Set(S.orgs.map(o=>o.login.toLowerCase()));
      let otherOrgs=[];
      try{otherOrgs=(await Net.request(`/users/${encodeURIComponent(other.login)}/orgs?per_page=12`,{signal})).body||[]}catch(e){}
      if(S.compareGen!==cgen)return;
      const sharedOrgs=otherOrgs.filter(o=>myOrgLogins.has(o.login.toLowerCase()));

      S.compareData={
        other, youFollowThem, theyFollowYou,
        sharedFollowersCount, sharedFollowingCount,
        sharedOrgs, theirSidePartial:!canEnumerate, mySidePartial:!myFollowersOk||!myFollowingOk
      };
      S.compareBusy=false;
      emit("compareResult");
    }catch(err){
      if(err.name==="AbortError"||S.compareGen!==cgen)return;
      S.compareBusy=false;
      toast(err.message||"Couldn't load that account for comparison","warn");
      emit("compareResult");
    }
  }

  async function loadSuggestions(){
    if(!S.mutual||!S.mutual.length){toast("Need mutual connections first","warn");return}
    if(S.certainty.following!=="exact"){toast("Suggestions need your full following list — run a scan first","warn");return}
    const base=S.mutual.slice(0,Math.min(8,S.mutual.length));
    S.suggestions={loading:true,items:[]};
    emit("suggestions");
    if(S.suggestAbort)S.suggestAbort.abort();
    const ctrl=new AbortController();S.suggestAbort=ctrl;
    const signal=ctrl.signal;
    const alreadyFollowing=new Set(S.following.map(u=>u.login.toLowerCase()));
    const tally=new Map();
    try{
      for(const m of base){
        const res=await Net.request(`/users/${encodeURIComponent(m.login)}/following?per_page=100`,{signal,fresh:true});
        for(const u of (res.body||[])){
          const l=u.login.toLowerCase();
          if(l===S.login.toLowerCase())continue;
          if(alreadyFollowing.has(l))continue;
          const cur=tally.get(l)||{user:u,count:0};
          cur.count++;
          tally.set(l,cur);
        }
      }
      const items=[...tally.values()].sort((a,b)=>b.count-a.count).slice(0,8);
      S.suggestions={loading:false,items};
      emit("suggestions");
    }catch(err){
      if(err.name==="AbortError")return;
      S.suggestions={loading:false,items:[],error:true};
      emit("suggestions");
    }
  }

  async function init(){
    const u=hashUser();
    if(u){
      applyHashState();
      await Net.refreshRateLimit();
      analyze(u);
    }else{
      Net.refreshRateLimit();
    }
  }

  return {S,enrichOf,hasEnrichment,setTypeFilter,clearFilters,isFiltered,on,emit,analyze,runPlan,resumeScan,dismissResume,setView,setSort,setFilter,setResultMode,
    cancelScan,currentList,openCompare,closeCompare,runCompare,loadSuggestions,loadTabBrowse,loadMoreBrowse,
    hashUser,syncHash,init};
})();
