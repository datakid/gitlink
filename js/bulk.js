import {fmt, toast} from "./util.js";

export const urlOf=u=>u.href||u.html_url||`https://github.com/${encodeURIComponent(u.login)}`;

const md=s=>String(s).replace(/([\\[\]*_`<>|])/g,"\\$1");
const short=u=>u.sha.slice(0,7);

const PEOPLE=[
  ["url","Profile URLs",urlOf],
  ["name","Usernames",u=>u.login],
  ["md","Markdown links",u=>`- [@${u.login}](${urlOf(u)})`],
  ["check","Checklist",u=>`- [ ] [@${u.login}](${urlOf(u)})`]
];
const REPOS=[
  ["url","Repository URLs",urlOf],
  ["full","owner/name",u=>u.full],
  ["clone","git clone (HTTPS)",u=>`git clone ${urlOf(u)}.git`],
  ["ssh","git clone (SSH)",u=>`git clone git@github.com:${u.full}.git`],
  ["md","Markdown links",u=>`- [${md(u.full)}](${urlOf(u)})${u.desc?` — ${md(u.desc)}`:""}`]
];

export const FORMATS={
  stargazers:PEOPLE,watchers:PEOPLE,contributors:PEOPLE,
  forks:REPOS,repos:REPOS,starred:REPOS,
  commits:[
    ["url","Commit URLs",urlOf],
    ["sha","Full SHAs",u=>u.sha],
    ["log","One-line log",u=>`${short(u)} ${u.title}`],
    ["md","Markdown changelog",u=>`- ${md(u.title)} ([${short(u)}](${urlOf(u)}))`],
    ["patch","Patch URLs",u=>urlOf(u)+".patch"]
  ],
  issues:[
    ["url","Issue & PR URLs",urlOf],
    ["ref","References (owner/repo#1)",u=>u.ref],
    ["md","Markdown links",u=>`- [#${u.num} ${md(u.title)}](${urlOf(u)})`],
    ["check","Checklist",u=>`- [${u.state==="open"?" ":"x"}] [#${u.num} ${md(u.title)}](${urlOf(u)})`]
  ],
  releases:[
    ["url","Release URLs",urlOf],
    ["asset","Asset download URLs",u=>u.assets],
    ["tag","Tags",u=>u.tag],
    ["md","Markdown links",u=>`- [${md(u.title)}](${urlOf(u)})`]
  ],
  files:[
    ["url","File URLs",urlOf],
    ["raw","Raw URLs",u=>u.raw],
    ["path","Paths",u=>u.title],
    ["md","Markdown links",u=>`- [${md(u.title)}](${urlOf(u)})`]
  ],
  gists:[
    ["url","Gist URLs",urlOf],
    ["clone","git clone commands",u=>`git clone ${urlOf(u)}.git`],
    ["md","Markdown links",u=>`- [${md(u.title)}](${urlOf(u)})`]
  ]
};

export function toLines(kind,id,rows){
  const f=FORMATS[kind].find(x=>x[0]===id)||FORMATS[kind][0];
  return rows.flatMap(u=>f[2](u)).filter(Boolean);
}

export function toRecord(kind,u){
  const url=urlOf(u);
  if(FORMATS[kind]===REPOS)return{name:u.full,url,language:u.lang||"",stars:u.stars,forks:u.forks,pushed_at:u.pushed||"",description:u.desc||""};
  if(kind==="commits")return{sha:u.sha,url,title:u.title,author:u.by,date:u.t||""};
  if(kind==="issues")return{number:u.num,url,type:u.type,state:u.state,title:u.title,author:u.by,labels:u.labels.join(", "),created_at:u.t};
  if(kind==="releases")return{tag:u.tag,url,title:u.title,published_at:u.t||"",assets:u.assets.join(" ")};
  if(kind==="files")return{path:u.title,url,raw_url:u.raw,bytes:u.size};
  if(kind==="gists")return{url,title:u.title,updated_at:u.t};
  const r={login:u.login,url,type:u.type||""};
  if(kind==="stargazers")r.starred_at=u.t||"";
  if(kind==="contributors")r.commits=u.n;
  return r;
}

function cell(v){
  let s=String(v??"");
  if(typeof v!=="number"&&/^[=+\-@\t\r]/.test(s))s="'"+s;
  return `"${s.replace(/"/g,'""')}"`;
}

export function toCsv(records){
  if(!records.length)return "";
  const keys=Object.keys(records[0]);
  return [keys,...records.map(r=>keys.map(k=>r[k]))].map(r=>r.map(cell).join(",")).join("\r\n");
}

export async function copyLines(lines,label){
  if(!lines.length){toast("Nothing to copy","warn");return false}
  const text=lines.join("\n");
  let ok=false;
  try{
    await navigator.clipboard.writeText(text);
    ok=true;
  }catch(e){
    const focused=document.activeElement;
    const t=document.createElement("textarea");
    t.value=text;
    t.style.cssText="position:fixed;opacity:0";
    document.body.append(t);
    t.select();
    try{ok=document.execCommand("copy")}catch(err){}
    t.remove();
    focused?.focus?.();
  }
  toast(ok?`Copied ${fmt(lines.length)} · ${label}`:"Couldn't copy — clipboard blocked",ok?"ok":"warn");
  return ok;
}

export function download(text,type,filename){
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=document.createElement("a");
  a.href=url;
  a.download=filename;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
  toast(`Exported ${filename}`,"ok");
}
