'use strict';
const assert=require('node:assert/strict');
const {check}=require('./check-closed.cjs');
const api=require('./function.cjs').make({
 key:'sb_publishable_fixture',owner:'00000000-0000-0000-0000-000000000001',
 bundle:process.argv[2],request:()=>{throw Error('No upstream request expected')}
});
const request=async url=>{
 const u=new URL(url);
 const r=await api({path:u.pathname,headers:{Host:u.host,'X-Forwarded-Proto':'https'},version:'1.0',resource:u.pathname==='/'?'/':'/{path+}',requestContext:{requestId:'fixture',requestTimeEpoch:123,httpMethod:'GET'},httpMethod:'GET',queryStringParameters:Object.fromEntries(u.searchParams)});
 return new Response(Buffer.from(r.body,'base64'),{status:r.statusCode,headers:r.headers});
};
(async()=>{
 await check(request);
 for(const status of [200,302,403,502])await assert.rejects(check(async()=>new Response('wrong',{status})),assert.AssertionError);
 await assert.rejects(check(async()=>new Response('unknown',{status:401,headers:{'cache-control':'no-store','content-type':'text/html'}})),assert.AssertionError);
 console.log('Anonymous access checks reject exposed files, wrong login and broken routing');
})().catch(e=>{console.error(e.message);process.exitCode=1});
