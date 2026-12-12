import {checkPage} from './check.mjs';
import {tables, procedures} from './routes.mjs';
const upstream = 'https://odswnpydcbkqveqyulbi.supabase.co';
const origins = new Set(['https://noname-stats.ru','https://ghostgm8-glitch.github.io']);
const apiMethods = ['GET','HEAD','POST','PATCH','PUT','DELETE'];
const functionsUsed = new Set(['club-web-account','highlights-media','highlights-audit','delete-player-account','sfl-import','web-publication']);
const authRoutes = new Map([
  ['token',['POST']], ['signup',['POST']], ['user',['GET','PUT']], ['logout',['POST']],
  ['resend',['POST']], ['recover',['POST']], ['verify',['GET','POST']], ['.well-known/jwks.json',['GET']],
]);
const inputHeaders = ['accept','apikey','authorization','content-type','prefer','range','range-unit','accept-profile','content-profile','x-client-info','x-supabase-api-version','if-match','if-none-match','accept-language'];
const outputHeaders = ['content-type','content-range','range-unit','accept-ranges','etag','preference-applied','retry-after','www-authenticate','content-profile','allow'];
const maxBody = 4 * 1024 * 1024;
function methods(path){
  if(path==='/health'||path==='/check')return ['GET','HEAD'];
  if(path.startsWith('/rest/v1/rpc/')&&procedures.has(path.slice(13)))return ['GET','HEAD','POST'];
  if(path.startsWith('/rest/v1/')&&tables.has(path.slice(9)))return apiMethods;
  if(path.startsWith('/auth/v1/'))return authRoutes.get(path.slice(9));
  if(path.startsWith('/functions/v1/')&&functionsUsed.has(path.slice(14)))return ['POST'];
}
async function boundedBody(request){
  if(!request.body)return null;
  if(Number(request.headers.get('content-length'))>maxBody)throw new RangeError();
  const reader=request.body.getReader(), chunks=[];
  let length=0;
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    length+=value.byteLength;
    if(length>maxBody){await reader.cancel();throw new RangeError();}
    chunks.push(value);
  }
  return new Blob(chunks);
}
export async function handle(request,env,send=fetch){
  const url=new URL(request.url), origin=request.headers.get('origin');
  const headers=new Headers({'cache-control':'private, no-store','referrer-policy':'no-referrer','vary':'Origin, Access-Control-Request-Method, Access-Control-Request-Headers'});
  function json(status,value){
    headers.set('content-type','application/json; charset=utf-8');
    return new Response(request.method==='HEAD'?null:JSON.stringify(value),{status,headers});
  }
  if(origin&&!origins.has(origin))return json(403,{error:'origin'});
  if(origin)headers.set('access-control-allow-origin',origin);
  const allowed=methods(url.pathname);
  if(!allowed)return json(404,{error:'route'});
  if(request.method==='OPTIONS'){
    const wanted=request.headers.get('access-control-request-method');
    const names=(request.headers.get('access-control-request-headers')||'').toLowerCase().split(',').map(s=>s.trim()).filter(Boolean);
    if(!allowed.includes(wanted)||names.some(name=>!inputHeaders.includes(name)))return json(403,{error:'preflight'});
    headers.set('access-control-allow-methods',allowed.join(', '));
    headers.set('access-control-allow-headers',inputHeaders.join(', '));
    headers.set('access-control-max-age','600');
    return new Response(null,{status:204,headers});
  }
  if(!allowed.includes(request.method)){headers.set('allow',allowed.join(', '));return json(405,{error:'method'});}
  const health=url.pathname==='/health';
  const diagnostic=health||url.pathname==='/check';
  const binding=diagnostic?env.HEALTH_LIMIT:env.API_LIMIT;
  let phase="limit";
  try {
    if(!(await binding.limit({key:request.headers.get('cf-connecting-ip')||'unknown'})).success){
      headers.set('retry-after','60');return json(429,{error:'rate_limit'});
    }
    if(url.pathname==='/check'){
      const page=checkPage(request.method);
      if(origin)page.headers.set('access-control-allow-origin',origin);
      page.headers.set('vary','Origin');
      return page;
    }
    /** @type {RequestInit & {headers: Headers}} */
    const init={method:request.method,redirect:'manual',cache:'no-store',headers:new Headers()};
    for(const name of inputHeaders)if(request.headers.has(name))init.headers.set(name,request.headers.get(name));
    if(origin)init.headers.set('origin',origin);
    if(health){
      const start=Date.now();
      // No client credentials are used by the reachability probe.
      const probe=await send(upstream+'/rest/v1/',{redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(6000)});
      await probe.body?.cancel();
      return json(200,{gateway:'ONLINE',supabase:'REACHABLE',http_status:probe.status,latency_ms:Date.now()-start,version:'1.0.0-rc.4'});
    }
    if(request.headers.has('content-encoding'))return json(415,{error:'encoding'});
    phase="body";
    init.body=await boundedBody(request);
    init.signal=AbortSignal.timeout(url.pathname.startsWith('/functions/v1/')?120000:30000);
    phase="send";
    const result=await send(upstream+url.pathname+url.search,init);
    phase="response";
    if(result.status>=300&&result.status<400&&result.status!==304){
      const location=result.headers.get('location');
      const target=location&&new URL(location,upstream);
      const official=target?.origin==='https://noname-stats.ru'&&target.pathname==='/';
      const native=target?.protocol==='nonameadmin:'&&target.host==='auth'&&['/confirm','/recover','/email'].includes(target.pathname);
      if(!['GET','HEAD'].includes(request.method)||url.pathname!=='/auth/v1/verify'||!(official||native)||target.username||target.password){
        await result.body?.cancel();return json(502,{error:'redirect'});
      }
      headers.set('location',target.href);
    }
    for(const name of outputHeaders)if(result.headers.has(name))headers.set(name,result.headers.get(name));
    headers.set('access-control-expose-headers',outputHeaders.join(', '));
    return new Response(result.body,{status:result.status,headers});
  }catch(error){
    if(error instanceof RangeError)return json(413,{error:'size'});
    if(health)return json(503,{gateway:'ONLINE',supabase:'UNCONFIRMED',http_status:null,version:'1.0.0-rc.4'});
    return json(error.name==='TimeoutError'?504:502,{error:'upstream_unavailable',phase});
  }
}
export default {fetch:(request,env)=>handle(request,env)};
