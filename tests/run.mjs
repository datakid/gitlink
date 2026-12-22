import "./shim.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {Planner} from "../js/planner.js";
import {fmt,plural,esc} from "../js/util.js";
import {parseRepoInput,parseRepoTab} from "../js/repo.js";
import {crawl} from "../js/crawl.js";
import {toCsv,toLines} from "../js/bulk.js";
import {Engine} from "../js/engine.js";
import {Store} from "../js/store.js";
import {buildTimeline} from "../js/timeline.js";
import {State} from "../js/state.js";

test("Planner.pages rounds up per 100", () => {
  assert.deepEqual([0,1,100,101,250].map(Planner.pages),[0,1,1,2,3]);
});

test("Planner picks the cheapest affordable strategy and never overspends", () => {
  for(let i=0;i<500;i++){
    const F=Math.floor(Math.random()*6000),G=Math.floor(Math.random()*6000),b=Math.floor(Math.random()*80);
    const p=Planner.choose({followers:F,following:G,budgetRemaining:b});
    if(p.id!=="browse")assert.ok(p.cost<=Math.max(0,b-Planner.RESERVE),`cost ${p.cost} over budget ${b} for ${F}/${G}`);
  }
});

test("Planner falls back to browse when nothing is affordable", () => {
  const p=Planner.choose({followers:5000,following:5000,budgetRemaining:20});
  assert.equal(p.id,"browse");
  assert.equal(p.views.mutual,"countOnly");
});

test("Planner uses cache, and trivial when a side is empty", () => {
  assert.equal(Planner.choose({followers:900,following:800,budgetRemaining:60,cachedComplete:true}).cost,0);
  const t=Planner.choose({followers:0,following:50,budgetRemaining:60});
  assert.equal(t.id,"trivial");
  assert.equal(t.views.mutual,"exact");
});

test("fmt, plural and esc", () => {
  assert.equal(fmt(12345),new Intl.NumberFormat().format(12345));
  assert.equal(plural(1,"","s"),"");
  assert.equal(plural(2,"","s"),"s");
  assert.equal(esc('<a href="x">&</a>'),"&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
});

test("parseRepoInput accepts owner/repo and URLs only", () => {
  assert.deepEqual(parseRepoInput("facebook/react"),{owner:"facebook",name:"react"});
  assert.deepEqual(parseRepoInput("https://github.com/vercel/next.js"),{owner:"vercel",name:"next.js"});
  assert.deepEqual(parseRepoInput("github.com/a/b.git"),{owner:"a",name:"b"});
  assert.deepEqual(parseRepoInput("https://github.com/a/b/issues/3"),{owner:"a",name:"b"});
  assert.equal(parseRepoInput("torvalds"),null);
  assert.equal(parseRepoInput("a/b/c"),null);
  assert.equal(parseRepoInput(""),null);
});

test("parseRepoTab maps GitHub URLs to tabs", () => {
  assert.equal(parseRepoTab("https://github.com/a/b/commits/main"),"commits");
  assert.equal(parseRepoTab("https://github.com/a/b/pull/3"),"issues");
  assert.equal(parseRepoTab("a/b"),null);
});

test("crawl keeps page order and requests no page past the known end", async () => {
  const asked=[],got=[];
  const r=await crawl({expected:()=>8,fetchPage:async p=>{asked.push(p);await new Promise(d=>setTimeout(d,10-p));return p},onPage:v=>{got.push(v);return v===8}});
  assert.deepEqual(got,[1,2,3,4,5,6,7,8]);
  assert.equal(asked.length,8);
  assert.deepEqual(r,{page:8,ended:true});
});

test("crawl commits only the pages before a failure", async () => {
  const got=[];
  await assert.rejects(crawl({expected:()=>6,fetchPage:async p=>{if(p===3)throw new Error("x");return p},onPage:v=>{got.push(v)}}));
  assert.deepEqual(got,[1,2]);
});

test("crawl stops when there is no budget room", async () => {
  let left=4;
  const r=await crawl({expected:()=>50,room:()=>left,fetchPage:async p=>{left--;return p},onPage:()=>false});
  assert.deepEqual(r,{page:4,ended:false});
});

test("bulk formats and CSV escaping", () => {
  const c={sha:"abcdef1234",title:"Fix [x]",href:"https://github.com/a/b/commit/abcdef1234"};
  assert.deepEqual(toLines("commits","url",[c]),[c.href]);
  assert.deepEqual(toLines("commits","md",[c]),[`- Fix \\[x\\] ([abcdef1](${c.href}))`]);
  assert.deepEqual(toLines("releases","asset",[{assets:["u1","u2"]},{assets:[]}]),["u1","u2"]);
  assert.equal(toCsv([{a:"=1",b:'x"y',c:-2}]),'"a","b","c"\r\n"\'=1","x""y","-2"');
});

test("Engine.intersect splits two lists case-insensitively", async () => {
  const r=await Engine.intersect(["Alice","bob","Carol"],["alice","CAROL","dave"]);
  assert.deepEqual(r.mutual.sort(),["alice","carol"]);
  assert.deepEqual(r.onlyA,["bob"]);
  assert.deepEqual(r.onlyB,["dave"]);
});

function snap(t,f,fe,g,ge){return{t,followerLogins:f,followersExact:fe,followersT:t,followingLogins:g,followingExact:ge,followingT:t}}

test("timeline reports exact changes between snapshots, newest first", async () => {
  Store.getSnapshots=async()=>[snap(1000,["a","b"],true,["x"],true),snap(2000,["a","c"],true,["x","y"],true)];
  const tl=await buildTimeline("me",null);
  assert.equal(tl.events.length,2);
  const f=tl.events.find(e=>e.side==="followers");
  assert.deepEqual([f.added,f.removed],[["c"],["b"]]);
  const g=tl.events.find(e=>e.side==="following");
  assert.deepEqual([g.added,g.removed],[["y"],[]]);
  assert.ok(tl.events[0].t>=tl.events[1].t);
});

test("timeline never diffs an estimated side", async () => {
  Store.getSnapshots=async()=>[snap(1000,["a","b"],true,[],false),snap(2000,[],false,[],false)];
  const tl=await buildTimeline("me",null);
  assert.equal(tl.events.length,0);
});

test("timeline treats legacy snapshots with data as exact and empty ones as unknown", async () => {
  Store.getSnapshots=async()=>[{t:1,followerLogins:["a"],followingLogins:[]},{t:2,followerLogins:["a","b"],followingLogins:[]}];
  const tl=await buildTimeline("me",null);
  assert.equal(tl.events.length,1);
  assert.deepEqual(tl.events[0].added,["b"]);
});

test("timeline adds a pending entry from the current exact lists", async () => {
  Store.getSnapshots=async()=>[snap(1000,["a"],true,["x"],true)];
  const tl=await buildTimeline("me",{followers:["a","z"],following:null});
  assert.equal(tl.events.length,1);
  assert.equal(tl.events[0].pending,true);
  assert.deepEqual(tl.events[0].added,["z"]);
});

test("State.currentList filters by login or name and sorts by followers", () => {
  const S=State.S;
  S.followers=[{login:"alpha",fc:5,name:"Zed Quinn"},{login:"beta",fc:50,name:"Mia"},{login:"gamma"}];
  S.view="followers";
  S.filter="";S.sort="default";
  assert.equal(State.currentList().length,3);
  S.filter="quinn";
  assert.deepEqual(State.currentList().map(u=>u.login),["alpha"]);
  S.filter="";S.sort="fc";
  assert.deepEqual(State.currentList().map(u=>u.login),["beta","alpha","gamma"]);
  S.sort="za";
  assert.deepEqual(State.currentList().map(u=>u.login),["gamma","beta","alpha"]);
  assert.equal(State.hasEnrichment(),true);
});

test("State.currentList applies the account type filter", () => {
  const S=State.S;
  S.followers=[{login:"a",type:"User"},{login:"b",type:"Organization"},{login:"c"}];
  S.view="followers";S.filter="";S.sort="default";S.typeFilter="Organization";
  assert.deepEqual(State.currentList().map(u=>u.login),["b"]);
  S.typeFilter="User";
  assert.deepEqual(State.currentList().map(u=>u.login),["a","c"]);
  assert.equal(State.isFiltered(),true);
  State.clearFilters();
  assert.equal(State.isFiltered(),false);
  assert.equal(State.currentList().length,3);
});
