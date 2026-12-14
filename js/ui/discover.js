import {Net} from '../net.js';
import {esc,fmt,icon} from '../util.js';

const cache=new Map();

export function discover(input,submit){
  const list=document.createElement('div');
  list.id=input.id+'Matches';
  list.className='matches scrollable';
  list.setAttribute('role','listbox');
  list.hidden=true;
  input.form.append(list);
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-controls',list.id);
  input.setAttribute('aria-expanded','false');
  let timer,controller,index=-1;
  function close(){
    clearTimeout(timer);
    controller?.abort();
    index=-1;
    list.hidden=true;
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');
  }
  function choose(item){
    if(!item)return;
    close();
    input.value=item.dataset.full;
    input.blur();
    submit(input.value);
  }
  async function search(q){
    const key=q.toLowerCase();
    const current=controller=new AbortController();
    let hit=cache.get(key);
    if(!hit||Date.now()-hit.at>120000){
      const bucket=Net.budget.search;
      if(bucket.remaining<=2&&bucket.reset>Date.now()/1000)return;
      try{
        const query=encodeURIComponent(q+' in:name is:public');
        const {body}=await Net.request('/search/repositories?per_page=5&q='+query,{signal:current.signal,bucket:'search'});
        if(current.signal.aborted)return;
        hit={at:Date.now(),items:body.items.map(r=>({name:r.full_name,stars:r.stargazers_count}))};
        if(cache.size>=32)cache.delete(cache.keys().next().value);
        cache.set(key,hit);
      }catch{return}
    }
    if(!hit.items.length||document.activeElement!==input||current.signal.aborted)return;
    list.innerHTML=hit.items.map(({name,stars},i)=>`<button type="button" class="match" id="${list.id}-${i}" role="option" aria-selected="false" tabindex="-1" data-full="${esc(name)}">${icon('book')}<span>${esc(name)}</span><small>${icon('star')}${fmt(stars)}</small></button>`).join('');
    list.hidden=false;
    list.scrollTop=0;
    input.setAttribute('aria-expanded','true');
  }
  input.addEventListener('input',e=>{
    close();
    const q=input.value.trim();
    if(!e.isComposing&&/^[\w.-][\w. -]{1,75}$/.test(q))timer=setTimeout(()=>search(q),480);
  });
  input.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'){close();return}
    if(list.hidden)return;
    if(e.key==='Enter'&&index!==-1){e.preventDefault();choose(list.children[index]);return}
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();
    const count=list.childElementCount;
    if(index>=0)list.children[index].setAttribute('aria-selected','false');
    index=e.key==='ArrowDown'?(index+1)%count:index<=0?count-1:index-1;
    const item=list.children[index];
    input.setAttribute('aria-activedescendant',item.id);
    item.setAttribute('aria-selected','true');
    item.scrollIntoView({block:'nearest'});
  });
  input.addEventListener('blur',close);
  input.form.addEventListener('submit',close,true);
  list.addEventListener('mousedown',e=>e.preventDefault());
  list.addEventListener('click',e=>choose(e.target.closest('.match')));
}
