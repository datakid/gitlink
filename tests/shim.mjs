const store=new Map();
globalThis.localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>{store.set(k,String(v))},removeItem:k=>{store.delete(k)}};
globalThis.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
globalThis.document=globalThis.document||{getElementById:()=>null,querySelector:()=>null,addEventListener(){},documentElement:{dataset:{}},body:{dataset:{}}};
globalThis.window=globalThis.window||globalThis;
globalThis.location=globalThis.location||{hash:"",pathname:"/",search:""};
globalThis.history=globalThis.history||{replaceState(){}};
