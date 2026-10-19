export const APIV = "2022-11-28";

export const API = "https://api.github.com";

export const USERNAME_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;

const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

export const $ = id => document.getElementById(id);

export function esc(v){return String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;")}

export function safeUrl(u){if(!u)return "#";try{const p=new URL(String(u),"https://github.com");if(p.protocol==="http:"||p.protocol==="https:"||p.protocol==="mailto:")return p.href}catch(e){}return "#"}

export function fmt(n){return new Intl.NumberFormat().format(n||0)}

export function plural(n,a,b){return n===1?a:b}

export function timeAgo(iso){const t=new Date(iso).getTime();if(!iso||isNaN(t))return "";const s=Math.max(0,(Date.now()-t)/1e3);
  if(s<60)return"just now";if(s<3600)return Math.floor(s/60)+"m ago";if(s<86400)return Math.floor(s/3600)+"h ago";
  if(s<2592e3)return Math.floor(s/86400)+"d ago";if(s<31536e3)return Math.floor(s/2592e3)+"mo ago";
  return Math.floor(s/31536e3)+"y ago"}

export function fmtDate(v){const d=new Date(v);if(isNaN(d))return "";return new Intl.DateTimeFormat(undefined,{month:"short",year:"numeric"}).format(d)}

export function debounce(fn,ms){let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>fn(...a),ms)}}

export function avatarFromId(id,s){return `https://avatars.githubusercontent.com/u/${id}?v=4&s=${s}`}

export function avatarUrl(u,s){if(u&&u.avatar_url){const a=u.avatar_url;return a+(a.includes("?")?"&":"?")+"s="+s}if(u&&u.id)return avatarFromId(u.id,s);return ""}

export function icon(name,cls=""){return `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`}

export function sleep(ms,signal){return new Promise((res,rej)=>{const t=setTimeout(res,ms);if(signal)signal.addEventListener("abort",()=>{clearTimeout(t);rej(new DOMException("aborted","AbortError"))},{once:true})})}

export function jitter(ms){return ms*.6+Math.random()*ms*.8}

export function nowMs(){return performance.now()}

export function muteLang(c){return `color-mix(in oklch,${c} 55%,var(--muted))`}

export const LANG_COLORS = {
  JavaScript:"#f1e05a",TypeScript:"#3178c6",Python:"#3572A5",Go:"#00ADD8",Rust:"#dea584",
  Java:"#b07219",C:"#555555","C++":"#f34b7d","C#":"#178600",Ruby:"#701516",PHP:"#4F5D95",
  Swift:"#F05138",Kotlin:"#A97BFF",Dart:"#00B4AB",Shell:"#89e051",HTML:"#e34c26",CSS:"#563d7c",
  SCSS:"#c6538c",Vue:"#41b883",Svelte:"#ff3e00",Elixir:"#6e4a7e",Haskell:"#5e5086",
  Lua:"#000080",R:"#198CE7",ObjectiveC:"#438eff",Perl:"#0298c3",Zig:"#ec915c",
  "Jupyter Notebook":"#DA5B0B",Nix:"#7e7eff",CoffeeScript:"#244776",PowerShell:"#012456",
  Dockerfile:"#384d54",Makefile:"#427819",Vim:"#199f4b",TeX:"#3D6117",MDX:"#fcb32c",
  Assembly:"#6E4C13",Astro:"#ff5a03",Solidity:"#AA6746",Gleam:"#ffaff3"
};

export const EVENT_META = {
  PushEvent:["commit"], WatchEvent:["star"], CreateEvent:["plus-c"], ForkEvent:["fork"],
  IssuesEvent:["alert"], PullRequestEvent:["pr"], IssueCommentEvent:["msg"],
  PullRequestReviewEvent:["eye"], PublicEvent:["globe"], ReleaseEvent:["tag"],
  DeleteEvent:["minus-c"]
};

export const VIEW_LABEL = {mutual:"mutual",followers:"followers",following:"following",notReturned:"not following back",fans:"fans"};

export const VIEW_META = {
  mutual:     { title:l=>`Mutual connections`,  desc:l=>``, badge:()=>["mutual","g"] },
  followers:  { title:l=>`Followers`,            desc:l=>``, badge:()=>["follows",""] },
  following:  { title:l=>`Following`,            desc:l=>``, badge:()=>["following",""] },
  notReturned:{ title:l=>`Not following back`,   desc:l=>`@${l} follows them. No reciprocation.`, badge:()=>["not following back","r"] },
  fans:       { title:l=>`Fans`,                 desc:l=>`They follow @${l} — @${l} doesn't follow them back.`, badge:()=>["fan","a"] }
};

export const EMPTY = {
  mutual:      { icon:"user-check", title:"No mutual connections", sub:"There is no overlap between the follower and following lists." },
  followers:   { icon:"users",      title:"No followers",           sub:"No followers yet." },
  following:   { icon:"user",       title:"Not following anyone",   sub:"Follows nobody." },
  notReturned: { icon:"check",      title:"Everyone follows back",  sub:"Everyone follows back.", celebrate:true },
  fans:        { icon:"check",      title:"Everyone is followed back", sub:"Every follower reciprocated.", celebrate:true }
};

export function toast(msg,type="info",ms=3200){
  const host=$("toasts");
  while(host.children.length>=3)host.firstChild.remove();
  const t=document.createElement("div");t.className=`toast ${type}`;t.innerHTML=`<i></i><span>${esc(msg)}</span>`;
  host.appendChild(t);
  requestAnimationFrame(()=>t.classList.add("on"));
  setTimeout(()=>{t.classList.remove("on");setTimeout(()=>t.remove(),320)},ms);
}

export function showBanner(msg){$("alertText").textContent=msg;$("alertBox").hidden=false}

export function hideBanner(){$("alertBox").hidden=true}
