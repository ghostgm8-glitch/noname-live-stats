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
function rpc<T>(name: string, data: unknown, token: string, elevated = false) {
  return upstream<T>('/rest/v1/rpc/'+name,'POST',data,token,elevated);
}

async function action(body: Body, origin: string, request: Request) {
 if(!body.q||typeof body.q!=='object')throw new Failure(400,'input');
 if(!body.session) return upstream('/rest/v1/rpc/team_vote','POST',{q:body.q});
 const session=await unseal(body.session);
 return rpc('team_vote',{q:body.q},session.access);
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
