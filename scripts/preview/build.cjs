'use strict';
// Run in an isolated output directory. Never package or serve the repository root.
const fs=require('node:fs'),path=require('node:path'),{execFileSync:exec}=require('node:child_process'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const host='preview.noname-stats.ru';
const ref='svssdeyckznvmhkeynkc',gateway='d4e7bmuubpepvdbtr4gi';
function build(out,key){
 assert(/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)&&!key.startsWith('sb_publishable_-eNnjcWWTKX'));
 fs.mkdirSync(out);fs.mkdirSync(path.join(out,'scripts'));
 const put=(f,s)=>fs.writeFileSync(path.join(out,f),s);
 exec(process.execPath,[path.join(root,'scripts/release-pwa.cjs'),'--check']);
 const names=JSON.parse(read('sw.js').match(/^const INTEGRITY = (.*);$/m)[1]);
 const replace=s=>s.replaceAll('odswnpydcbkqveqyulbi',ref)
 .replaceAll('d4evqqehmqkulibcirir?tag=stable',gateway).replaceAll('d4evqqehmqkulibcirir',gateway)
 .replace(/sb_publishable_-eNnjcWWTKX[\w-]+/g,key)
 .replaceAll('noname-stats.ru',host).replaceAll('s3.regru.cloud','preview.invalid');
 for(const url of Object.keys(names)){
   const f=url.split('?')[0].slice(2);
   assert(/^(?:icons\/)?[\w-]+\.(?:js|html|css|webmanifest|json|png)$/.test(f));
   if(f.startsWith('icons/'))continue;
   put(f,replace(read(f)).replaceAll(key,'preview-session'));
 }
 const get=f=>fs.readFileSync(path.join(out,f),'utf8');
 const manifest=JSON.parse(get('manifest.webmanifest'));
 Object.assign(manifest,{name:'NoName PREVIEW',short_name:'PREVIEW',id:'/preview',start_url:'/?preview=1',scope:'/',theme_color:'#E6BD71',description:'Закрытая версия NoName'});

 fs.mkdirSync(path.join(out,'icons'));
 for(const f of ['noname-mark.png','notification-badge.png'])fs.copyFileSync(path.join(root,'icons',f),path.join(out,'icons',f));
 for(const f of ['icon-192.png','icon-512.png','icon-512-maskable.png','apple-touch-icon.png','favicon.png']){
   const file=path.join(root,'icons',f),size=Number(exec('identify',['-format','%w',file]));
   assert(size>0);
   exec('convert',[file,'-fill','#E6BD71','-draw','polygon '+[[.48,.75],[.75,.48],[.75,.60],[.60,.75]].map(pt=>pt.map(n=>Math.round(n*size)).join(',')).join(' '),'-strip',path.join(out,'icons',f)]);
 }
 // The installer can fetch icons outside the session. Keep all PNGs private.
 for(const icon of manifest.icons){
   const file=icon.src.split('?')[0];
   assert(/^\.\/icons\/icon-(192|512|512-maskable)\.png$/.test(file));
   icon.src='data:image/png;base64,'+fs.readFileSync(path.join(out,file)).toString('base64');
 }
 put('manifest.webmanifest',JSON.stringify(manifest,null,2));
 // The browser fetches manifests without cookies unless explicitly opted in.
 let html=get('index.html').replace('<link rel="manifest" href="./manifest.webmanifest','<link rel="manifest" crossorigin="use-credentials" href="./manifest.webmanifest');
 assert(html.includes('<link rel="manifest" crossorigin="use-credentials" href="./manifest.webmanifest'));
 const start=html.indexOf('const historicalEdition = (');const end=html.indexOf('const periodDB=',start);
 assert(start>0&&end>start);
 html=html.slice(0,start)+'const historicalEdition={seasons:[],data:{matches:[]}};\n'+html.slice(end);
 html=html.replace('Red &amp; Black Edition','PREVIEW · 4.0.0');
 assert(html.includes('PREVIEW · 4.0.0'));
 html=html.replace("const backupKey='noname.public.v1';","const backupKey='noname.preview.v1';");
 html=html.replace(/async function readBackup\(preferred\)[\s\S]*?const retryButton=/,'async function readBackup(){return null}\nconst retryButton=')
 .replaceAll('noname.viewer.','noname.preview.viewer.').replace(/<title>.*?<\/title>/,'<title>NoName PREVIEW</title>')
 .replaceAll("'https://"+ref+".supabase.co'", "location.origin+'/_data'");
 assert(!html.includes('public-v1.json'));
 put('index.html',html);
 const history=JSON.parse(get('releases.json'));
 assert(!history.some(r=>r.version==='4.0.0'));
 history.unshift({version:'4.0.0',title:'Preview Infrastructure & Release Management Completion',published:null,summary:'Закрытая тестовая версия Web и PWA.'});
 put('releases.json',JSON.stringify(history));
 put('network.js',get('network.js')
 .replace("'https://"+ref+".supabase.co'","location.origin+'/_data'")
 .replace("'https://functions.yandexcloud.net/"+gateway+"'","location.origin+'/_gateway'")
 .replaceAll("credentials:'omit'","credentials:'same-origin'"));
 // Account status comes from the gateway on each page load. No access to player sessions.
 put('personal-center.js',get('personal-center.js').replace('nonameadmin://','nonamepreview://')
 .replace(/header.append\(make\('h2','Гостевой режим'[\s\S]*?header.append\(links\);/,"header.append(make('h2','Просмотр Preview'),make('p','Только опубликованные тестовые данные.'));")
 .replace(",\n        entry('message','Обратная связь','',showFeedback)",'')
 .replace(/entry\('message','Обратная связь'.*showFeedback\),/,'')
 .replace(/entry\('video','NoName Highlights'.*publicHighlights\),/,'')


 .replaceAll("Аккаунт активен","Preview · Нажмите для выхода")

 );
 put('award-web.js',get('award-web.js')
 .replace(/if\(!more.querySelector.*more.prepend.*$/m,'')

 .replace("if(location.hostname==='preview.noname-stats.ru')reload();else fill();", "fill();fetch('/_role',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(d=>window.NoNameDashboard?.set(d)).catch(()=>window.NoNameDashboard?.set({}));")
 .replace("document.addEventListener('visibilitychange',()=>{if(!document.hidden)reload()});","document.addEventListener('visibilitychange',()=>{if(!document.hidden)fetch('/_role',{cache:'no-store'}).then(r=>{if(!r.ok)location.replace('/')}).catch(()=>window.NoNameDashboard?.set({}))});"));
 // Never mount production account flows, vote requests or push handlers in this build.
 put('club-account.js',`const previewLogout=async()=>{
 if(!confirm('Выйти из Preview?'))return;
 try{const response=await fetch('/_logout',{method:'POST'});if(response.ok){location.replace('/');return}}catch{}
 alert('Выход не выполнен. Проверьте сеть.');
};
const profile=document.getElementById('clubAccountOpen');
profile.setAttribute('aria-label','Выйти из Preview');
profile.querySelector('span').textContent='Выйти';
profile.onclick=previewLogout;
document.getElementById('highlightsOpen').classList.add('hidden');
globalThis.NoNameClubAccount={mount:()=>({snapshot:()=>({state:'guest'}),openProfile:previewLogout,openLogin:previewLogout,updateFavorite:()=>false,award:async()=>{throw Error('Preview')},showHomeSettings:()=>{}})};`);
 put('club-web-push.js','// Push disabled in private Preview.');
 put('personal-center.js',get('personal-center.js')
 .replace("const [,name,,run]=tools[id];","const [,name,,run]=tools[id];if(['votes','honours','highlights'].includes(id)){dialog(name).append(make('p','В тестовой базе этот инструмент отключён.'));return}")
 .replace("const key='noname.admin.quick.v1.'+(account.snapshot().id||'local');","const key='noname.preview.quick.'+data.subject;"));
 // No protected content may be recovered offline after logout. Check the bundle on install, never cache it.
 let worker=read('sw.js').replace('noname-public-shell-','noname-owner-preview-');
 worker=worker.slice(0,worker.indexOf('  const cache = await caches.open(CACHE_NAME);'))+`  return entries.length;
}
self.addEventListener('install',event=>event.waitUntil(installShell()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')event.waitUntil(self.skipWaiting())});
self.addEventListener('fetch',event=>{if(new URL(event.request.url).origin===self.location.origin)event.respondWith(fetch(event.request,{cache:'no-store'}))});
`;
 assert(worker.includes('async function installShell()')&&worker.includes('return entries.length;'));
 put('sw.js',worker);
 put('scripts/release-pwa.cjs',replace(read('scripts/release-pwa.cjs')).replace('https://'+ref+'.supabase.co https://functions.yandexcloud.net/'+gateway,''));
 const release=path.join(out,'scripts/release-pwa.cjs');
 exec(process.execPath,[release,'4.0.0','--rebuild']);
 exec(process.execPath,[release,'--check']);fs.unlinkSync(release);fs.rmdirSync(path.dirname(release));
 for(const f of fs.readdirSync(out)){
   if(f==='icons')continue;
   assert(!get(f).includes(ref)&&!get(f).includes(gateway)&&!get(f).includes(key)&&!/odswnpydcbkqveqyulbi|d4evqqehmqkulibcirir|sb_publishable_-eNnjcWWTKX|https:\/\/noname-stats\.ru|nonameadmin:|sb_secret_|s3\.regru\.cloud/.test(get(f)),f);
 }
}
module.exports={build};
