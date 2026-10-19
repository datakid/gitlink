import {State} from "../state.js";
import {els} from "./dom.js";
import {listEmptyHTML, renderList, renderStatusLine} from "./list.js";
import {fmt, safeUrl} from "../util.js";

export const graph = {nodes:[],ctx:null,dpr:1,w:0,h:0,hover:-1,raf:0,resizeObs:null};

export function initGraph(){
  graph.ctx=els.graphCanvas.getContext("2d");
  graph.resizeObs=new ResizeObserver(()=>layoutGraph());
  graph.resizeObs.observe(els.graphWrap);
  els.graphCanvas.addEventListener("mousemove",onGraphMove);
  els.graphCanvas.addEventListener("mouseleave",()=>{graph.hover=-1;els.graphTip.style.opacity="0";drawGraph()});
  els.graphCanvas.addEventListener("click",onGraphClick);
}

function layoutGraph(){
  const rect=els.graphWrap.getBoundingClientRect();
  graph.dpr=Math.min(2,window.devicePixelRatio||1);
  graph.w=rect.width;graph.h=rect.height;
  els.graphCanvas.width=Math.max(1,Math.round(graph.w*graph.dpr));
  els.graphCanvas.height=Math.max(1,Math.round(graph.h*graph.dpr));
  computeLayout();
  drawGraph();
}

const GA=Math.PI*(3-Math.sqrt(5));

function relationClass(u,sets){
  const l=u.login.toLowerCase();
  if(sets.mutual.has(l))return "mutual";
  if(sets.fan.has(l))return "fan";
  if(sets.notback.has(l))return "notback";
  return "other";
}

function computeLayout(){
  const S=State.S;
  const list=State.currentList();
  const cap=1200, shown=list.slice(0,cap);
  els.graphMore.hidden=list.length<=cap;
  if(list.length>cap)els.graphMore.textContent=`${fmt(cap)} of ${fmt(list.length)} shown`;

  const sets={
    mutual:new Set((S.mutual||[]).map(u=>u.login.toLowerCase())),
    fan:new Set((S.fans||[]).map(u=>u.login.toLowerCase())),
    notback:new Set((S.notReturned||[]).map(u=>u.login.toLowerCase()))
  };

  graph.hover=-1;
  const cx=graph.w/2, cy=graph.h/2, n=shown.length;
  const rMax=Math.max(48,Math.min(graph.w,graph.h)/2-26);
  const r0=Math.max(30,rMax*0.16);
  const rad=n>600?2:n>200?2.8:4;

  graph.nodes=shown.map((u,i)=>{
    const t=n===1?1:(i+0.5)/n;
    const radius=r0+(rMax-r0)*Math.sqrt(t);
    const a=i*GA;
    return {u,cls:relationClass(u,sets),x:cx+Math.cos(a)*radius,y:cy+Math.sin(a)*radius,r:rad};
  });
}

function graphPalette(){
  const cs=getComputedStyle(document.documentElement);
  return {
    line:cs.getPropertyValue("--line").trim(),
    text:cs.getPropertyValue("--text").trim(),
    accent:cs.getPropertyValue("--accent").trim(),
    green:cs.getPropertyValue("--green").trim(),
    red:cs.getPropertyValue("--red").trim(),
    muted:cs.getPropertyValue("--muted").trim()
  };
}

function classColor(cls,p){
  if(cls==="mutual")return p.green;
  if(cls==="fan")return p.accent;
  if(cls==="notback")return p.red;
  return p.muted;
}

export function drawGraph(){
  const ctx=graph.ctx;
  if(!ctx)return;
  const p=graph.pal||(graph.pal=graphPalette());
  ctx.setTransform(graph.dpr,0,0,graph.dpr,0,0);
  ctx.clearRect(0,0,graph.w,graph.h);

  const cx=graph.w/2,cy=graph.h/2;
  const rMax=Math.max(48,Math.min(graph.w,graph.h)/2-26);

  ctx.strokeStyle=p.line;ctx.lineWidth=1;ctx.globalAlpha=1;
  for(const f of [0.4,0.7,1]){
    ctx.beginPath();
    ctx.arc(cx,cy,rMax*f,0,Math.PI*2);
    ctx.stroke();
  }
  ctx.globalAlpha=1;

  for(let i=0;i<graph.nodes.length;i++){
    const n=graph.nodes[i],hot=i===graph.hover;
    ctx.beginPath();
    ctx.fillStyle=hot?p.accent:classColor(n.cls,p);
    ctx.globalAlpha=hot?1:.8;
    ctx.arc(n.x,n.y,hot?n.r+2.5:n.r,0,Math.PI*2);
    ctx.fill();
  }

  ctx.globalAlpha=.16;
  ctx.fillStyle=p.accent;
  ctx.beginPath();ctx.arc(cx,cy,17,0,Math.PI*2);ctx.fill();
  ctx.globalAlpha=1;
  ctx.fillStyle=p.text;
  ctx.beginPath();ctx.arc(cx,cy,7,0,Math.PI*2);ctx.fill();
}

function findNodeAt(px,py){
  let best=-1,bestD=14*14;
  for(let i=0;i<graph.nodes.length;i++){
    const n=graph.nodes[i];
    const dx=n.x-px,dy=n.y-py;
    const d=dx*dx+dy*dy;
    if(d<bestD){bestD=d;best=i}
  }
  return best;
}

function onGraphMove(e){
  const rect=els.graphCanvas.getBoundingClientRect();
  const px=e.clientX-rect.left,py=e.clientY-rect.top;
  const hit=findNodeAt(px,py);
  if(hit!==graph.hover){
    graph.hover=hit;
    drawGraph();
  }
  if(hit>=0){
    const n=graph.nodes[hit];
    els.graphTip.style.left=n.x+"px";els.graphTip.style.top=n.y+"px";
    els.graphTip.style.transform=n.y<40?"translate(-50%,20%)":"translate(-50%,-130%)";
    els.graphTip.textContent="@"+n.u.login;
    els.graphTip.style.opacity="1";
  }else{
    els.graphTip.style.opacity="0";
  }
}

function onGraphClick(e){
  const rect=els.graphCanvas.getBoundingClientRect();
  const hit=findNodeAt(e.clientX-rect.left,e.clientY-rect.top);
  if(hit<0)return;
  const n=graph.nodes[hit];
  window.open(safeUrl(n.u.html_url||`https://github.com/${n.u.login}`),"_blank","noopener,noreferrer");
}

export function renderGraph(){
  const S=State.S;
  els.wrap.hidden=true;
  els.graphWrap.hidden=false;
  let ge=els.graphWrap.querySelector(".graph-empty");
  if(!ge){
    ge=document.createElement("div");
    ge.className="graph-empty";
    els.graphWrap.appendChild(ge);
  }
  if(!State.currentList().length){
    const eh=listEmptyHTML();
    if(eh){
      ge.innerHTML=eh;
      ge.hidden=false;
      els.graphCanvas.hidden=true;
      renderStatusLine();
      return;
    }
    els.graphWrap.hidden=true;
    els.wrap.hidden=false;
    renderList();
    return;
  }
  ge.hidden=true;
  els.graphCanvas.hidden=false;
  layoutGraph();
  renderStatusLine();
}

export function setResultMode(mode){
  State.setResultMode(mode);
  els.modeList.classList.toggle("active",mode==="list");
  els.modeList.setAttribute("aria-pressed",String(mode==="list"));
  els.modeGraph.classList.toggle("active",mode==="graph");
  els.modeGraph.setAttribute("aria-pressed",String(mode==="graph"));
  if(mode==="graph"){
    els.wrap.hidden=true;els.graphWrap.hidden=false;
    renderGraph();
  }else{
    els.graphWrap.hidden=true;els.wrap.hidden=false;
    renderList();
  }
}
