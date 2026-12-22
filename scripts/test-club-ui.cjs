const { createServer }=require('node:http');
const { readFileSync,mkdirSync }=require('node:fs');
const { resolve, join }=require('node:path');
const assert=require('node:assert/strict');
const { chromium }=require(process.env.NONAME_PLAYWRIGHT || 'playwright');
const repo=resolve(__dirname,'..');
assert.ok(process.argv[2], 'Supply a verified, published autumn SeasonSource snapshot');
const data=JSON.parse(readFileSync(resolve(process.argv[2]),'utf8'));
const winterData=process.argv[3]?JSON.parse(readFileSync(resolve(process.argv[3]),'utf8')):null;
const photos=process.env.NONAME_TEST_PHOTOS ? JSON.parse(readFileSync(process.env.NONAME_TEST_PHOTOS,'utf8')) : {};
const screenshotDir=resolve(process.env.NONAME_TEST_SCREENS || 'test-screens');
const pub=data.matches.filter(row=>row.match.is_published);
assert.deepEqual([3,4].map(n=>pub.find(g=>g.match.source_match_no===n)?.match.opponent),['НЕО','ГУГА'],'Осень 2026/27 — порядок туров');
const ladoga=pub.find(row=>row.match.opponent==='Ладога');
const first=ladoga.match;
const publicSeason={id:first.season_id,title:'Осень 2026/27',is_published:true,sort_order:0};
const emptySeason={id:'winter_2026',title:'Зимний кубок 2026',is_published:true,sort_order:1};
const profile=data.players.find(player=>player.name.endsWith('Бабаев'));
const opponent=data.players.find(player=>player.name.endsWith('Кривошеин'));
const provisional=data.players.find(player=>player.name.endsWith('Юрьев'));
const types={html:'text/html',js:'application/javascript',css:'text/css',webmanifest:'application/manifest+json',png:'image/png'};
const server=createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.replace(/^\/$/,'/index.html');
 try {const body=readFileSync(resolve(repo,'.'+name));res.writeHead(200,{'content-type':types[name.split('.').at(-1)]??'text/plain'}).end(body);}
 catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,r));const host='http://localhost:'+server.address().port;
 const browser=await chromium.launch(process.env.NONAME_CHROMIUM ? {executablePath:process.env.NONAME_CHROMIUM,args:['--no-sandbox']} : {});
 const errors=[];
 try{
  const context=await browser.newContext({viewport:{width:390,height:850},deviceScaleFactor:1});
  let winterRequest;
  let winterGate;
  let failWinter=false;
  await context.route('https://functions.yandexcloud.net/**',route=>route.abort());
    await context.route('https://**.supabase.co/**',async route=>{
   const request=route.request();
   const url=new URL(request.url());
   if(url.pathname==='/rest/v1/rpc/match_event_order'){
    assert.equal(request.method(),'POST');
    assert.equal(request.headers().authorization,undefined);
    assert.ok(pub.some(row=>row.match.id===request.postDataJSON().p_match)||winterData?.matches.some(row=>row.match.id===request.postDataJSON().p_match));
    return route.fulfill({json:{}});
   }
   if(['/rest/v1/rpc/highlights_videos','/rest/v1/rpc/highlights_match_chances','/rest/v1/rpc/studio_media_list'].includes(url.pathname)){
    assert.equal(request.method(),'POST');
    assert.equal(request.headers().authorization,undefined);
    return route.fulfill({json:[]});
   }
   assert.equal(request.method(),'GET');
   assert.ok(!url.pathname.startsWith('/auth/'));
   const table=url.pathname.split('/').at(-1);
   const map={seasons:[publicSeason,emptySeason],matches:pub.map(row=>row.match),players:data.players,
    match_players:pub.flatMap(row=>row.lineup), player_match_stats:pub.flatMap(row=>row.stats),
    match_team_stats:pub.map(row=>row.teamStats).filter(Boolean),match_goals:pub.flatMap(row=>row.goals),
    match_cards:pub.flatMap(row=>row.cards),match_fives:pub.flatMap(row=>row.fives)};
   if(table==='matches'){
    assert.equal(url.searchParams.get('is_published'),'eq.true');
    if(url.searchParams.get('season_id')==='eq.'+emptySeason.id){
     winterRequest?.();
     await winterGate;
     return route.fulfill(failWinter ? {status:503,json:{message:'Offline in test'}} : {json:[]});
    }
   }
   assert.ok(map[table],table);
   await route.fulfill({json:map[table]});
  });
  await context.route('https://**.bizmrg.com/**',route=>{
   const path=photos[route.request().url()];
   if(path)return route.fulfill({path,contentType:/\.png(?:$|\?)/i.test(route.request().url())?'image/png':'image/jpeg'});
   const url=route.request().url();
   // Keep source URL and image layout assertions independent of the league CDN.
   if(new URL(url).pathname.endsWith('/player/8475/photo/698f79d571400_200x200.jpg') ||
      winterData && [...data.matches,...winterData.matches].some(row=>[
       ...Object.values(row.match.source_payload?.sfl_media?.portraits??{}),
       row.match.source_payload?.sfl_media?.crest,row.match.source_payload?.sfl?.crest,
      ].includes(url))) return route.fulfill({path:join(repo,'icons/noname-mark.png'),contentType:'image/png'});
   return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  const link=id=>host+'/?season='+first.season_id+'&match='+id+'#matchDetails';
  const tabs=(name)=>page.locator('nav [data-match-section="'+name+'"]');
  const profileTabs=()=>page.locator('nav[aria-label="Разделы профиля"]');
  await page.goto(link(first.id));await page.locator('.clean-score').waitFor({timeout:8000});
  const screenshot=(selector,name)=>page.locator(selector).screenshot({path:join(screenshotDir,name+'.png')});
  mkdirSync(screenshotDir,{recursive:true});
  await page.getByRole('button',{name:'К матчам'}).click();
  await page.locator('#matchList').waitFor();
  await page.setViewportSize({width:390,height:540});
  const lastRow=page.locator('#matchList .match').last();
  await lastRow.scrollIntoViewIfNeeded();
  const listY=await page.evaluate(()=>scrollY);
  assert.ok(listY>0,'An eleven-match list can scroll');
  await lastRow.click();
  await page.goBack();
  await page.waitForFunction(y=>Math.abs(scrollY-y)<3,listY);
  await page.setViewportSize({width:390,height:850});
  await page.locator('[data-tab=home]').click();
  const homeTab=page.locator('#homeTab');
  assert.deepEqual(await homeTab.getByRole('heading',{level:2}).allTextContents(),
   ['Последний матч','Форма команды','Итоги сезона','Общий рейтинг','Лидеры сезона','Зал славы']);
  assert.equal(await homeTab.locator('[data-home-block=form] button').count(),5);
  assert.match(await homeTab.locator('#seasonKpis').innerText(),/47:39/);
  const lastMatch=homeTab.locator('[data-home-block=last] [data-home-match]');
  assert.match(await lastMatch.innerText(),/Ладога/);
  await lastMatch.click();
  assert.match(await page.locator('#matchTitle').innerText(),/Ладога/);
  assert.ok((await page.locator('.clean-score').innerText()).includes(first.opponent));
  assert.equal(await page.locator('#adminArea').isVisible(),false);
  assert.equal(await page.locator('circle.goal-point').count(),ladoga.goals.length);
  await tabs('stats').click();
  assert.equal(await page.locator('#matchDetails .npr-rating-table tbody tr').count(),ladoga.lineup.length);
  await page.locator('#matchDetails summary').filter({hasText:'Относительно сезона'}).click();
  await page.locator('.match-rating-details > summary').click();
  assert.equal(await page.locator('#matchDetails .fold[open]').count(),2);
  const lineTable=page.locator('#matchDetails .compact-lines');
  assert.equal(await lineTable.count(),1);
  assert.deepEqual(await lineTable.locator('thead th').allTextContents(),['Показатель','ОБР','ПЗ','АТК']);
  assert.equal(await lineTable.locator('tbody tr').count(),20);
  assert.equal(await lineTable.getByText('Сейвы',{exact:true}).count(),0);
  assert.equal(await lineTable.getByText('Нереализовано',{exact:true}).count(),1);
  const keeperBlock=page.locator('#matchDetails .keeper-metrics');
  assert.equal(await keeperBlock.locator('.kpi').count(),3);
  assert.deepEqual(await keeperBlock.locator('.kpi span').allTextContents(),['Точность передач','Сейвы','Голевые ошибки']);
  for(const width of [320,360,390,430]){
   await page.setViewportSize({width,height:850});
   assert.ok(await lineTable.evaluate(node=>node.getBoundingClientRect().right<=innerWidth),'line table overflow at '+width);
  }
  await page.setViewportSize({width:390,height:850});
  await screenshot('#matchDetails .compact-lines','Match-Compact-Lines');
  await screenshot('#matchDetails .keeper-metrics','Match-Keeper-Statistics');
  await screenshot('#matchDetails .npr-panel','Match-Ratings');
  await tabs('events').click();
  assert.match(await page.locator('#matchDetails').innerText(),/Перерыв\s*2:1/);
  assert.match(await page.locator('#matchDetails').innerText(),/Второй тайм/);
  assert.match(await page.locator('#matchDetails').innerText(),/Победа · итог матча\s*4:3/);
  assert.equal(await page.locator('.clean-event').count(),ladoga.goals.length+ladoga.cards.length);
  await screenshot('#matchDetails','Match-Timeline');
  await tabs('players').click();
  await page.locator('button[data-stats-view=table]').click();
  const body=page.locator('.stats-table tbody tr:first-child th:first-child');
  const left=await body.evaluate(node=>node.getBoundingClientRect().left);
  await page.locator('.stats-table-wrap').evaluate(node=>{node.scrollLeft=300;node.scrollTop=90;});
  assert.equal(await body.evaluate(node=>node.getBoundingClientRect().left),left);
  assert.ok(await page.locator('.stats-table thead').evaluate(node =>
   Math.abs(node.closest('.stats-table-wrap').getBoundingClientRect().top-node.getBoundingClientRect().top)<=1));
  await screenshot('#matchDetails .table-view','Sticky-Table');
  await page.locator('[data-tab=team]').click();
  for(const key of ['team','lines','timing','scenarios','awards','ratings']){
   await page.locator('#analysisSection').selectOption(key);
   if(key==='ratings')assert.ok(await page.locator('#playersTab').isVisible());else assert.ok(await page.locator('#teamSummary h3').count());
  }
  await page.locator('[data-tab=team]').click();
  await page.locator('#analysisSection').selectOption('team');
  await screenshot('#teamTab','Analytics-Switch');
  await page.locator('#analysisSection').selectOption('lines');
  const keeper=page.locator('.analytics-group').filter({has:page.getByRole('heading',{name:'Вратари',exact:true})});
  await keeper.locator('summary').click();
  assert.match(await keeper.innerText(),/Сейвы в среднем за матч/);
  await page.locator('#analysisSection').selectOption('timing');
  assert.equal(await page.locator('.goal-coverage,.timing-warning').count(),0);
  assert.deepEqual(await page.locator('.timing-kpi b').allTextContents(),['47','39','+8']);
  await page.locator('#analysisSection').selectOption('matchCompare');
  await page.locator('[data-club-compare=a]').selectOption(ladoga.match.id);
  await page.locator('[data-club-compare=b]').selectOption(pub.find(row=>row.match.opponent==='Чисто пятая').match.id);
  await page.getByRole('button',{name:'Развернуть все'}).click();
  const matchGoals=page.locator('.dual-chart[data-metric="Забито"]');
  assert.equal(await matchGoals.locator('.dual-values .npr-positive').innerText(),'7');
  assert.equal(await page.locator('.dual-chart[data-metric="Пропущено"] .dual-values .npr-positive').innerText(),'3');
  await matchGoals.screenshot({path:join(screenshotDir,'Match-Comparison-Goals.png')});
  await page.locator('[data-club-compare=mode]').selectOption('lines');
  assert.ok(await page.locator('.dual-chart[data-metric="Точность передач"]').count()>1);
  await page.locator('.metric-group[data-group="Передачи"]').nth(1).screenshot({path:join(screenshotDir,'Match-Comparison-Lines.png')});
  await page.locator('[data-club-compare=mode]').selectOption('fives');
  assert.ok(await page.getByText('Пятёрки в выбранных матчах не назначены').isVisible());
  await page.locator('[data-club-compare=mode]').selectOption('team');
  assert.equal(await page.locator('#teamSummary .compare-cards .compare-card').count(),2);
  assert.ok(await page.getByRole('heading',{name:'Ключевые различия',exact:true}).isVisible());
  await screenshot('#teamSummary .compare-cards','Match-Comparison');
  await page.locator('#analysisSection').selectOption('team');
  await page.locator('[data-tab=players]').click();
  await page.locator('[data-npr-field=player]').selectOption(profile.id);
  assert.equal(await page.locator('.npr-appearances tbody tr').count(),3);
  await profileTabs().getByRole('button',{name:'Матчи',exact:true}).click();
  assert.equal(await page.locator('.npr-appearances tbody tr').count(),11);
  await screenshot('.npr-appearances','Player-Match-History');
  await page.locator('.npr-appearances button[data-npr-match]').first().click();
  await page.locator('[data-tab=players]').click();
  assert.equal(await profileTabs().getByRole('button',{name:'Матчи',exact:true}).getAttribute('aria-pressed'),'true');
  await profileTabs().getByRole('button',{name:'Статистика',exact:true}).click();
  await page.locator('[data-npr-field=profileStats]').selectOption('ratings');
  await page.getByRole('heading',{name:'Позиционные оценки'}).waitFor();
  await profileTabs().getByRole('button',{name:'Достижения',exact:true}).click();
  await page.getByRole('heading',{name:'Достижения'}).waitFor();
  await profileTabs().getByRole('button',{name:'Обзор',exact:true}).click();
  assert.equal(await page.locator('[data-npr-field=chart]').inputValue(),'match');
  assert.equal(await page.locator('[data-npr-field=length]').inputValue(),'season');
  assert.equal(await page.locator('[data-npr-field=chartView]').inputValue(),'fit');
  const graphSummary=page.locator('.npr-panel').filter({has:page.getByRole('heading',{name:'Динамика рейтинга NPR',exact:true})}).last();
  // The published season can receive corrections while the release builds.
  require('../npr-engine.js');
  const n=globalThis.NoNameNPR;
  const ratings=n.calculateRatingHistory(n.buildNPRSeason(data,first.season_id,'published'),profile.id,'all').map(x=>x.breakdown.rating);
  assert.equal(ratings.length,11);
  const summaryText=(await graphSummary.innerText()).replace(/\s+/g,' ');
  for(const [label,value] of [['Лучшая',Math.max(...ratings)],['Худшая',Math.min(...ratings)],['Последняя',ratings.at(-1)]]){
    assert.ok(summaryText.includes(label+' '+n.formatNPR(value)),summaryText);
  }
  assert.deepEqual(await page.locator('.npr-chart-value').allTextContents(),ratings.map(x=>n.formatNPR(x)));
  assert.deepEqual(await page.locator('.npr-chart-match').allTextContents(),
   Array.from({length:11}, (_, i) => '№'+(i+1)));
  await screenshot('.npr-chart-scroll','Match-Rating-Chart');
  await page.locator('[data-compare-open]').click();
  await page.locator('[data-npr-field=other]').selectOption(opponent.id);
  assert.equal(await page.locator('[data-npr-field=comparisonMode]').inputValue(),'average');
  const passes=page.locator('.dual-chart[data-metric="Передачи"]');
  const assists=page.locator('.dual-chart[data-metric="ГП"]');
  const losses=page.locator('.dual-chart[data-metric="Потери"]');
  const winner = row => row.locator('.dual-values .npr-positive');
  assert.equal(await winner(passes).innerText(),'16,60');
  assert.equal(await winner(assists).innerText(),'0,40');
  assert.equal(await winner(losses).innerText(),'2,91');
  assert.match(await passes.innerText(),/15,09.*16,60.*−1,51/s);
  assert.equal(await page.locator('.metrics-table').count(),0);
  assert.equal(await page.locator('[data-npr-field=comparisonView]').inputValue(),'chart');
  assert.equal(await page.getByText('Вратарская статистика',{exact:true}).count(),0);
  const passage=page.locator('.metric-group[data-group="Передачи"]');
  await passage.screenshot({path:join(screenshotDir,'Player-Comparison-Average.png')});
  await page.locator('[data-npr-field=comparisonMode]').selectOption('total');
  assert.match(await passes.innerText(),/166.*83.*\+83/s);
  assert.equal(await winner(passes).innerText(),'166');
  assert.equal(await winner(assists).count(),0);
  assert.equal(await winner(losses).innerText(),'26');
  await passage.screenshot({path:join(screenshotDir,'Player-Comparison-Total.png')});
  await page.locator('[data-npr-field=comparisonMode]').selectOption('percent');
  const accuracy=page.locator('.dual-chart[data-metric="Точность передач"]');
  assert.equal(await winner(accuracy).innerText(),'72,89%');
  assert.match(await accuracy.innerText(),/\+4,22 п\. п\./);
  await passage.screenshot({path:join(screenshotDir,'Player-Comparison-Percent.png')});
  await passage.locator('summary').click();
  assert.equal(await passage.getAttribute('open'),null);
  await page.locator('[data-compare-close]').click();
  await page.locator('[data-compare-open]').click();
  assert.equal(await passage.getAttribute('open'),null);
  assert.equal(await page.locator('[data-npr-field=comparisonMode]').inputValue(),'percent');
  const keeperPlayer=data.players.find(row=>row.name.endsWith('Мамедов'));
  await page.locator('[data-npr-field=other]').selectOption(keeperPlayer.id);
  await page.locator('[data-npr-field=comparisonMode]').selectOption('average');
  const saves=page.locator('.dual-chart[data-metric="Сейвы"]');
  assert.match(await saves.innerText(),/—.*12,50/s);
  assert.equal(await winner(saves).count(),0);
  await saves.screenshot({path:join(screenshotDir,'Player-Comparison-Mixed-Positions.png')});
  await page.locator('[data-npr-field=first]').selectOption(opponent.id);
  assert.equal(await page.locator('.compare-cards h3').first().innerText(),opponent.name);

  await page.locator('[data-compare-close]').click();
  await page.locator('[data-npr-field=chart]').selectOption('mean');
  assert.equal(await page.locator('.npr-chart circle').count(),11);
  assert.ok(await page.locator('.npr-chart-controls button').last().evaluate(button =>
    getComputedStyle(button).backgroundColor === 'rgba(0, 0, 0, 0)'));
  assert.equal(await page.getByText('Сезонный рейтинг предварительный',{exact:false}).count(),0);
  await page.locator('[data-npr-point]').first().click();
  assert.equal(await page.locator('.npr-four b').last().innerText(),'—');
  assert.equal(await page.locator('[data-npr-point]').first().getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.npr-selection > details').evaluate(el=>el.open),false);
  await page.locator('.npr-selection > details > summary').click();
  assert.ok(await page.locator('.npr-selection details details summary').isVisible());
  await page.locator('.npr-selection > details > summary').click();
  await page.locator('[data-npr-field=chart]').selectOption('rank');
  assert.equal(await page.locator('.npr-chart circle').count(),8);
  await page.locator('[data-npr-field=chart]').selectOption('match');
  for(const [period,count] of [['3',3],['5',5],['10',10],['season',11]]){
   await page.locator('[data-npr-field=length]').selectOption(period);
   assert.equal(await page.locator('.npr-chart circle').count(),count);
   assert.equal(await page.locator('.npr-chart-value').count(),count);
   assert.equal(await page.locator('.npr-chart-match').count(),count);
  }
  await page.locator('[data-npr-field=chartView]').selectOption('detail');
  assert.ok(await page.locator('.npr-chart-scroll').evaluate(node=>node.scrollWidth>node.clientWidth));
  await page.locator('[data-npr-field=chartView]').selectOption('fit');
  await page.locator('[data-npr-field=chart]').selectOption('mean');
  await screenshot('.npr-chart-scroll','Season-Rating-Chart');
  await page.locator('[data-npr-field=player]').selectOption(provisional.id);
  assert.equal(await page.locator('.npr-chart circle').count(),3);
  assert.equal(await page.getByText('Сезонный рейтинг предварительный',{exact:false}).count(),0);
  await page.locator('[data-npr-field=chart]').selectOption('mean');
  assert.ok(await page.getByText('Сезонный рейтинг предварительный',{exact:false}).isVisible());
  await page.evaluate(() => {
   window.restoreStorage=Storage.prototype.setItem;
   Storage.prototype.setItem=function(){throw new Error('Storage fenced by the test');};
  });
  await page.locator('[data-npr-favorite]').click();
  await page.locator('[data-tab=home]').click();
  assert.ok(await page.locator('#favoriteHome').isVisible());
  assert.ok(await page.locator('#preferencesNotice').isVisible());
  await page.evaluate(()=>{Storage.prototype.setItem=window.restoreStorage;});
  await page.locator('#retryPreferences').click();
  assert.equal(await page.locator('#preferencesNotice').isVisible(),false);
  await page.reload();
  await page.locator('[data-tab=home]').click();
  await page.locator('#favoriteHome').waitFor();
  const favoriteCard=page.locator('#favoriteHome');
  assert.equal(await favoriteCard.locator('.npr-panel').count(),0,'Favorite card must not nest another panel');
  assert.equal(await favoriteCard.locator('.favorite-identity').count(),1);
  for(const width of [320,360,390,430,768,1300]){
    await page.setViewportSize({width,height:850});
    const layout=await favoriteCard.evaluate(card=>{
      const row=card.querySelector('.favorite-identity'), avatar=card.querySelector('.favorite-avatar'), name=card.querySelector('.favorite-name'), rating=card.querySelector('.favorite-rating');
      const [a,n,r]=[avatar,name,rating].map(x=>x.getBoundingClientRect());
      return {overlap:a.right>n.left+1||n.right>r.left+1,overflow:row.scrollWidth>row.clientWidth+1, border:getComputedStyle(row).borderLeftWidth, radius:getComputedStyle(avatar).borderRadius, rows:card.querySelectorAll('.npr-metric').length};
    });
    assert.deepEqual(layout,{overlap:false,overflow:false,border:'0px',radius:'50%',rows:2},width+' compact favorite card');
  }
  await favoriteCard.locator('.favorite-identity').click();
  await page.locator('[data-npr-favorite]').waitFor();
  assert.equal(await page.locator('[data-npr-field=player]').inputValue(),provisional.id);
  await page.locator('[data-tab=home]').click();
  await page.setViewportSize({width:390,height:850});
  await favoriteCard.screenshot({path:join(screenshotDir,'Favorite-Home-Compact.png')});

  for(const width of [320,360,390,430,768,1300]){
   await page.setViewportSize({width,height:850});
   await page.locator('html').evaluate(node=>node.style.fontSize='21px');
   await page.locator('[data-tab=players]').click();
   await page.locator('[data-npr-field=player]').selectOption(profile.id);
   await profileTabs().getByRole('button',{name:'Обзор',exact:true}).click();
   assert.equal(await page.locator('.npr-chart-value').count(),11);
   assert.deepEqual(await page.locator('.npr-chart svg').evaluate(svg=>{
    const labels = [...svg.querySelectorAll('.npr-chart-value,.npr-chart-match')].map(node=>[node.textContent,node.getBBox()]);
    return labels.flatMap(([label, box],i)=>{
     const outside = box.x < 0 || box.x + box.width > svg.width.baseVal.value ||
      box.y < 0 || box.y + box.height > svg.height.baseVal.value;
     const overlaps = labels.slice(i+1).some(([, other])=>box.x<other.x+other.width && other.x<box.x+box.width &&
      box.y<other.y+other.height && other.y<box.y+box.height);
     return outside || overlaps ? [label] : [];
    });
   }),[],width+' chart label geometry');
   await profileTabs().getByRole('button',{name:'Матчи',exact:true}).click();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,width+' page overflow');
   assert.ok(await profileTabs().locator('button').evaluateAll(rows=>rows.every(row=>row.offsetHeight>=48&&getComputedStyle(row).whiteSpace==='nowrap')));
   assert.ok(await page.locator('.npr-appearances').evaluate(node=>node.getBoundingClientRect().right<=innerWidth));
   await page.locator('[data-compare-open]').click();
   await page.locator('[data-npr-field=first]').selectOption(profile.id);
   await page.locator('[data-npr-field=other]').selectOption(opponent.id);
   await page.locator('[data-npr-field=comparisonMode]').selectOption('average');
   assert.ok(await page.locator('.dual-values').count()>15);
   assert.ok(await page.locator('.dual-values:visible').evaluateAll(rows=>rows.every(node=>{
    const [a,b]=[...node.children].map(child=>child.getBoundingClientRect());
    return a.left>=0 && a.right<b.left && b.right<=innerWidth;
   })));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,width+' comparison overflow');
   if(width===320){
    const long=data.players.find(row=>row.name.endsWith('Белохвостиков'));
    await page.locator('[data-npr-field=other]').selectOption(long.id);
    const bad=await page.locator('.compare-cards h3').last().evaluate(node=>{
     const text=node.firstChild, word=text.textContent.split(' ').at(-1);
     const range=document.createRange();
     range.setStart(text,text.textContent.length-word.length);
     range.setEnd(text,text.textContent.length);
     return range.getClientRects().length;
    });
    assert.equal(bad,1,'surname split at 320 CSS px with 21px base font');
   }
   await page.locator('[data-compare-close]').click();

  }
  await page.locator('[data-tab=matches]').click();
  failWinter=true;
  await page.locator('#seasonSelect').selectOption(emptySeason.id);
  const retry=page.getByRole('button',{name:'Повторить загрузку',exact:true});
  await retry.waitFor();
  assert.equal(await page.locator('#matchList .match').count(),0);
  failWinter=false;
  await retry.click();
  await page.getByText('В этом сезоне пока нет опубликованных матчей.',{exact:true}).waitFor();
  assert.equal(await page.locator('#seasonSelect').inputValue(),emptySeason.id);
  let resumeWinter;
  winterGate=new Promise(resolve=>{resumeWinter=resolve});
  const started=new Promise(resolve=>{winterRequest=resolve});
  await page.locator('#seasonSelect').selectOption(publicSeason.id);
  await page.locator('#seasonStatus').getByText('11 матчей',{exact:true}).waitFor();
  await page.locator('#seasonSelect').selectOption(emptySeason.id);
  await started;
  assert.equal(await page.locator('#matchList .match').count(),0);
  await page.locator('#seasonSelect').selectOption(publicSeason.id);
  await page.locator('#seasonStatus').getByText('11 матчей',{exact:true}).waitFor();
  failWinter=true;
  const lateFailure=page.waitForResponse(response=>response.status()===503);
  resumeWinter();
  await lateFailure;
  await page.locator('#seasonStatus').getByText('11 матчей',{exact:true}).waitFor();
  assert.equal(await retry.count(),0);
  if(winterData){
   let winterSampleCount=1;
   const winterMatch=winterData.matches[0].match;
   const winterSeason={id:winterMatch.season_id,title:'Зимний кубок — проверка фото',is_published:true,sort_order:2};
   await context.unroute('https://**.supabase.co/**');
   await context.route('https://**.supabase.co/**',route=>{
    const table=new URL(route.request().url()).pathname.split('/').at(-1);
    const rows=winterData.matches.slice(0,winterSampleCount);
    const query=new URL(route.request().url()).searchParams;
    const map={seasons:[publicSeason,winterSeason],matches:query.get('select')?.replace(/\s/g,'')==='id,opponent,source_payload'?[...data.matches,...rows].map(r=>r.match):rows.map(r=>r.match),players:winterData.players,match_players:rows.flatMap(r=>r.lineup),player_match_stats:rows.flatMap(r=>r.stats),match_team_stats:rows.map(r=>r.teamStats).filter(Boolean),match_goals:rows.flatMap(r=>r.goals),match_cards:rows.flatMap(r=>r.cards),match_fives:rows.flatMap(r=>r.fives)};
    if(table==='matches')console.log('Winter matches request',route.request().url(),'rows',map.matches.length);
    return route.fulfill({json:map[table]??[]});
   });
   await page.goto(host+'/?season='+winterSeason.id+'&match='+winterMatch.id+'#matchDetails');
   await page.locator('.clean-score').waitFor();
   const crest=page.locator('.clean-score img.sfl-crest');
   assert.equal(await crest.getAttribute('src'),winterMatch.source_payload.sfl.crest);
   await crest.scrollIntoViewIfNeeded();
   await page.waitForFunction(()=>{const img=document.querySelector('.clean-score img.sfl-crest');return img?.complete&&img.naturalWidth>0&&!img.hidden;},null,{timeout:20000});
   assert.equal(await page.locator('#matchList .pill').innerText(),winterMatch.match_date.slice(0,10).split('-').reverse().join('.')+' · '+winterMatch.source_payload.sfl.stage);
   assert.ok(!(await page.locator('#matchTitle').innerText()).includes('№'));
   assert.equal(await page.locator('#matchList .selected').evaluate(n=>getComputedStyle(n).outlineColor),'rgb(165, 165, 176)');
   console.log('PASS: winter crest loaded, stage label and independent selection');
   await page.locator('[data-tab=players]').click();
   await page.locator('[data-npr-field=player]').selectOption('sfl-player-8475');
   const photo=page.locator('#playersTab img.sfl-portrait[src*="698f79d571400_200x200.jpg"]').filter({visible:true}).first();
   await photo.waitFor();
   await photo.scrollIntoViewIfNeeded();
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('img.sfl-portrait[src*="698f79d571400_200x200.jpg"]')).some(img=>img.complete&&img.naturalWidth>0&&!img.hidden),null,{timeout:20000});
   await page.locator('[data-npr-field=player]').selectOption('p1795098866211');
   const expected=data.matches.map(row=>row.match.source_payload?.sfl_media?.portraits?.['p1795098866211']).filter(Boolean);
   assert.ok(expected.length,'Mamedov source portrait exists');
   const portrait=page.locator('img.sfl-portrait').filter({visible:true}).first();
   console.log('Mamedov expected URLs',expected,'rendered',await page.locator('img.sfl-portrait').evaluateAll(nodes=>nodes.map(n=>({src:n.src,hidden:n.hidden,complete:n.complete,width:n.naturalWidth}))));
   await page.waitForFunction(urls=>Array.from(document.querySelectorAll('img.sfl-portrait')).some(img=>urls.includes(img.src)),expected,{timeout:10000});
   await portrait.waitFor({state:'attached'});
   await portrait.scrollIntoViewIfNeeded();
   await page.waitForFunction(urls=>Array.from(document.querySelectorAll('img.sfl-portrait')).some(img=>urls.includes(img.src)&&img.complete&&img.naturalWidth>0&&!img.hidden),expected,{timeout:20000});
   await page.locator('[data-tab=matches]').click();
   await page.locator('#matchList .match').first().click();
   await tabs('players').click();
   await page.locator('[data-stats-view=cards]').click();
   assert.ok(await page.locator('.player-card-head:visible').count()>0);
   for(const width of [320,360,390,430]){
    await page.setViewportSize({width,height:900});
    assert.ok(await page.locator('.player-card-head').evaluateAll(nodes=>nodes.every(node=>{const a=node.querySelector('.roster-name').getBoundingClientRect(),b=node.querySelector('.roster-grade').getBoundingClientRect();return !a.height||!b.height||a.right<=b.left;})), 'player card identity fits before the rating '+width);
   }
   console.log('PASS: Ivanov winter profile portrait loaded; cross-season portrait and card layout');
   await page.locator('[data-tab=players]').click();
   await page.locator('[data-npr-field=player]').selectOption('');
   await page.locator('[data-npr-field=scope]').selectOption('all');
   await page.locator('[data-npr-field=rank]').selectOption('season');
   const winterRanking=page.locator('.npr-panel').filter({has:page.getByRole('heading',{name:'Основной рейтинг',exact:true})});
   assert.ok(await winterRanking.locator('tbody tr').count()>0,'Winter rating includes players after one rated match');
   await page.locator('[data-npr-field=scope]').selectOption('gk');
   assert.equal(await winterRanking.locator('tbody tr').count(),1,'Winter goalkeeper ranks after one rated match');
   assert.equal(await page.getByText('До допуска:',{exact:false}).count(),0);
   await page.locator('[data-tab=home]').click();
   assert.equal(await page.locator('[data-home-block=form] button').count(),1);
   assert.ok((await page.locator('[data-home-block=last]').innerText()).includes(winterMatch.opponent));
   assert.equal(await page.locator('#seasonKpis .kpi').first().innerText(),'1\nМатчи');
   winterSampleCount=winterData.matches.length;
   await page.goto(host+'/?season='+winterSeason.id);
   await homeTab.getByRole('heading',{name:'Итоги сезона'}).waitFor();
   assert.equal(await homeTab.locator('#seasonKpis .kpi').first().innerText(),winterSampleCount+'\nМатчи');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await screenshot('#homeTab','Home-Winter');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: five phone/tablet widths plus desktop, enlarged font, match timeline and table, player tabs, all 11 chart points with periods, admission, analytics and preference recovery.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>server.close());
