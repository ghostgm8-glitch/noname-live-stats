'use strict';
const {Readable}=require('node:stream');
const {createServer}=require('./server.cjs');
const path=require('node:path');
function make(options){
 const listener=createServer({...options,shared:true}).listeners('request')[0];
 return async function handler(event){
  const deny={statusCode:403,headers:{'Cache-Control':'no-store','Content-Type':'text/plain'},body:'Forbidden'};
  const refuse=reason=>({...deny,headers:{...deny.headers,'X-Preview-Check':reason}});
  // Yandex omits apiGateway for ordinary REST requests without extra context.
  // IAM limits invocation to the Preview gateway. Validate both configured routes.
  const ctx=event.requestContext;
  if(event.version!=='1.0'||!ctx?.requestId||!ctx.requestTimeEpoch||ctx.httpMethod!==event.httpMethod||
     !['GET','HEAD','POST'].includes(event.httpMethod)||event.resource!==(event.path==='/'?'/':'/{path+}'))return refuse('gateway');
  const headers=Object.fromEntries(Object.entries(event.headers||{}).map(([k,v])=>[k.toLowerCase(),v]));
  if(headers.host!=='preview.noname-stats.ru')return refuse('host');
  // The private function is invoked only by API Gateway. Its HTTP listener
  // redirects to TLS before invoking the integration. No client override.
  if(headers['x-forwarded-proto']===undefined)
   headers['x-forwarded-proto']='https';
  if(headers['x-forwarded-proto']!=='https')return refuse('protocol');
  const name=event.path;
  if(!/^\/[A-Za-z0-9._/-]*$/.test(name)||name.includes('..'))return refuse('path');
  if((event.body||'').length>18000)return deny;
  const req=Readable.from([Buffer.from(event.body||'',event.isBase64Encoded?'base64':'utf8')]);
  const query=new URLSearchParams(event.queryStringParameters||{}).toString();
  Object.assign(req,{method:event.httpMethod,headers,url:name+(query?'?'+query:'')});
  const result={headers:{},isBase64Encoded:true};
  await listener(req,{
   setHeader(k,v){result.headers[k]=v},
   writeHead(status,h){result.statusCode=status;Object.assign(result.headers,h)},
   end(body){result.body=req.method==='HEAD'?'':Buffer.from(body).toString('base64')}
  });
  return Buffer.byteLength(JSON.stringify(result))<3300000?result:{...deny,statusCode:502};
 };
}
let serve;
exports.handler=async event=>{
 if(!serve){
  const key=process.env.PREVIEW_PUBLISHABLE_KEY;
  if(!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key||'')||key.startsWith('sb_publishable_-eNnjcWWTKX'))throw Error('Missing Preview key');
  serve=make({key,owner:process.env.PREVIEW_OWNER_ID,bundle:path.join(__dirname,'bundle')});
 }
 return serve(event);
};
exports.make=make;
