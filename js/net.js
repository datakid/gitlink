import {tok} from "./ui/rail.js";
import {API, APIV, jitter, nowMs, sleep} from "./util.js";

export const Net = (function(){
  const TOKEN_KEY = "gl-token";
  const listeners = new Set();
  const budget = {
    core:{remaining:60,limit:60,reset:0},
    search:{remaining:10,limit:10,reset:0}
  };
  let apiVersionHeaderOk = true;
  let inFlight = 0;
  const MAX_INFLIGHT = 8;
  const waitQueue = [];
  const PACE_PER_MIN = 450;
  const PACE_CAPACITY = 8;
  let paceTokens = PACE_CAPACITY;
  let paceLast = nowMs();

  function getToken(){try{return localStorage.getItem(TOKEN_KEY)||""}catch(e){return ""}}
  function setToken(t){try{t?localStorage.setItem(TOKEN_KEY,t):localStorage.removeItem(TOKEN_KEY)}catch(e){}}
  function hasToken(){return !!getToken()}

  function emit(){for(const cb of listeners)cb(budget)}
  function onBudgetChange(cb){listeners.add(cb);return ()=>listeners.delete(cb)}

  function refillPacer(){
    const t=nowMs();
    const elapsed=t-paceLast;
    paceLast=t;
    paceTokens=Math.min(PACE_CAPACITY,paceTokens+elapsed*(PACE_PER_MIN/60000));
  }
  async function paceGate(signal){
    for(;;){
      refillPacer();
      if(paceTokens>=1){paceTokens-=1;return}
      const need=(1-paceTokens)/(PACE_PER_MIN/60000);
      await sleep(Math.max(4,need),signal);
    }
  }
  async function acquireSlot(signal){
    if(inFlight<MAX_INFLIGHT){inFlight++;return}
    await new Promise((resolve,reject)=>{
      const entry={resolve,reject};
      waitQueue.push(entry);
      if(signal)signal.addEventListener("abort",()=>{
        const i=waitQueue.indexOf(entry);
        if(i>=0){waitQueue.splice(i,1);reject(new DOMException("aborted","AbortError"))}
      },{once:true});
    });
    inFlight++;
  }
  function releaseSlot(){
    inFlight--;
    const next=waitQueue.shift();
    if(next)next.resolve();
  }

  function readRate(res,bucket){
    const rem=res.headers.get("x-ratelimit-remaining");
    if(rem===null)return;
    const prev=budget[bucket];
    const next={
      remaining:parseInt(rem,10),
      limit:parseInt(res.headers.get("x-ratelimit-limit"),10)||prev.limit,
      reset:parseInt(res.headers.get("x-ratelimit-reset"),10)||0
    };
    if(next.reset===prev.reset&&next.limit===prev.limit)next.remaining=Math.min(prev.remaining,next.remaining);
    budget[bucket]=next;
    emit();
  }

  function budgetFloor(bucket,cost){
    const b=budget[bucket];
    if(b.reset&&Date.now()/1000>b.reset){b.remaining=b.limit;b.reset=0;emit()}
    return b.remaining-cost>=2;
  }

  class BudgetExhausted extends Error{constructor(bucket){const mins=estimatedMinutesToReset(bucket);super(`This hour's ${bucket==="search"?"search":"GitHub"} requests are used up${mins?` — they reset in about ${mins} min`:""}. A token raises the limit to 5,000 an hour.`);this.bucket=bucket;this.name="BudgetExhausted"}}

  async function rawFetch(path,init){
    const headers=Object.assign({},init.headers);
    if(apiVersionHeaderOk)headers["X-GitHub-Api-Version"]=APIV;
    let res;
    try{
      res=await fetch(path,Object.assign({},init,{headers}));
    }catch(err){
      if(apiVersionHeaderOk&&err instanceof TypeError){
        apiVersionHeaderOk=false;
        delete headers["X-GitHub-Api-Version"];
        return await fetch(path,Object.assign({},init,{headers}));
      }
      throw err;
    }
    if(res.status===400&&apiVersionHeaderOk){
      const t=await res.clone().text().catch(()=>"");
      if(/version/i.test(t)){
        apiVersionHeaderOk=false;
        delete headers["X-GitHub-Api-Version"];
        return await fetch(path,Object.assign({},init,{headers}));
      }
    }
    return res;
  }

  async function request(path,{signal,bucket="core",method="GET",fresh=false,accept="application/vnd.github+json"}={}){
    if(!budgetFloor(bucket,1))throw new BudgetExhausted(bucket);
    let attempt=0;
    for(;;){
      await paceGate(signal);
      await acquireSlot(signal);
      try{
        const headers={"Accept":accept};
        const tok=getToken();
        if(tok)headers.Authorization="Bearer "+tok;
        let res;
        try{
          res=await rawFetch(API+path,{signal,headers,method,cache:fresh?"no-cache":"default"});
        }catch(err){
          if(err&&err.name==="AbortError")throw err;
          const e=new Error("Couldn't reach GitHub — check your connection and try again.");
          e.network=true;
          throw e;
        }
        readRate(res,bucket);
        if(res.ok){
          const body=res.status===204?[]:await res.json();
          const link=res.headers.get("link")||"";
          const last=link.match(/[?&]page=(\d+)[^>]*>;\s*rel="last"/);
          return{status:res.status,body,hasNext:/rel="next"/.test(link),last:last?+last[1]:0};
        }
        if(res.status===404){const e=new Error("That GitHub account doesn't exist or isn't public.");e.status=404;throw e}
        if(res.status===401){const e=new Error("Your token was rejected by GitHub — check it or remove it to continue without one.");e.status=401;throw e}
        if(res.status===403||res.status===429){
          if(res.headers.get("x-ratelimit-remaining")==="0"){
            const mins=estimatedMinutesToReset(bucket);
            const e=new Error(`GitHub's hourly request limit is used up${mins?` — it resets in about ${mins} min`:""}. A token raises it to 5,000 an hour.`);
            e.status=res.status;e.rateLimited=true;throw e;
          }
          if(attempt>=4){const e=new Error("GitHub is throttling requests — try again shortly.");e.status=res.status;throw e}
          const retryAfter=parseInt(res.headers.get("retry-after"),10);
          const wait=retryAfter>0?Math.min(60000,retryAfter*1000):jitter(Math.min(60000,2000*Math.pow(2,attempt)));
          attempt++;
          await sleep(wait,signal);
          continue;
        }
        if(res.status>=500&&attempt<3){
          await sleep(jitter(800*Math.pow(2,attempt++)),signal);
          continue;
        }
        const e=new Error(`GitHub API error (${res.status}).`);
        e.status=res.status;
        throw e;
      }finally{
        releaseSlot();
      }
    }
  }

  async function probe(login,target,signal){
    if(!budgetFloor("core",1))throw new BudgetExhausted("core");
    await paceGate(signal);
    await acquireSlot(signal);
    try{
      const headers={"Accept":"application/vnd.github+json"};
      const tok=getToken();
      if(tok)headers.Authorization="Bearer "+tok;
      const res=await rawFetch(`${API}/users/${encodeURIComponent(login)}/following/${encodeURIComponent(target)}`,{signal,headers,cache:"no-cache"});
      readRate(res,"core");
      if(res.status===204)return true;
      if(res.status===404)return false;
      if(res.status===401){const e=new Error("Your token was rejected by GitHub.");e.status=401;throw e}
      const e=new Error("indeterminate probe response");e.indeterminate=true;throw e;
    }finally{
      releaseSlot();
    }
  }

  async function search(query,signal){
    if(!budgetFloor("search",1))throw new BudgetExhausted("search");
    await acquireSlot(signal);
    try{
      const headers={"Accept":"application/vnd.github+json"};
      const tok=getToken();
      if(tok)headers.Authorization="Bearer "+tok;
      const res=await rawFetch(`${API}/search/users?q=${encodeURIComponent(query)}&per_page=8`,{signal,headers});
      readRate(res,"search");
      if(!res.ok){if(res.status===403)throw new BudgetExhausted("search");return{items:[]}}
      return await res.json();
    }finally{
      releaseSlot();
    }
  }

  async function refreshRateLimit(signal){
    try{
      const headers={"Accept":"application/vnd.github+json"};
      const tok=getToken();
      if(tok)headers.Authorization="Bearer "+tok;
      const res=await rawFetch(`${API}/rate_limit`,{signal,headers});
      if(!res.ok)return;
      const j=await res.json();
      const r=j.resources||{};
      if(r.core)budget.core={remaining:r.core.remaining,limit:r.core.limit,reset:r.core.reset};
      if(r.search)budget.search={remaining:r.search.remaining,limit:r.search.limit,reset:r.search.reset};
      emit();
    }catch(e){}
  }

  function estimatedMinutesToReset(bucket){
    const r=budget[bucket].reset;
    if(!r)return null;
    return Math.max(1,Math.ceil((r*1000-Date.now())/60000));
  }

  async function graphql(query,variables,{signal}={}){
    const tok=getToken();
    if(!tok){const e=new Error("GraphQL needs a token.");e.noToken=true;throw e}
    await paceGate(signal);
    await acquireSlot(signal);
    try{
      const res=await rawFetch(`${API}/graphql`,{signal,method:"POST",headers:{"Authorization":"Bearer "+tok,"Content-Type":"application/json","Accept":"application/vnd.github+json"},body:JSON.stringify({query,variables})});
      if(res.status===401){const e=new Error("Your token was rejected by GitHub — check it or remove it to continue without one.");e.status=401;throw e}
      if(!res.ok){const e=new Error(`GitHub GraphQL error (${res.status}).`);e.status=res.status;throw e}
      const body=await res.json();
      if(body.errors&&body.errors.length){const e=new Error(body.errors[0].message||"GraphQL error.");e.gql=true;throw e}
      return body.data;
    }finally{
      releaseSlot();
    }
  }

  return {getToken,setToken,hasToken,request,graphql,probe,search,refreshRateLimit,
    onBudgetChange,budget,BudgetExhausted,estimatedMinutesToReset};
})();
