// Public read-only acceptance page. No session, browser storage or external assets.
export function checkPage(method){
  const script = function(){
    const out=document.querySelector('output')
    const get=async path=>{
      const response=await fetch(path,{headers:{apikey:'sb_publishable_-eNnjcWWTKXthDAdEm52WQ_XiT3Ipme'},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(16000)})
      if(!response.ok)throw Error('HTTP '+response.status)
      return response.json()
    }
    async function run(){
      const start=performance.now()
      try{
        const [seasons,matches]=await Promise.all([
          get('/rest/v1/seasons?select=id,title&is_published=eq.true'),
          get('/rest/v1/matches?select=season_id,opponent,home_score,away_score&is_published=eq.true&status=eq.completed')
        ])
        if(!Array.isArray(seasons)||!Array.isArray(matches)||!matches.length||!seasons.length)throw Error('Нет данных')
        const rows=seasons.map(s=>{
          const list=matches.filter(m=>m.season_id===s.id)
          const total=key=>list.reduce((sum,m)=>sum+m[key],0)
          if(list.some(m=>!Number.isInteger(m.home_score)||!Number.isInteger(m.away_score)))throw Error('Неполные данные')
          return s.title+' · Матчей '+list.length+' · '+total('home_score')+':'+total('away_score')
        })
        out.textContent=['Статистика загружена',...rows,'Время загрузки · '+Math.round(performance.now()-start)+' мс'].join('\\n')
        out.style.color='#59D99B'
      }catch(e){
        out.style.color='#FF858D'
        out.textContent='Не удалось загрузить статистику. '+(/^HTTP [0-9]{3}$/.test(e.message)?e.message:'Проверьте соединение.')
      }
    }
    run()
  }
  const nonce=crypto.randomUUID().replaceAll('-','')
  const html=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NoName · Проверка связи</title>
  <style nonce="${nonce}">body{background:#0C0C0E;color:white;font:16px/1.6 system-ui;margin:16px}main{max-width:440px;margin:12vh auto;background:#19191D;padding:20px;border-radius:16px}output{display:block;white-space:pre-line}small{color:#A5A5B0}a{display:block;text-align:center;padding:12px;background:#C91E33;color:white;text-decoration:none;border-radius:12px;margin:20px 0}</style>
  <main><small>NONAME LIVE STATS</small><h2>Проверка подключения</h2><output aria-live="polite">Загрузка матчей…</output><a href="/check">Проверить ещё раз</a><small>Только опубликованные матчи. Авторизация и доступ к кабинету проверяются отдельно.</small></main>
  <script nonce="${nonce}">(${script.toString()})()</script></html>`
  return new Response(method==='HEAD'?null:html,{headers:{'content-type':'text/html;charset=utf-8','cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`}})
}
