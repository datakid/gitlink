import {crawl} from "./crawl.js";
import {Net} from "./net.js";
import {Planner} from "./planner.js";
import {Store} from "./store.js";
import {fmt, nowMs, toast} from "./util.js";

export const Engine = (function(){
  const trimU=u=>({login:u.login,id:u.id,html_url:u.html_url,type:u.type,site_admin:!!u.site_admin});
  const trimRepo=r=>({name:r.name,html_url:r.html_url,description:r.description,language:r.language,stargazers_count:r.stargazers_count,pushed_at:r.pushed_at,fork:!!r.fork,topics:(r.topics||[]).slice(0,3)});
  const trimEvent=e=>({type:e.type,created_at:e.created_at,repo:{name:(e.repo&&e.repo.name)||(e.repository&&(e.repository.full_name||e.repository.name))||""},payload:{size:e.payload&&e.payload.size,ref:e.payload&&e.payload.ref,ref_type:e.payload&&e.payload.ref_type,action:e.payload&&e.payload.action,merged:!!(e.payload&&e.payload.pull_request&&e.payload.pull_request.merged)}});
  const trimOrg=o=>({login:o.login,id:o.id,avatar_url:o.avatar_url});

  let worker=null, workerFailed=false, workerSeq=0;
  const workerPending=new Map();

  function workerSource(){
    return `self.onmessage=function(e){
      var id=e.data.id, a=e.data.a, b=e.data.b;
      var setB=new Set(b);
      var mutual=[], onlyA=[];
      for(var i=0;i<a.length;i++){
        if(setB.has(a[i]))mutual.push(a[i]);else onlyA.push(a[i]);
      }
      var setA=new Set(a);
      var onlyB=[];
      for(var j=0;j<b.length;j++){
        if(!setA.has(b[j]))onlyB.push(b[j]);
      }
      postMessage({id:id,mutual:mutual,onlyA:onlyA,onlyB:onlyB});
    };`;
  }

  function ensureWorker(){
    if(worker||workerFailed)return worker;
    try{
      const blob=new Blob([workerSource()],{type:"application/javascript"});
      const url=URL.createObjectURL(blob);
      worker=new Worker(url);
      worker.onmessage=e=>{
        const p=workerPending.get(e.data.id);
        if(p){workerPending.delete(e.data.id);p.resolve(e.data)}
      };
      worker.onerror=()=>{
        workerFailed=true;
        worker=null;
        for(const p of workerPending.values())intersectMainThread(p.a,p.b).then(p.resolve);
        workerPending.clear();
      };
    }catch(e){workerFailed=true;worker=null}
    return worker;
  }

  async function intersectMainThread(a,b,onProgress){
    const setB=new Set(b);
    const mutual=[],onlyA=[];
    let i=0;
    while(i<a.length){
      const start=nowMs();
      while(i<a.length&&nowMs()-start<8){
        const v=a[i];
        if(setB.has(v))mutual.push(v);else onlyA.push(v);
        i++;
      }
      if(onProgress)onProgress(i/a.length*0.5);
      await new Promise(r=>setTimeout(r,0));
    }
    const setA=new Set(a);
    const onlyB=[];
    let j=0;
    while(j<b.length){
      const start=nowMs();
      while(j<b.length&&nowMs()-start<8){
        if(!setA.has(b[j]))onlyB.push(b[j]);
        j++;
      }
      if(onProgress)onProgress(0.5+j/b.length*0.5);
      await new Promise(r=>setTimeout(r,0));
    }
    return{mutual,onlyA,onlyB};
  }

  function intersect(loginsA,loginsB,onProgress){
    const a=loginsA.map(s=>s.toLowerCase());
    const b=loginsB.map(s=>s.toLowerCase());
    const w=ensureWorker();
    if(w){
      const id=++workerSeq;
      return new Promise(resolve=>{
        workerPending.set(id,{resolve,a,b});
        w.postMessage({id,a,b});
      });
    }
    return intersectMainThread(a,b,onProgress);
  }

  const GQL_FOLLOWERS=`query($login:String!,$after:String){user(login:$login){followers(first:100,after:$after){totalCount pageInfo{hasNextPage endCursor} nodes{databaseId login name isHireable followers(first:1){totalCount}}}}}`;
  const trimG=n=>({login:n.login,id:n.databaseId,html_url:"https://github.com/"+n.login,type:"User",site_admin:false,name:n.name||"",fc:n.followers?n.followers.totalCount:null,hire:!!n.isHireable});
  let gqlOff=false;
  let gqlTok=null;

  async function fetchListGql(login,total,{signal,onPage,resume}={}){
    const pagesTotal=Planner.pages(total);
    const cont=!!(resume&&resume.cursor&&resume.items);
    let items=cont?resume.items.slice():[];
    let cursor=cont?resume.cursor:null;
    let pages=cont?resume.pagesFetched:0;
    let progressed=false;
    const seen=new Set(items.map(u=>u.id));
    if(pagesTotal===0)return{items:[],pagesFetched:0,pagesTotal:0,partial:false};
    try{
      for(;;){
        const d=await Net.graphql(GQL_FOLLOWERS,{login,after:cursor},{signal});
        const c=d&&d.user&&d.user.followers;
        if(!c)throw new Error("GraphQL returned no followers.");
        for(const n of c.nodes||[]){
          if(!n||seen.has(n.databaseId))continue;
          seen.add(n.databaseId);
          items.push(trimG(n));
        }
        pages+=1;
        progressed=true;
        cursor=c.pageInfo.endCursor;
        const isLast=!c.pageInfo.hasNextPage;
        const shown=Math.max(pagesTotal,pages);
        if(isLast||pages%10===0){
          await Store.putEdges(login,"followers",{users:items,total,pagesFetched:pages,pagesTotal:shown,partial:!isLast,cursor});
        }
        if(onPage)onPage({pagesFetched:pages,pagesTotal:shown,items});
        if(isLast)break;
      }
      if(items.length!==total){
        toast(`GitHub reports ${fmt(total)} followers; the API listed ${fmt(items.length)} (hidden or suspended accounts are excluded).`,"info",9000);
      }
      return{items,pagesFetched:pages,pagesTotal:Math.max(pagesTotal,pages),partial:false};
    }catch(err){
      if(progressed){
        await Store.putEdges(login,"followers",{users:items,total,pagesFetched:pages,pagesTotal,partial:true,cursor});
        err.partialItems=items;
      }
      err.gqlProgressed=progressed;
      throw err;
    }
  }

  async function fetchList(login,kind,total,opts={}){
    const tok=Net.getToken();
    if(tok!==gqlTok){gqlTok=tok;gqlOff=false}
    if(kind==="followers"&&tok&&!gqlOff){
      try{
        return await fetchListGql(login,total,opts);
      }catch(err){
        if(err.name==="AbortError"||err.gqlProgressed)throw err;
        gqlOff=true;
        toast("Names and follower counts weren't available — used the standard list.","info",6000);
        opts=Object.assign({},opts,{resume:null});
      }
    }
    return fetchListRest(login,kind,total,opts);
  }

  async function fetchListRest(login,kind,total,{signal,onPage,resume}={}){
    const path=kind==="followers"?`/users/${encodeURIComponent(login)}/followers`:`/users/${encodeURIComponent(login)}/following`;
    const pagesTotal=Planner.pages(total);
    const items=resume&&resume.items?resume.items.slice():[];
    const seen=new Set(items.map(u=>u.id));
    let lastPage=resume?resume.pagesFetched:0;
    let saved=lastPage;
    if(pagesTotal===0)return{items:[],pagesFetched:0,pagesTotal:0,partial:false};
    const save=partial=>Store.putEdges(login,kind,{users:items,total,pagesFetched:lastPage,pagesTotal:Math.max(pagesTotal,lastPage),partial});
    try{
      await crawl({
        start:lastPage,
        expected:()=>pagesTotal,
        room:()=>Math.max(1,Net.budget.core.remaining-2),
        fetchPage:p=>Net.request(`${path}?per_page=100&page=${p}`,{signal,bucket:"core",fresh:true}),
        onPage(res,p){
          const page=res.body||[];
          for(const u of page){
            if(seen.has(u.id))continue;
            seen.add(u.id);
            items.push(trimU(u));
          }
          lastPage=p;
          if(onPage)onPage({pagesFetched:p,pagesTotal:Math.max(pagesTotal,p),items});
          return !res.hasNext||page.length===0;
        },
        async onWave(p,ended){
          if(!ended&&p-saved<12)return;
          saved=p;
          await save(!ended);
        }
      });
      if(items.length!==total){
        toast(`GitHub reports ${fmt(total)} ${kind}; the API listed ${fmt(items.length)} (hidden or suspended accounts are excluded).`,"info",9000);
      }
      return{items,pagesFetched:lastPage,pagesTotal:Math.max(pagesTotal,lastPage),partial:false};
    }catch(err){
      if(lastPage>0)await save(true);
      err.partialItems=items;
      throw err;
    }
  }

  async function browsePage(login,kind,page,{signal}={}){
    const path=kind==="followers"?`/users/${encodeURIComponent(login)}/followers`:`/users/${encodeURIComponent(login)}/following`;
    const res=await Net.request(`${path}?per_page=100&page=${page}`,{signal,bucket:"core",fresh:true});
    const items=(res.body||[]).map(trimU);
    return{items,hasMore:items.length===100};
  }

  async function probeSet(baseLogin,direction,targets,{signal,onProgress}={}){
    const yes=[],no=[],indeterminate=[];
    let done=0;
    const queue=targets.slice();
    const worker=async()=>{
      while(queue.length){
        if(signal&&signal.aborted)throw new DOMException("aborted","AbortError");
        const t=queue.shift();
        try{
          const follows=direction==="baseFollowsTarget"
            ? await Net.probe(baseLogin,t.login,signal)
            : await Net.probe(t.login,baseLogin,signal);
          (follows?yes:no).push(t);
        }catch(e){
          if(e.name==="AbortError")throw e;
          if(e instanceof Net.BudgetExhausted){queue.length=0;throw e}
          indeterminate.push(t);
        }
        done++;
        if(onProgress)onProgress(Math.min(1,done/targets.length));
      }
    };
    await Promise.all(Array.from({length:Math.min(8,queue.length)},worker));
    if(indeterminate.length&&!(signal&&signal.aborted)){
      queue.push(...indeterminate.splice(0));
      await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
    }
    return{yes,no,indeterminate};
  }

  async function runStrategy(profile,strategy,{signal,onProgress}={}){
    const login=profile.login;
    const F=profile.followers||0, G=profile.following||0;

    if(strategy.id==="cached"){
      const fe=await Store.getEdges(login,"followers");
      const ge=await Store.getEdges(login,"following");
      const inter=await intersect((fe&&fe.users.map(u=>u.login))||[],(ge&&ge.users.map(u=>u.login))||[]);
      return finalize({
        followers:(fe&&fe.users)||[], following:(ge&&ge.users)||[],
        mutualLogins:inter.mutual, notReturnedLogins:inter.onlyB, fansLogins:inter.onlyA,
        certainty:strategy.views
      });
    }

    if(strategy.id==="trivial"){
      const followers=F===0?[]:null;
      const following=G===0?[]:null;
      return finalize({
        followers:followers||[], following:following||[],
        mutualLogins:[], notReturnedLogins:G===0?[]:null, fansLogins:F===0?[]:null,
        mutualCount:0, notReturnedCount:G, fansCount:F,
        certainty:strategy.views
      });
    }

    if(strategy.id==="full"){
      const followers=await fetchList(login,"followers",F,{signal,onPage:p=>onProgress&&onProgress({phase:"followers",...p})});
      const following=await fetchList(login,"following",G,{signal,onPage:p=>onProgress&&onProgress({phase:"following",...p})});
      const inter=await intersect(followers.items.map(u=>u.login),following.items.map(u=>u.login),pct=>onProgress&&onProgress({phase:"compute",pct}));
      return finalize({
        followers:followers.items, following:following.items,
        mutualLogins:inter.mutual, notReturnedLogins:inter.onlyB, fansLogins:inter.onlyA,
        certainty:strategy.views
      });
    }

    if(strategy.id==="probeFollowing"){
      const following=await fetchList(login,"following",G,{signal,onPage:p=>onProgress&&onProgress({phase:"following",...p})});
      const probes=await probeSet(login,"targetFollowsBase",following.items,{signal,onProgress:pct=>onProgress&&onProgress({phase:"probe",pct})});
      return finalize({
        followers:[], following:following.items,
        mutualLogins:probes.yes.map(u=>u.login), notReturnedLogins:probes.no.map(u=>u.login),
        fansLogins:null, fansCount:Math.max(0,F-probes.yes.length),
        indeterminate:probes.indeterminate,
        certainty:strategy.views
      });
    }

    if(strategy.id==="probeFollowers"){
      const followers=await fetchList(login,"followers",F,{signal,onPage:p=>onProgress&&onProgress({phase:"followers",...p})});
      const probes=await probeSet(login,"baseFollowsTarget",followers.items,{signal,onProgress:pct=>onProgress&&onProgress({phase:"probe",pct})});
      return finalize({
        followers:followers.items, following:[],
        mutualLogins:probes.yes.map(u=>u.login), fansLogins:probes.no.map(u=>u.login),
        notReturnedLogins:null, notReturnedCount:Math.max(0,G-probes.yes.length),
        indeterminate:probes.indeterminate,
        certainty:strategy.views
      });
    }

    return finalize({
      followers:[], following:[],
      mutualLogins:null, notReturnedLogins:null, fansLogins:null,
      mutualCount:null, notReturnedCount:null, fansCount:null,
      certainty:strategy.views
    });
  }

  function finalize(r){
    const byLogin=new Map();
    for(const u of r.followers||[])byLogin.set(u.login.toLowerCase(),u);
    for(const u of r.following||[])byLogin.set(u.login.toLowerCase(),u);
    const hydrate=list=>list==null?null:list.map(l=>byLogin.get(String(l).toLowerCase())||{login:l,avatar_url:"",html_url:`https://github.com/${l}`});
    return {
      followers:r.followers||[],
      following:r.following||[],
      mutual:hydrate(r.mutualLogins),
      notReturned:hydrate(r.notReturnedLogins),
      fans:hydrate(r.fansLogins),
      mutualCount:r.mutualLogins?r.mutualLogins.length:r.mutualCount,
      notReturnedCount:r.notReturnedLogins?r.notReturnedLogins.length:r.notReturnedCount,
      fansCount:r.fansLogins?r.fansLogins.length:r.fansCount,
      indeterminate:r.indeterminate||[],
      certainty:r.certainty
    };
  }

  return {intersect,fetchList,browsePage,probeSet,runStrategy,trimU,trimRepo,trimEvent,trimOrg};
})();
