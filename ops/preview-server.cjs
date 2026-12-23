// Bind only to loopback. Reverse proxy must provide TLS and rate limiting.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const release=process.argv[2];
if(JSON.parse(fs.readFileSync(path.join(release,'preview.json'))).environment!=='preview')throw Error('wrong build');
const allow=JSON.parse(fs.readFileSync(process.argv[3]));
if(!Object.keys(allow).length)throw Error('Missing tester list');
const digest=x=>crypto.createHash('sha256').update(x).digest();
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.png':'image/png','.json':'application/json','.webmanifest':'application/manifest+json'};
http.createServer((req,res)=>{
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');
 const auth=req.headers.authorization||'';
 const raw=Buffer.from(auth.slice(6),'base64').toString(),i=raw.indexOf(':'),user=raw.slice(0,i);
 const expected=Object.hasOwn(allow,user)?allow[user]:'';
 if(!auth.startsWith('Basic ')||i<1||!/^[a-f0-9]{64}$/.test(expected)||!crypto.timingSafeEqual(digest(raw.slice(i+1)),Buffer.from(expected,'hex'))){
  res.writeHead(401,{'WWW-Authenticate':'Basic realm="NoName Preview", charset="UTF-8"'});return res.end();
 }
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end()}
 try{
  const root=fs.realpathSync(release);
  let u=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(u.endsWith('/'))u+='index.html';
  const file=fs.realpathSync(path.join(root,u));
  const mime=types[path.extname(file)];
  if(!file.startsWith(root+path.sep)||!mime||!fs.statSync(file).isFile())throw Error();
  res.setHeader('Content-Type',mime);res.end(fs.readFileSync(file));
 }catch{res.writeHead(404);res.end()}
}).listen(Number(process.env.PORT||8270),'127.0.0.1');
