'use strict';
// The SDK's project URL and storage keys stay unchanged.
(function(root){
  function createNetwork(send, enabled=true){
    const direct='https://odswnpydcbkqveqyulbi.supabase.co';
    const gateway='https://noname-gateway.ghostgm8.workers.dev';
    let backupUntil=0, probe;
    const state={route:'—',success:0,ms:0,status:0,networkError:false};
    const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    async function request(input,options={}){
      const url=typeof input==='string'?input:input?.href;
      if(!url?.startsWith(direct+'/'))return send(input,options);
      const path=url.slice(direct.length).split('?')[0];
      if(!/^\/(rest|auth|functions)\/v1\//.test(path))return send(input,options);
      const method=(options.method||'GET').toUpperCase();
      const statusRead=path==='/rest/v1/rpc/mobile_account_status'&&method==='POST';
      const safe=statusRead||(['GET','HEAD'].includes(method)&&path.startsWith('/rest/v1/')&&!path.includes('/rpc/'));
      const timeout=statusRead?3700:path.includes('/sfl-import')?120000:path.includes('/functions/')?60000:path.includes('/auth/')?14000:safe?5400:30000;
      // If login/refresh is the very first operation, choose a path with
      // an anonymous read. Never send the token or password twice.
      if(enabled && !safe && method==='POST' && !state.success &&
         (path.startsWith('/auth/v1/')||path==='/functions/v1/club-web-account')){
        const key=new Headers(options.headers).get('apikey');
        if(key?.startsWith('sb_publishable_')){
          if(!probe)probe=request(direct+'/rest/v1/seasons?select=id&is_published=eq.true&limit=1',
            {headers:{apikey:key},credentials:'omit'}).finally(()=>{probe=undefined});
          await probe;
        }
      }
      const first=enabled&&Date.now()<backupUntil?gateway:direct;
      const attempts=safe&&enabled?2:1;
      let target=first;
      for(let i=0;i<attempts;i++){
        const outer=options.signal;
        if(outer?.aborted)throw outer.reason||new Error('Отменено');
        const controller=new AbortController();
        const abort=()=>controller.abort();
        outer?.addEventListener('abort',abort);
        const start=Date.now(),timer=setTimeout(abort,timeout);
        let response,failed=false;
        try{
          response=await send(target+url.slice(direct.length),{...options,signal:controller.signal,redirect:'error',cache:'no-store'});
          if(safe&&response.ok&&method==='GET')await response.clone().text();
        }catch(error){
          if(outer?.aborted)throw error;
          failed=true;
          state.networkError=true;
          state.status=0;
          if(target===gateway)backupUntil=0;
          if(i+1>=attempts){

            throw Object.assign(new TypeError(safe?'Нет ответа от сервера. Повторите подключение.':'Ответ не получен. Проверьте результат перед повтором.'),{networkFailure:true});
          }
        }finally{
          clearTimeout(timer);
          outer?.removeEventListener('abort',abort);
        }
        if(failed){
          target=target===direct?gateway:direct;
          await pause(120+Math.random()*240);
          continue;
        }
        state.status=response.status;
        state.networkError=false;
        if(response.ok){
          if(safe){
            backupUntil=target===gateway?Date.now()+45000:0;

            state.route=target===gateway?'NoName Gateway':'Supabase';
            state.ms=Date.now()-start;
            state.success=Date.now();
          }
          return response;
        }
        // Never replay mutations, token exchanges, permission failures or rate limits.
        if(!safe||![500,502,503,504].includes(response.status))return response;
        if(i+1>=attempts) return response;
        const after=response.headers.get('retry-after');
        const wait=after===null?300:Math.max(0,/^\d+$/.test(after)?Number(after)*1000:Date.parse(after)-Date.now());
        if(!Number.isFinite(wait)||wait>1500)return response;
        await pause(wait+Math.random()*200);
      }
    }
    return {request,state,reset:()=>{backupUntil=0;state.success=0}};
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=createNetwork;
  else root.NoNameNetwork=createNetwork((...args)=>root.fetch(...args),root.NONAME_GATEWAY_DISABLED!==true);
})(globalThis);
