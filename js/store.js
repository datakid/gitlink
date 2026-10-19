export const Store = (function(){
  const DB_NAME = "gitlink";
  const DB_VERSION = 1;
  const SCHEMA_VERSION = 1;
  let dbPromise = null;

  function open(){
    if(dbPromise)return dbPromise;
    dbPromise=new Promise((resolve,reject)=>{
      if(!("indexedDB" in window)){reject(new Error("no-idb"));return}
      const req=indexedDB.open(DB_NAME,DB_VERSION);
      req.onupgradeneeded=()=>{
        const db=req.result;
        if(!db.objectStoreNames.contains("profiles"))db.createObjectStore("profiles",{keyPath:"login"});
        if(!db.objectStoreNames.contains("edges"))db.createObjectStore("edges",{keyPath:"id"});
        if(!db.objectStoreNames.contains("snapshots")){
          const s=db.createObjectStore("snapshots",{keyPath:"seq",autoIncrement:true});
          s.createIndex("login","login",{unique:false});
        }
        if(!db.objectStoreNames.contains("meta"))db.createObjectStore("meta",{keyPath:"key"});
      };
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    return dbPromise;
  }

  function tx(store,mode){return open().then(db=>db.transaction(store,mode).objectStore(store))}
  function reqToPromise(req){return new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)})}

  async function safe(fn,fallback){
    try{return await fn()}catch(e){return fallback}
  }

  function edgeId(login,kind){return login.toLowerCase()+":"+kind}

  async function getProfile(login){
    return safe(async()=>{
      const s=await tx("profiles","readonly");
      const r=await reqToPromise(s.get(login.toLowerCase()));
      return r||null;
    },null);
  }
  async function putProfile(login,data){
    return safe(async()=>{
      const s=await tx("profiles","readwrite");
      await reqToPromise(s.put({login:login.toLowerCase(),data,fetchedAt:Date.now()}));
      return true;
    },false);
  }

  async function getEdges(login,kind){
    return safe(async()=>{
      const s=await tx("edges","readonly");
      const r=await reqToPromise(s.get(edgeId(login,kind)));
      return r||null;
    },null);
  }
  async function putEdges(login,kind,record){
    return safe(async()=>{
      const s=await tx("edges","readwrite");
      await reqToPromise(s.put(Object.assign({id:edgeId(login,kind),login:login.toLowerCase(),kind,updatedAt:Date.now()},record)));
      return true;
    },false);
  }
  async function deleteEdges(login,kind){
    return safe(async()=>{
      const s=await tx("edges","readwrite");
      await reqToPromise(s.delete(edgeId(login,kind)));
      return true;
    },false);
  }

  async function addSnapshot(login,sides){
    return safe(async()=>{
      const s=await tx("snapshots","readwrite");
      await reqToPromise(s.add(Object.assign({login:login.toLowerCase(),t:Date.now()},sides)));
      return true;
    },false);
  }
  async function getSnapshots(login){
    return safe(async()=>{
      const s=await tx("snapshots","readonly");
      const idx=s.index("login");
      const out=await reqToPromise(idx.getAll(login.toLowerCase()));
      return (out||[]).sort((a,b)=>a.t-b.t);
    },[]);
  }
  async function getLatestSnapshot(login){
    const all=await getSnapshots(login);
    return all.length?all[all.length-1]:null;
  }
  async function pruneSnapshots(login,keep){
    return safe(async()=>{
      const all=await getSnapshots(login);
      if(all.length<=keep)return true;
      const excess=all.slice(0,all.length-keep);
      const s=await tx("snapshots","readwrite");
      await Promise.all(excess.map(r=>reqToPromise(s.delete(r.seq))));
      return true;
    },false);
  }

  async function getMeta(key,fallback=null){
    return safe(async()=>{
      const s=await tx("meta","readonly");
      const r=await reqToPromise(s.get(key));
      return r?r.value:fallback;
    },fallback);
  }
  async function setMeta(key,value){
    return safe(async()=>{
      const s=await tx("meta","readwrite");
      await reqToPromise(s.put({key,value}));
      return true;
    },false);
  }

  function roughSize(obj){
    try{return JSON.stringify(obj).length}catch(e){return 0}
  }

  async function listAccounts(){
    return safe(async()=>{
      const ps=await tx("profiles","readonly");
      const profiles=await reqToPromise(ps.getAll());
      const es=await tx("edges","readonly");
      const edges=await reqToPromise(es.getAll());
      const byLogin=new Map();
      for(const p of profiles||[])byLogin.set(p.login,{login:p.login,fetchedAt:p.fetchedAt,size:roughSize(p.data),edges:0});
      for(const e of edges||[]){
        const cur=byLogin.get(e.login)||{login:e.login,fetchedAt:e.updatedAt,size:0,edges:0};
        cur.size+=roughSize(e);
        cur.edges+=1;
        cur.fetchedAt=Math.max(cur.fetchedAt||0,e.updatedAt||0);
        byLogin.set(e.login,cur);
      }
      return [...byLogin.values()].sort((a,b)=>b.fetchedAt-a.fetchedAt);
    },[]);
  }

  async function deleteAccount(login){
    return safe(async()=>{
      const l=login.toLowerCase();
      const ps=await tx("profiles","readwrite");
      await reqToPromise(ps.delete(l));
      const ms=await tx("meta","readwrite");
      await reqToPromise(ms.delete("anc:"+l));
      const es=await tx("edges","readwrite");
      await Promise.all(["followers","following"].map(k=>reqToPromise(es.delete(edgeId(l,k)))));
      const ss=await tx("snapshots","readwrite");
      const idx=ss.index("login");
      const snaps=await reqToPromise(idx.getAll(l));
      await Promise.all((snaps||[]).map(s=>reqToPromise(ss.delete(s.seq))));
      return true;
    },false);
  }

  async function clearAll(){
    return safe(async()=>{
      const db=await open();
      await Promise.all(["profiles","edges","snapshots","meta"].map(name=>
        new Promise((res,rej)=>{
          const r=db.transaction(name,"readwrite").objectStore(name).clear();
          r.onsuccess=()=>res();r.onerror=()=>rej(r.error);
        })
      ));
      return true;
    },false);
  }

  function lsGet(key,fallback){try{const v=localStorage.getItem(key);return v===null?fallback:v}catch(e){return fallback}}
  function lsSet(key,val){try{localStorage.setItem(key,val)}catch(e){}}
  function lsGetJSON(key,fallback){try{const v=localStorage.getItem(key);return v?JSON.parse(v):fallback}catch(e){return fallback}}
  function lsSetJSON(key,val){try{localStorage.setItem(key,JSON.stringify(val))}catch(e){}}

  function pushRecent(login){
    const r=lsGetJSON("gl-recent",[]).filter(u=>u.toLowerCase()!==login.toLowerCase());
    r.unshift(login);
    lsSetJSON("gl-recent",r.slice(0,6));
  }
  function getRecents(){return lsGetJSON("gl-recent",[])}

  return {open,getProfile,putProfile,getEdges,putEdges,deleteEdges,
    addSnapshot,getSnapshots,getLatestSnapshot,pruneSnapshots,getMeta,setMeta,listAccounts,deleteAccount,clearAll,
    lsGet,lsSet,lsGetJSON,lsSetJSON,pushRecent,getRecents,SCHEMA_VERSION};
})();
