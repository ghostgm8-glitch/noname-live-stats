/* Shared with Android src/lib/network.js. Only Supabase data transport. */
(function(root){
  'use strict';
  function create(send,store,now=Date.now){
    const origin='https://odswnpydcbkqveqyulbi.supabase.co';
    const gateway='https://functions.yandexcloud.net/d4evqqehmqkulibcirir?tag=candidate';
    const health='/rest/v1/seasons?select=id&is_published=eq.true&limit=1';
    const key='sb_publishable_-eNnjcWWTKXthDAdEm52WQ_XiT3Ipme';
    const ttl=300000, names={direct:'Напрямую',yc:'Yandex Cloud',auto:'Автоматически'};
    let mode='auto',route='direct',until=0,confirmed=0,switches=0,epoch=0,issue='',cooldown=0;
    let pending={},checks={}, selectedAt=0;
    try{
      const data=JSON.parse(store.getItem('noname.network.1'));
      if(data&&Object.hasOwn(names,data.mode))mode=data.mode;
      if(data?.until>now()&&data.until<=now()+ttl&&['yc','direct'].includes(data.route)){
        route=data.route;until=data.until;
      }
    }catch{}
    function save(){
      try{store.setItem('noname.network.1',JSON.stringify({mode,route,until}))}catch{}
    }
    function active(){return mode==='auto'?(until>now()?route:'direct'):mode}
    function select(next){
      if(route!==next)switches++;
      if(route!==next||until<=now()){
        route=next;until=now()+ttl;save();
      }
      confirmed=now()+30000;selectedAt=now();cooldown=0;
    }
    function reset(next=mode){
      if(!Object.hasOwn(names,next))return;
      epoch++;mode=next;pending={};until=confirmed=cooldown=selectedAt=0;checks={};issue='';save();
    }
    async function timed(url,options,ms){
      const abort=new AbortController(),cancel=()=>abort.abort();
      const signal=options.signal;
      if(signal?.aborted)throw new Error('cancelled');
      signal?.addEventListener('abort',cancel);
      const timer=setTimeout(cancel,ms);
      try{return await send(url,{...options,signal:abort.signal,redirect:'error',cache:'no-store'})}
      finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
    }
    function probe(id){
      if(pending[id])return pending[id];
      const start=now(),gen=epoch;
      const task=(async()=>{
        let code=0,ok=false,version='';
        try{
          const direct=id==='direct';
          const res=await timed(direct?origin+health:gateway,{credentials:'omit',headers:direct?{apikey:key}:{}},direct?2400:4200);
          code=res.status;
          const data=await res.json();
          ok=res.ok&&(direct?Array.isArray(data):data?.target===true&&data.status===200&&/^\d+\.\d+\.\d+$/.test(data.version));
          if(ok&&!direct)version=data.version;
        }catch{}
        if(gen===epoch){checks[id]={ok,code,version,ms:now()-start,at:now()};delete pending[id]}
        return ok;
      })();
      pending[id]=task;
      return task;
    }
    async function check(){
      const gen=epoch;
      const [d,y]=await Promise.all([probe('direct'),probe('yc')]);
      if(gen===epoch){
        if(mode==='auto'&&(d||y))select(d?'direct':'yc');
        if(!checks[active()]?.ok){issue='Маршрут недоступен';confirmed=0;selectedAt=0}
        else {issue='';selectedAt=now()}
      }
      return status();
    }
    async function attempt(id,path,options,safe){
      const method=(options.method||'GET').toUpperCase();
      if(id==='direct')return timed(origin+path,options,safe&&mode==='auto'?2500:15000);
      if(options.body!=null&&typeof options.body!=='string')throw new Error('Only JSON payloads supported');
      const headers={};
      new Headers(options.headers).forEach((value,k)=>{headers[k.toLowerCase()]=value});
      const res=await timed(gateway,{method:'POST',headers:{'content-type':'text/plain;charset=UTF-8'},
        signal:options.signal,credentials:'omit',body:JSON.stringify({path,method,headers,body:options.body??null})},11500);
      if(!res.headers.get('x-noname-gateway')&&res.status!==429&&res.status<500)throw new Error('Gateway unavailable');
      return res;
    }
    async function request(input,options={}){
      const url=typeof input==='string'?input:input instanceof URL?input.href:null;
      if(!url?.startsWith(origin+'/'))return send(input,options);
      const path=url.slice(origin.length),method=(options.method||'GET').toUpperCase();
      const safe=(method==='GET'||method==='HEAD')&&path.startsWith('/rest/v1/')&&!path.startsWith('/rest/v1/rpc/');
      const gen=epoch;
      let id=active();
      const other=()=>id==='yc'?'direct':'yc';
      const automatic=()=>mode==='auto'&&gen===epoch&&!options.signal?.aborted;
      // Resolve the route BEFORE a mutation, login, signed-link request or refresh.
      if(!safe&&automatic()&&(confirmed<=now()||until<=now())){
        if(cooldown>now())throw new TypeError('Network unavailable');
        const usable=await probe(id);
        if(!usable&&automatic()){
          id=other();
          if(!await probe(id)){
            if(automatic()){cooldown=now()+4000;issue='Оба маршрута недоступны'}
            throw new TypeError('Network unavailable');
          }
        }
        if(!automatic())throw new TypeError('Cancelled');
        select(id);
      }
      for(let n=0;n<2;n++){
        let res;
        try{res=await attempt(id,path,options,safe)}catch(e){
          if(options.signal?.aborted||gen!==epoch)throw e;
        }
        if(res&&res.status<500&&!(id==='yc'&&res.status===429&&!res.headers.get('x-noname-gateway'))){
          if(gen===epoch){if(mode==='auto'&&(!n&&active()===id||n))select(id);selectedAt=now();issue=''}
          return res;
        }
        if(gen===epoch){issue=res?'HTTP '+res.status:'Нет ответа';confirmed=0;selectedAt=0}
        if(!safe||!automatic()||n||cooldown>now()){
          if(n&&automatic())cooldown=now()+4000;
          if(res)return res;
          throw new TypeError('Network unavailable');
        }
        id=other();
        if(res)await new Promise(r=>setTimeout(r,150+Math.random()*180));
      }
    }
    function status(){
      const id=active();
      const rows=Object.keys(checks).map(k=>{
        const c=checks[k];
        return names[k]+' · '+(c.ok?'доступно':'нет связи')+' · '+(c.code?'HTTP '+c.code+' · ':'')+c.ms+' мс'+(c.version?' · v'+c.version:'')+' · '+new Date(c.at).toLocaleTimeString();
      });
      return {mode,id,summary:(selectedAt&&now()-selectedAt<ttl?'Подключено':issue||'Требуется проверка')+' · '+names[id],
        report:[...rows,'Переключений за сеанс · '+switches,'Последняя ошибка · '+(issue||'—')].join('\n')};
    }
    return {request,check,status,reset,names};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=create;
  else{
    let storage;try{storage=root.localStorage}catch{}
    const net=root.NoNameNetwork=create((...a)=>root.fetch(...a),storage);
    for(const event of ['online','offline'])root.addEventListener(event,()=>net.reset());
    root.navigator.connection?.addEventListener?.('change',()=>net.reset());
  }
})(globalThis);
