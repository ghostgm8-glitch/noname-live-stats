// Run in a disposable checkout. Never copy a production snapshot to this directory.
const fs=require('node:fs'),assert=require('node:assert/strict'),cp=require('node:child_process');
const env=process.env,offline=process.argv[2]==='--offline';
const db=offline?'https://preview.invalid':env.PREVIEW_SUPABASE_URL;
const gateway=offline?'https://preview-gateway.invalid':env.PREVIEW_GATEWAY;
const key=offline?'disabled':env.PREVIEW_PUBLISHABLE_KEY;
const web='preview.noname-stats.ru';
if(!offline){
 assert(/^https:\/\/[a-z]{20}\.supabase\.co$/.test(db)&&!db.includes('odswnpydcbkqveqyulbi'));
 assert(/^https:\/\/functions\.yandexcloud\.net\/[a-z0-9]+\?tag=preview$/.test(gateway)&&!gateway.includes('d4evqqehmqkulibcirir'));
 assert(/^sb_publishable_[\w-]+$/.test(key)&&!key.includes('eNnjcWWTKX'));
}
assert(!fs.existsSync('public-v1.json')&&!fs.existsSync('preview-dist'));
const version=require('../releases.json')[0].version;
for(const f of fs.readdirSync('.').filter(f=>/\.(html|js|webmanifest)$/.test(f))){
 let s=fs.readFileSync(f,'utf8')
  .replaceAll('https://odswnpydcbkqveqyulbi.supabase.co',db)
  .replace(/https:\/\/functions\.yandexcloud\.net\/d4evqqehmqkulibcirir(\?tag=stable)?/g,gateway)
  .replaceAll('https://noname-gateway.ghostgm8.workers.dev','https://preview-gateway.invalid')
  .replaceAll('https://s3.regru.cloud','https://preview-storage.invalid')
  .replace(/sb_publishable_-eNnjcWWTKX[\w-]+/g,key)
  .replaceAll('noname-stats.ru',web)
  .replaceAll('NoName LIVE STATS','NoName PREVIEW')
  .replaceAll('Red &amp; Black Edition','PREVIEW · '+version);
 if(offline&&f==='index.html')s=s.replace("status('Не удалось загрузить статистику. Проверь интернет-соединение.','error');","status('Тестовая база пока не подключена.','error');").replace("'Статистика временно недоступна','Проверь соединение и повтори загрузку.'","'Изолированный режим','Данные команды и рабочие аккаунты недоступны.'");
 if(f==='manifest.webmanifest'){
  const m=JSON.parse(s);m.id='/preview';m.short_name='NN Preview';m.name='NoName PREVIEW';m.description='Тестовая версия NoName';s=JSON.stringify(m,null,2);
 }
 if(f==='sw.js'){
  s=s.replace('noname-public-shell-','noname-private-preview-').replace('const { request } = event;',`const { request } = event;
  // A browser with a revoked Preview account cannot reopen cached pages offline.
  if(request.mode==='navigate'){event.respondWith(fetch(request,{cache:'no-store'}));return;}`);
 }
 if(f==='club-web-push.js')s=s.replace(/const supported=.*?;/,'const supported=()=>false;');
 if(f==='mobile.css')s+='\n.site-header h1+.sub{color:#E6BD71!important;font-weight:700}\n';
 assert(!/odswnpydcbkqveqyulbi|d4evqqehmqkulibcirir|sb_secret_[\w-]{14,}/.test(s),f);
 fs.writeFileSync(f,s);
}
for(const f of fs.readdirSync('icons').filter(x=>/^icon-|^apple-touch/.test(x))){
 const path='icons/'+f;
 const n=Number(cp.execFileSync('identify',['-format','%w',path]));
 const pts=[[.48,.76],[.76,.48],[.76,.60],[.60,.76]].map(p=>p.map(x=>Math.round(x*n)).join(',')).join(' ');
 cp.execFileSync('convert',[path,'-fill','#E6BD71','-draw','polygon '+pts,path]);
}
cp.execFileSync(process.execPath,['scripts/release-pwa.cjs',version,'--rebuild']);
cp.execFileSync(process.execPath,['scripts/package-pages.cjs','preview-dist'],{stdio:'inherit'});
fs.writeFileSync('preview-dist/preview.json',JSON.stringify({environment:'preview',version,offline,commit:env.GITHUB_SHA}));
