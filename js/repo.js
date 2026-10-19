import {Net} from "./net.js";

const KINDS={
  stargazers:{path:"stargazers",accept:"application/vnd.github.star+json"},
  watchers:{path:"subscribers"},
  forks:{path:"forks?sort=stargazers"},
  contributors:{path:"contributors"}
};

const enc=encodeURIComponent;
const dayFmt=new Intl.DateTimeFormat(undefined,{day:"numeric",month:"short",year:"numeric"});

export function fmtDay(v){
  const d=new Date(v);
  return isNaN(d)?"":dayFmt.format(d);
}

export function parseRepoInput(v){
  const t=String(v||"").trim();
  let m=t.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?(?:[\/?#].*)?$/i);
  if(!m)m=t.match(/^([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100})$/);
  return m?{owner:m[1],name:m[2]}:null;
}

export async function fetchRepoInfo(owner,name,signal){
  const r=await Net.request(`/repos/${enc(owner)}/${enc(name)}`,{signal,fresh:true});
  const b=r.body;
  return{
    owner:b.owner.login,name:b.name,full:b.full_name,desc:b.description||"",url:b.html_url,
    avatar:b.owner.avatar_url,lang:b.language,stars:b.stargazers_count,watchers:b.subscribers_count,
    forks:b.forks_count,issues:b.open_issues_count,pushed:b.pushed_at,archived:!!b.archived
  };
}

const trim=u=>({login:u.login,id:u.id,type:u.type,avatar_url:u.avatar_url});

export async function fetchRepoPage(owner,name,kind,page,signal){
  const k=KINDS[kind];
  const sep=k.path.includes("?")?"&":"?";
  const r=await Net.request(`/repos/${enc(owner)}/${enc(name)}/${k.path}${sep}per_page=100&page=${page}`,{signal,fresh:true,accept:k.accept});
  const raw=Array.isArray(r.body)?r.body:[];
  let items;
  if(kind==="stargazers")items=raw.filter(x=>x&&x.user).map(x=>({...trim(x.user),t:x.starred_at,note:x.starred_at?fmtDay(x.starred_at):""}));
  else if(kind==="forks")items=raw.filter(x=>x&&x.owner).map(x=>({...trim(x.owner),note:`${x.name!==name?x.name+" · ":""}\u2605 ${x.stargazers_count}`,href:x.html_url}));
  else if(kind==="contributors")items=raw.filter(x=>x&&x.login).map(x=>({...trim(x),note:`${new Intl.NumberFormat().format(x.contributions||0)} commits`}));
  else items=raw.filter(x=>x&&x.login).map(trim);
  return{items,hasNext:r.hasNext};
}
