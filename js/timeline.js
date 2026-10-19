import {Store} from "./store.js";

function sideOf(snap,side){
  if(!snap)return null;
  const key=side==="followers"?"followerLogins":"followingLogins";
  const flag=side==="followers"?"followersExact":"followingExact";
  const stamp=side==="followers"?"followersT":"followingT";
  const list=snap[key]||[];
  const exact=snap[flag]!=null?snap[flag]:list.length>0;
  return exact?{logins:list,t:snap[stamp]||snap.t}:null;
}

function diff(a,b,side,t,pending){
  if(!a||!b)return null;
  const prev=new Set(a.logins),now=new Set(b.logins);
  const added=b.logins.filter(l=>!prev.has(l));
  const removed=a.logins.filter(l=>!now.has(l));
  if(!added.length&&!removed.length)return null;
  return{t,side,pending:!!pending,added,removed};
}

export async function buildTimeline(login,current){
  const snaps=await Store.getSnapshots(login);
  const events=[];
  for(let i=1;i<snaps.length;i++){
    for(const side of ["followers","following"]){
      const a=sideOf(snaps[i-1],side),b=sideOf(snaps[i],side);
      const e=diff(a,b,side,b?b.t:snaps[i].t,false);
      if(e)events.push(e);
    }
  }
  const last=snaps.length?snaps[snaps.length-1]:null;
  if(last&&current){
    for(const side of ["followers","following"]){
      const logins=current[side];
      if(!logins)continue;
      const e=diff(sideOf(last,side),{logins,t:Date.now()},side,Date.now(),true);
      if(e)events.push(e);
    }
  }
  events.sort((x,y)=>y.t-x.t);
  return{events,snapshots:snaps.length,first:snaps.length?snaps[0].t:null};
}
