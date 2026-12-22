const env = Deno.env;
const supabase = env.get('SUPABASE_URL')!;
const publishable = env.get('SB_PUBLISHABLE_KEY') ?? env.get('SUPABASE_ANON_KEY')!;
const service = env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const primary = 'https://noname-stats.ru';
const legacy = 'https://ghostgm8-glitch.github.io';
const roots = new Map([[primary, primary + '/'], [legacy, legacy + '/noname-live-stats/']]);
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const bytes = (value: string) => Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')), c => c.charCodeAt(0));
const aad = encoder.encode('NoName Club Management browser session v1');
const allowedTypes = new Set(['confirm','recovery','email']);
const notifications = new Set(['count','list','peek','open','read_all','preferences','devices','test_device','mute_device']);
const preferenceKeys = new Set(['upcoming_matches','team_results','personal_results','rating_changes','achievements','announcements','new_videos','missed_video_push']);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

class Failure extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}
type Session = { access: string; refresh: string; expires_at: number };
type AuthResponse = { access_token?: string; refresh_token?: string; expires_at?: number; expires_in?: number; user?: { id: string } };
type Body = Record<string, unknown>;
type RuntimeConfig = { session_key?: string; public_key?: string };
let cached: { expires: number; config: RuntimeConfig } | undefined;

async function runtimeConfig() {
  if(cached && cached.expires>Date.now())return cached.config;
  const config=await rpc<RuntimeConfig>('club_runtime_configuration',{p_service:'account'},service,true);
  cached={config,expires:Date.now()+60000};
  return config;
}

async function sealKey() {
  const raw = env.get('CLUB_WEB_SESSION_KEY') ?? (await runtimeConfig()).session_key;
  if (!raw || !/^[0-9a-f]{64}$/i.test(raw)) throw new Failure(503, 'unavailable');
  const key = Uint8Array.from(raw.match(/../g)!, pair => parseInt(pair,16));
  return crypto.subtle.importKey('raw',key,'AES-GCM',false,['encrypt','decrypt']);
}
async function seal(session: Session) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},
    await sealKey(),encoder.encode(JSON.stringify(session))));
  return base64(iv) + '.' + base64(encrypted);
}
async function unseal(value: unknown): Promise<Session> {
  if (typeof value !== 'string' || value.length > 9000 || !/^[\w-]{16}\.[\w-]+$/.test(value)) throw new Failure(401,'session');
  const [iv, encrypted] = value.split('.');
  try {
    const raw = await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:aad},await sealKey(),bytes(encrypted));
    const session = JSON.parse(decoder.decode(raw)) as Session;
    if (!session.access || !session.refresh) throw new Error();
    return session;
  } catch (error) {
    if (error instanceof Failure) throw error;
    throw new Failure(401,'session');
  }
}
async function upstream<T>(path: string, method: string, payload?: unknown, token?: string, elevated = false): Promise<T> {
  const headers: Record<string,string> = {apikey:elevated ? service : publishable, 'content-type':'application/json'};
  if (token) headers.authorization = 'Bearer ' + token;
  const res = await fetch(supabase + path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),
    signal:AbortSignal.timeout(12000),redirect:'error'});
  const raw = await res.text();
  const value = raw ? JSON.parse(raw) : null;
  if (!res.ok) {
    const code = value?.error_code ?? value?.code;
    const publicCode = ['invalid_credentials','email_not_confirmed','weak_password','same_password','invalid_current_password',
      'over_email_send_rate_limit','over_request_rate_limit','otp_expired','flow_state_not_found'].includes(code) ? code
      : res.status===401 ? 'session' : code==='42501'||res.status===403 ? 'forbidden' : 'unavailable';
    throw new Failure(res.status>=500?502:res.status,publicCode);
  }
  return value as T;
}
function string(value: unknown, min: number, max: number) {
  if (typeof value !== 'string' || value.length<min || value.length>max) throw new Failure(400,'input');
  return value;
}
function redirect(origin: string, type: string) { return roots.get(origin)! + '?account=' + type; }
function challenge(body: Body) {
  const hash = string(body.challenge,43,43);
  if (!/^[\w-]{43}$/.test(hash)) throw new Failure(400,'input');
  return {code_challenge:hash,code_challenge_method:'s256'};
}
function rpc<T>(name: string, data: unknown, token: string, elevated = false) {
  return upstream<T>('/rest/v1/rpc/'+name,'POST',data,token,elevated);
}
async function protectedSession(data: AuthResponse) {
  if (!data.access_token || !data.refresh_token) throw new Failure(401,'session');
  const user = await upstream<{id:string}>('/auth/v1/user','GET',undefined,data.access_token);
  const allowed = await rpc<{allowed:boolean}>('club_web_actor',{p_user:user.id},service,true);
  if (!allowed.allowed) {
    await upstream('/auth/v1/logout?scope=local','POST',undefined,data.access_token).catch(()=>{});
    throw new Failure(403,'use_android');
  }
  const expires_at = data.expires_at ?? Math.floor(Date.now()/1000)+(data.expires_in || 600);
  return {session:await seal({access:data.access_token,refresh:data.refresh_token,expires_at}),expires_at};
}
async function submitFeedback(body: Body, origin: string, request: Request) {
  if(origin!==primary)throw new Failure(403,'origin');
  const id=string(body.id,36,36);
  const category=string(body.category,1,16);
  const subject=string(body.subject,1,120).trim();
  const message=string(body.message,1,1500).trim();
  const contact=body.contact===undefined?'':string(body.contact,0,160).trim();
  const details=body.details as Body;
  if(!uuid.test(id)||!['bug','idea','stats','video','account','other'].includes(category)||subject.length<3||message.length<10
    ||body.website||!details||typeof details!=='object'||Array.isArray(details))throw new Failure(400,'input');
  const version=string(details.version,5,24);
  const device=string(details.device,1,12);
  const browser=string(details.browser,1,16);
  const section=string(details.section,1,12);
  if(!/^\d+\.\d+\.\d+$/.test(version)||!['mobile','desktop','standalone'].includes(device)
    ||!['Chrome','Samsung Internet','Safari','Firefox','Edge','Другой'].includes(browser)||section!=='more')
    throw new Failure(400,'input');
  let actor:string|null=null;
  if(body.session!==undefined) {
    const session=await unseal(body.session);
    actor=(await upstream<{id:string}>('/auth/v1/user','GET',undefined,session.access)).id;
    if(!uuid.test(actor) || !(await rpc<{allowed:boolean}>('club_web_actor',{p_user:actor},service,true)).allowed)
      throw new Failure(403,'forbidden');
  }
  const network=request.headers.get('cf-connecting-ip');
  const limiter=actor?'account:'+actor:network&&/^[a-f0-9:.]{3,48}$/i.test(network)?'guest:'+network:null;
  let bucket:string|null=null;
  if(limiter){
    const key=await crypto.subtle.importKey('raw',encoder.encode(service),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    bucket=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode('web-feedback:'+limiter))),
      value=>value.toString(16).padStart(2,'0')).join('');
  }
  const result=await rpc<string>('club_submit_feedback',{
    p_id:id,p_actor:actor,p_bucket:bucket,p_category:category,p_subject:subject,p_message:message,
    p_contact:contact,p_version:version,p_device:device,p_browser:browser,p_section:section,
  },service,true);
  if(result==='limited')throw new Failure(429,'feedback_limit');
  if(result==='conflict')throw new Failure(409,'feedback_conflict');
  if(result!=='sent')throw new Failure(503,'unavailable');
  return {accepted:true};
}

async function action(body: Body, origin: string, request: Request) {
  switch (body.action) {
    case 'award': {
      if(!body.q || typeof body.q!=='object' || Array.isArray(body.q)) throw new Failure(400,'input');
      if(body.session) return rpc('team_vote',{q:body.q},(await unseal(body.session)).access);
      if(body.native){
        const access=string(body.native,40,8000);
        await upstream('/auth/v1/user','GET',undefined,access);
        return rpc('team_vote',{q:body.q},access);
      }
      return upstream('/rest/v1/rpc/team_vote','POST',{q:body.q});
    }
    case 'feedback':
      return submitFeedback(body,origin,request);
    case 'signin':
      return protectedSession(await upstream<AuthResponse>('/auth/v1/token?grant_type=password','POST',{
        email:string(body.email,3,254).trim(),password:string(body.password,1,128),
      }));
    case 'signup': {
      try {
        const account = await upstream<AuthResponse>('/auth/v1/signup?redirect_to='+encodeURIComponent(redirect(origin,'confirm')),
          'POST',{email:string(body.email,3,254).trim(),password:string(body.password,8,128),data:{noname_player_id:string(body.player,1,100)},...challenge(body)});
        if (account.access_token) await upstream('/auth/v1/logout?scope=local','POST',undefined,account.access_token);
      } catch (error) {
        if (!(error instanceof Failure) || error.status!==422 || error.code!=='unavailable') throw error;
      }
      return {accepted:true};
    }
    case 'recover':
      await upstream('/auth/v1/recover?redirect_to='+encodeURIComponent(redirect(origin,'recovery')),
        'POST',{email:string(body.email,3,254).trim(),...challenge(body)});
      return {accepted:true};
    case 'resend':
      await upstream('/auth/v1/resend?redirect_to='+encodeURIComponent(redirect(origin,'confirm')),
        'POST',{email:string(body.email,3,254).trim(),type:'signup'});
      return {accepted:true};
    case 'exchange':
      if (typeof body.type!=='string' || !allowedTypes.has(body.type)) throw new Failure(400,'input');
      return protectedSession(await upstream<AuthResponse>('/auth/v1/token?grant_type=pkce','POST',{
        auth_code:string(body.code,16,128),code_verifier:string(body.verifier,43,128),
      }));
  }
  const session = await unseal(body.session);
  if (body.action==='refresh') return protectedSession(await upstream<AuthResponse>('/auth/v1/token?grant_type=refresh_token','POST',{
    refresh_token:session.refresh,
  }));
  if (body.action==='signout') {
    await upstream('/auth/v1/logout?scope=local','POST',undefined,session.access);
    return {ok:true};
  }
  if (body.action==='profile') {
    const account = await rpc<{status:string}>('mobile_account_status',{},session.access);
    if (account.status!=='active') return {account};
    const user = await upstream<{email?:string}>('/auth/v1/user','GET',undefined,session.access);
    const debt = await rpc('club_own_debt',{},session.access);
    return {account,email:user.email,debt};
  }
  if(body.action==='player_preference'){
    if(body.key!=='home'&&body.key!=='favorite')throw new Failure(400,'input');
    if(body.revision!==undefined&&(!Number.isInteger(body.revision)||Number(body.revision)<0||Number(body.revision)>2147483646))throw new Failure(400,'input');
    return {result:await rpc('club_player_preference',{p_key:body.key,p_revision:body.revision,p_value:body.value},session.access)};
  }
  if (body.action==='notifications') {
    const operation = string(body.operation,1,32);
    if (!notifications.has(operation)) throw new Failure(400,'input');
    const args: Body = {};
    if (['devices','test_device'].includes(operation)) {
      for(const field of ['installation','proof']){
        const value=body[field];
        if(typeof value!=='string'||!uuid.test(value))throw new Failure(400,'input');
        args[field]=value;
      }
    }
    if (['open','peek','mute_device'].includes(operation)) {
      if (typeof body.id!=='string'||!uuid.test(body.id)) throw new Failure(400,'input');
      args.id=body.id;
    }
    if (operation==='preferences' && body.key!==undefined) {
      if (typeof body.key!=='string'||!preferenceKeys.has(body.key)||typeof body.value!=='boolean') throw new Failure(400,'input');
      args.key=body.key;
      args.value=body.value;
    }
    return {result:await rpc('mobile_notifications',{p_action:operation,p_args:args},session.access)};
  }
  if(body.action==='push_config') {
    const account=await rpc<{status:string}>('mobile_account_status',{},session.access);
    if(account.status!=='active')throw new Failure(403,'forbidden');
    return {public_key:env.get('CLUB_WEB_PUSH_PUBLIC_KEY')??(await runtimeConfig()).public_key??null};
  }
  if(body.action==='push_register'||body.action==='push_unregister'){
    const installation=body.installation,proof=body.proof;
    if(typeof installation!=='string'||typeof proof!=='string'||!uuid.test(installation)||!uuid.test(proof))throw new Failure(400,'input');
    const register=body.action==='push_register';
    const ok=await rpc<boolean>('club_web_push_subscription',{p_action:register?'register':'unregister',
      p_installation:installation,p_proof:proof,p_subscription:register?body.subscription:null},session.access);
    return {ok};
  }
  if (body.action==='password') {
    const next = string(body.password,8,128);
    const current = body.current===undefined?{}:{current_password:string(body.current,1,128)};
    await upstream('/auth/v1/user','PUT',{password:next,...current},session.access);
    return {ok:true};
  }
  if (body.action==='email') {
    await upstream('/auth/v1/user?redirect_to='+encodeURIComponent(redirect(origin,'email')),
      'PUT',{email:string(body.email,3,254).trim(),...challenge(body)},session.access);
    return {accepted:true};
  }
  if (body.action==='delete') {
    const answer=await upstream<{status:string}>('/functions/v1/delete-player-account','POST',{
      password:string(body.password,1,128),
    },session.access);
    if(answer?.status!=='deleted')throw new Failure(409,'unavailable');
    return {ok:true};
  }
  throw new Failure(400,'input');
}

Deno.serve(async request => {
  const origin=request.headers.get('origin')??'';
  const headers=new Headers({
    'cache-control':'private, no-store',vary:'Origin',
    'access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'apikey, content-type',
  });
  if (!roots.has(origin)) return Response.json({code:'origin'},{status:403,headers});
  headers.set('access-control-allow-origin',origin);
  if (request.method==='OPTIONS') return new Response(null,{status:204,headers});
  if (request.method!=='POST') return Response.json({code:'method'},{status:405,headers});
  try {
    const length=Number(request.headers.get('content-length') ?? '0');
    if(length>16000) throw new Failure(413,'input');
    const reader=request.body?.getReader();
    if(!reader) throw new Failure(400,'input');
    const storage=new Uint8Array(16000);
    let offset=0;
    try {
      for (;;) {
        const chunk=await reader.read();
        if(chunk.done)break;
        if(offset+chunk.value.length>storage.length)throw new Failure(413,'input');
        storage.set(chunk.value,offset);
        offset+=chunk.value.length;
      }
    } finally { await reader.cancel().catch(()=>{}); }
    const body=JSON.parse(decoder.decode(storage.subarray(0,offset)));
    if (!body||typeof body!=='object'||Array.isArray(body)) throw new Failure(400,'input');
    return Response.json(await action(body,origin,request),{headers});
  } catch (error) {
    const result=error instanceof Failure?error:error instanceof SyntaxError?new Failure(400,'input'):new Failure(502,'unavailable');
    return Response.json({code:result.code},{status:result.status,headers});
  }
});
