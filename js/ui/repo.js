import {State} from "../state.js";
import {els} from "./dom.js";
import {EVENT_META, LANG_COLORS, avatarUrl, esc, fmt, icon, muteLang, plural, safeUrl, timeAgo} from "../util.js";

export function renderRepos(){
  const S=State.S;
  const all=`<button class="btn ghost sm repo-all" type="button" data-all-repos>${icon("copy")}Browse &amp; copy all repos</button>`;
  if(S.reposErr){els.repos.innerHTML=`<div class="cell-empty">Couldn't load repositories</div>${all}`;return}
  if(!S.repos.length){els.repos.innerHTML=`<div class="cell-empty">No public repositories</div>`;return}
  els.repos.innerHTML=S.repos.slice(0,6).map(r=>`
    <a class="repo" href="${esc(safeUrl(r.html_url))}" target="_blank" rel="noopener noreferrer">
      <div class="r-top"><span class="r-name">${esc(r.name)}</span>${r.fork?`<span class="fork-b">fork</span>`:""}</div>
      ${r.description?`<span class="r-desc">${esc(r.description)}</span>`:""}
      <div class="r-meta">
        ${r.language?`<span class="r-lang"><i style="background:${esc(muteLang(LANG_COLORS[r.language]||"#999"))}"></i>${esc(r.language)}</span>`:""}
        <span class="r-star">${icon("star")}${fmt(r.stargazers_count)}</span>
      </div>
    </a>`).join("")+all;
  renderLangBar();
}

function renderLangBar(){
  const S=State.S;
  const counts={};
  for(const r of S.repos)if(r.language)counts[r.language]=(counts[r.language]||0)+1;
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  if(!total){els.langCard.hidden=true;return}
  els.langCard.hidden=false;
  const entries=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,6);
  els.langBar.innerHTML=`
    <div class="lang-track">${entries.map(([lang,c])=>
      `<span class="lang-seg" style="width:${(c/total*100).toFixed(1)}%;background:${esc(muteLang(LANG_COLORS[lang]||"#999"))}"></span>`).join("")}</div>
    <div class="lang-legend">${entries.map(([lang,c])=>
      `<span class="lang-item"><i style="background:${esc(muteLang(LANG_COLORS[lang]||"#999"))}"></i>${esc(lang)} <b>${c}</b></span>`).join("")}</div>`;
}

export function renderOrgs(){
  const S=State.S;
  if(S.orgsErr||!S.orgs.length){els.railOrgs.hidden=true;return}
  els.railOrgs.hidden=false;
  els.orgs.innerHTML=S.orgs.slice(0,8).map(o=>`
    <a class="org-c" href="${esc(safeUrl("https://github.com/"+o.login))}" target="_blank" rel="noopener noreferrer">
      <img src="${esc(avatarUrl(o,48))}" alt="" width="24" height="24">
      <span>${esc(o.login)}</span>
    </a>`).join("")+(S.orgs.length>8?`<span class="org-more">+${S.orgs.length-8} more</span>`:"");
}

function activityLine(e){
  const repo=e.repo.name||"";
  const meta=EVENT_META[e.type]||["commit"];
  let text;
  switch(e.type){
    case "PushEvent": text=e.payload.size?`pushed ${e.payload.size} commit${plural(e.payload.size,"","s")} to <em>${esc(repo)}</em>`:`pushed to <em>${esc(repo)}</em>`;break;
    case "WatchEvent": text=`starred <em>${esc(repo)}</em>`;break;
    case "ForkEvent": text=`forked <em>${esc(repo)}</em>`;break;
    case "CreateEvent": text=`created ${esc(e.payload.ref_type||"repo")} in <em>${esc(repo)}</em>`;break;
    case "IssuesEvent": text=`${esc(e.payload.action||"updated")} an issue in <em>${esc(repo)}</em>`;break;
    case "PullRequestEvent": text=`${e.payload.merged?"merged":esc(e.payload.action||"updated")} a PR in <em>${esc(repo)}</em>`;break;
    case "IssueCommentEvent": text=`commented in <em>${esc(repo)}</em>`;break;
    case "PullRequestReviewEvent": text=`reviewed a PR in <em>${esc(repo)}</em>`;break;
    case "PublicEvent": text=`made <em>${esc(repo)}</em> public`;break;
    case "ReleaseEvent": text=`published a release in <em>${esc(repo)}</em>`;break;
    case "DeleteEvent": text=`deleted ${esc(e.payload.ref_type||"a branch")} in <em>${esc(repo)}</em>`;break;
    default: text=`acted on <em>${esc(repo)}</em>`;
  }
  return `<div class="ev-i">${icon(meta[0],"ic-s")}</div><span class="ev-t">${text}</span><span class="ev-time">${esc(timeAgo(e.created_at))}</span>`;
}

export function renderActivity(){
  const S=State.S;
  if(S.eventsErr){els.activity.innerHTML=`<div class="cell-empty">Couldn't load activity</div>`;return}
  if(!S.events.length){els.activity.innerHTML=`<div class="cell-empty">No recent public activity</div>`;return}
  els.activity.innerHTML=S.events.map(e=>`<div class="ev">${activityLine(e)}</div>`).join("")+`<div class="ev-note">GitHub's public events feed can lag by minutes to hours, covers only the last 90 days, and doesn't match the contribution graph.</div>`;
}
