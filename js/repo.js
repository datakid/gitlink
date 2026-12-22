import {Net} from "./net.js";

const STAR="application/vnd.github.star+json";
const enc=encodeURIComponent;
const dayFmt=new Intl.DateTimeFormat(undefined,{day:"numeric",month:"short",year:"numeric"});
const num=n=>new Intl.NumberFormat().format(n||0);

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

const TAB_OF={commits:"commits",commit:"commits",issues:"issues",pulls:"issues",pull:"issues",releases:"releases",tags:"releases",tree:"files",blob:"files",stargazers:"stargazers",watchers:"watchers",forks:"forks",network:"forks",graphs:"contributors"};

export function parseRepoTab(v){
  const m=String(v||"").trim().match(/github\.com\/[^\/?#]+\/[^\/?#]+\/([a-z]+)/i);
  return m&&TAB_OF[m[1].toLowerCase()]||null;
}

export async function fetchRepoInfo(owner,name,signal){
  const r=await Net.request(`/repos/${enc(owner)}/${enc(name)}`,{signal,fresh:true});
  const b=r.body;
  return{
    owner:b.owner.login,name:b.name,full:b.full_name,desc:b.description||"",url:b.html_url,
    avatar:b.owner.avatar_url,lang:b.language,stars:b.stargazers_count,watchers:b.subscribers_count,
    forks:b.forks_count,issues:b.open_issues_count,pushed:b.pushed_at,archived:!!b.archived,branch:b.default_branch
  };
}

export async function fetchAccountInfo(login,signal){
  const {body:b}=await Net.request(`/users/${enc(login)}`,{signal,fresh:true});
  return{owner:b.login,desc:b.bio||"",url:b.html_url,avatar:b.avatar_url,repos:b.public_repos,gists:b.public_gists,followers:b.followers};
}

const person=u=>({login:u.login,id:u.id,type:u.type,avatar_url:u.avatar_url});
const dots=(...a)=>a.filter(Boolean).join(" \u00b7 ");

function repoItem(x,t){
  return{id:x.id,title:x.full_name,full:x.full_name,href:x.html_url,avatar_url:x.owner&&x.owner.avatar_url,desc:x.description||"",
    lang:x.language,stars:x.stargazers_count,forks:x.forks_count,pushed:x.pushed_at,t,
    note:dots(x.fork&&"fork",x.archived&&"archived",x.language,`\u2605 ${num(x.stargazers_count)}`)};
}

const KINDS={
  stargazers:{path:"stargazers",accept:STAR,map:x=>x.user&&{...person(x.user),t:x.starred_at,note:x.starred_at?fmtDay(x.starred_at):""}},
  watchers:{path:"subscribers",map:x=>x.login&&person(x)},
  forks:{path:"forks?sort=stargazers",map:(x,c)=>x.owner&&{...repoItem(x),...person(x.owner),title:"",id:x.id,note:`${x.name!==c.name?x.name+" \u00b7 ":""}\u2605 ${num(x.stargazers_count)}`}},
  contributors:{path:"contributors",map:x=>x.login&&{...person(x),n:x.contributions||0,note:`${num(x.contributions)} commits`}},
  commits:{path:c=>"commits"+(c.since?"?since="+enc(c.since):""),map:x=>{
    const a=x.commit.author||{};
    const by=x.author&&x.author.login||a.name||"unknown";
    return{id:x.sha,sha:x.sha,title:x.commit.message.split("\n")[0]||"(no message)",by,t:a.date,href:x.html_url,avatar_url:x.author&&x.author.avatar_url,note:dots(by,fmtDay(a.date),x.sha.slice(0,7))};
  }},
  issues:{path:"issues?state=all",map:(x,c)=>{
    const pr=!!x.pull_request;
    const state=pr&&x.pull_request.merged_at?"merged":x.state;
    const by=x.user?x.user.login:"ghost";
    return{id:x.id,num:x.number,ref:`${c.owner}/${c.name}#${x.number}`,title:x.title,type:pr?"PR":"issue",state,by,labels:(x.labels||[]).map(l=>l.name||l),t:x.created_at,href:x.html_url,avatar_url:x.user&&x.user.avatar_url,note:dots(`${pr?"PR":"issue"} #${x.number}`,state,by)};
  }},
  releases:{path:"releases",map:x=>({id:x.id,title:x.name||x.tag_name,tag:x.tag_name,t:x.published_at,href:x.html_url,avatar_url:x.author&&x.author.avatar_url,assets:(x.assets||[]).map(a=>a.browser_download_url),note:dots(x.tag_name,x.prerelease&&"pre-release",x.assets&&x.assets.length&&`${x.assets.length} assets`,fmtDay(x.published_at))})},
  repos:{path:"repos?sort=pushed",map:x=>repoItem(x)},
  starred:{path:"starred",accept:STAR,map:x=>x.repo&&repoItem(x.repo,x.starred_at)},
  gists:{path:"gists",map:x=>({id:x.id,title:x.description||Object.keys(x.files||{})[0]||x.id,href:x.html_url,t:x.updated_at,note:dots(`${Object.keys(x.files||{}).length} files`,fmtDay(x.updated_at))})}
};

function size(n){return n<1024?`${n} B`:n<1048576?`${(n/1024).toFixed(1)} KB`:`${(n/1048576).toFixed(1)} MB`}

async function fetchFiles(c,signal){
  const {body}=await Net.request(`/repos/${enc(c.owner)}/${enc(c.name)}/git/trees/${enc(c.branch)}?recursive=1`,{signal,fresh:true});
  const base=`${c.owner}/${c.name}`;
  const branch=c.branch.split("/").map(enc).join("/");
  const items=(body.tree||[]).filter(x=>x.type==="blob").map(x=>{
    const path=x.path.split("/").map(enc).join("/");
    return{id:x.path,title:x.path,size:x.size||0,href:`https://github.com/${base}/blob/${branch}/${path}`,raw:`https://raw.githubusercontent.com/${base}/${branch}/${path}`,note:size(x.size||0)};
  });
  return{items,hasNext:false,last:1,truncated:!!body.truncated};
}

export async function fetchPage(kind,ctx,page,signal){
  if(kind==="files")return fetchFiles(ctx,signal);
  const k=KINDS[kind];
  const path=typeof k.path==="function"?k.path(ctx):k.path;
  const base=ctx.login?`/users/${enc(ctx.login)}`:`/repos/${enc(ctx.owner)}/${enc(ctx.name)}`;
  const r=await Net.request(`${base}/${path}${path.includes("?")?"&":"?"}per_page=100&page=${page}`,{signal,fresh:true,accept:k.accept});
  const raw=Array.isArray(r.body)?r.body:[];
  return{items:raw.map(x=>x&&k.map(x,ctx)).filter(Boolean),hasNext:r.hasNext&&raw.length>0,last:r.last};
}
