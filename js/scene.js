(() => {
  const canvas=document.getElementById('vista');
  const ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)return;
  function paint(){
    if(!canvas.clientWidth)return;
    const night=document.documentElement.dataset.theme==='dark';
    const scale=Math.max(2,canvas.clientWidth/560,canvas.clientHeight/430);
    const w=canvas.width=Math.round(canvas.clientWidth/scale),h=canvas.height=Math.round(canvas.clientHeight/scale);
    let seed=572;
    const rand=()=>((seed=seed*16807%2147483647)/2147483647);
    function box(x,y,a,b,c){ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),Math.round(a),Math.round(b))}
    function grad(y,b,colors){const g=ctx.createLinearGradient(0,y,0,b);colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));box(0,y,w,b-y,g)}
    const water=Math.floor(h*.91);
    grad(0,water,night?['#0c1834','#182b51','#264572','#846998']:['#c3e2ff','#e4f3ff','#f4fbff','#fff4df']);
    if(night)for(let i=0;i<w*.6;i++)box(rand()*w,rand()*water,1,1,`rgba(255,255,255,${rand()*.7})`);
    function cloud(u,v,s){
      const x=u*w,y=v*h;
      const c=night?['#273960','#304670','#394f78']:['#e0efff','#f2f9ff','#ffffff'];
      const bumps=Array.from({length:10},(_,i)=>[i*6-27,(rand()*7+9)*(1-i*i/160),Math.sin(i*.37)*8]);
      for(let j=-36;j<36;j++){
        const t=Math.max(...bumps.map(([a,r,z])=>Math.abs(j-a)<r?Math.sqrt(r*r-(j-a)**2)+z:0));
        if(t<=0)continue;
        const k=Math.round(j*s),a=Math.max(1,Math.round((j+1)*s)-k),b=Math.round(t*s);
        box(x+k,y-b,a,b,c[0]);box(x+k,y-b,a,b*.83,c[1]);box(x+k,y-b,a,b*.55,c[2]);
      }
      box(x-43*s,y-2,20*s,2,c[1]);box(x+12*s,y+2,17*s,1,c[1]);
    }
    const unit=Math.min(w/460,h/275);
    [[.02,.365,1.5],[.16,.237,.58],[.91,.27,1.15],[.995,.32,.77],[.13,.665,.88],[.02,.7,1.45],[.95,.63,1.35],[.82,.69,.66],[.3,.77,.58],[.7,.79,.52]].forEach(([x,y,s])=>cloud(x,y,s*unit));
    const bird=night?'#a3bcea':'#527eab';
    for(const [u,v] of [[.113,.49],[.135,.47],[.149,.5],[.845,.392],[.868,.378]]){
      const x=Math.floor(u*w),y=Math.floor(v*h);
      box(x,y,1,1,bird);box(x-2,y-1,2,1,bird);box(x+1,y-1,2,1,bird);
    }
    function ridge(points,rough){
      let n=0,i=1;
      return Array.from({length:w},(_,x)=>{
        const t=x/w;
        while(t>points[i][0])i++;
        const [a,b]=points[i-1],[c,d]=points[i];
        n=n*.91+(rand()-.5)*rough;
        return Math.round(h*(b+(d-b)*(t-a)/(c-a))+n);
      });
    }
    const peaks=ridge([[0,.69],[.068,.59],[.16,.73],[.195,.69],[.31,.82],[.39,.77],[.49,.87],[.59,.805],[.66,.833],[.75,.73],[.78,.75],[.9,.57],[1,.715]],1.85);
    const ice=night?['#454e82','#576093','#7a78a7','#a392bf']:['#a0c6f2','#bad9fa','#d9ecff','#fffefe'];
    peaks.forEach((y,x)=>{
      box(x,y,1,water-y,ice[0]);
      for(let j=0;j<water-y;j++){
        const q=Math.max(0,x-Math.floor(j*.62)),l=peaks[Math.max(0,q-5)]-peaks[Math.min(w-1,q+5)];
        const snow=j<(water-y)*.23+Math.sin(x*.34+j*.22)*3+rand()*2;
        if(snow||l>0)box(x,y+j,1,1,ice[(snow?2:0)+(l>0?1:0)]);
      }
    });
    function pine(x,y,size,c){
      const z=Math.floor(size);
      box(x,y-z,1,z,c);
      for(let j=3;j<z*.93;j++){
        const r=Math.floor(j*(.105+.07*((j%Math.ceil(z/5))/Math.ceil(z/5)))+rand());
        box(x-r,y-z+j,r*2+1,1,c);
      }
    }
    function forest(points,c,size,rough=1.2){
      const a=ridge(points,rough);
      a.forEach((y,x)=>{
        box(x,y,1,h-y,c);
        if(rand()<.55)pine(x,y+1,rand()*size*unit+2,c);
      });
    }
    forest([[0,.7],[.1,.76],[.18,.735],[.35,.865],[.415,.847],[.58,.9],[.77,.78],[.85,.81],[1,.672]],night?'#333f74':'#87b6eb',4);
    forest([[0,.746],[.17,.818],[.255,.873],[.32,.859],[.55,.945],[.72,.884],[.92,.76],[1,.78]],night?'#253566':'#659bdb',7);
    forest([[0,.78],[.18,.874],[.46,.946],[.68,.921],[.82,.86],[1,.793]],night?'#192c54':'#427cbe',11);
    grad(water,h,night?['#6b6997','#24446f']:['#d9efff','#6eaeea']);
    for(let i=0;i<w*.8;i++){
      const x=rand(),y=water+rand()*(h-water);
      box(x*w,y,rand()*9+1,1,Math.abs(x-.5)<rand()*.21?'#ffffffaa':'#427abd55');
    }
    const shore=night?'#122042':'#265a9e';
    forest([[0,.81],[.14,.905],[.3,.94],[.345,.948],[.35,1.06],[.62,1.06],[.625,.96],[.84,.896],[1,.837]],shore,20,.6);
    const close=night?'#09152d':'#133d77';
    forest([[0,.84],[.1,.955],[.27,1.02],[.72,1.04],[.91,.937],[1,.868]],close,28,.8);
    for(const [x,y,z] of [[.015,.91,58],[.062,.932,42],[.097,.97,55],[.143,.99,27],[.87,.99,30],[.925,.964,55],[.952,.94,35],[.994,.91,69]])pine(Math.floor(x*w),Math.round(y*h),z*unit,close);
  }
  new ResizeObserver(paint).observe(canvas);
  new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
})();
