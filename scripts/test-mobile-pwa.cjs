const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.NONAME_PLAYWRIGHT || 'playwright');

const root = path.resolve(process.env.NONAME_CAPTURE_ROOT || path.join(__dirname, '..'));
const screenshots = path.resolve(process.env.NONAME_MOBILE_SCREENS || 'test-screens/mobile');
const baseline = Boolean(process.env.NONAME_CAPTURE_ROOT);
const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const season = data.matches[0].match.season_id;
const photoSource = process.env.NONAME_VISUAL_PORTRAITS ? JSON.parse(fs.readFileSync(process.env.NONAME_VISUAL_PORTRAITS,'utf8')).matches : [];
const assetMap = process.env.NONAME_VISUAL_ASSETS ? JSON.parse(fs.readFileSync(process.env.NONAME_VISUAL_ASSETS,'utf8')) : {};
// The checks below target the original 13:7 pair. Full-season network
// tests use every published match, including later additions.
const rows = data.matches.filter(({match})=>match.is_published && match.status==='completed' &&
  ['Пантеон','Атланты Северной Пальмиры'].includes(match.opponent));
assert.equal(rows.length,2,'Expected both historical Winter Cup fixtures');
const contentTypes = {html:'text/html',js:'application/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'};
const server = http.createServer((request, response) => {
  const name = new URL(request.url, 'http://localhost').pathname.replace(/^\/$/, '/index.html');
  try {
    const bytes = fs.readFileSync(path.resolve(root, '.' + name));
    response.writeHead(200, {'Content-Type':contentTypes[name.split('.').at(-1)] ?? 'application/octet-stream'});
    response.end(bytes);
  } catch { response.writeHead(404).end(); }
});

async function run() {
  await new Promise(resolve => server.listen(0, 'localhost', resolve));
  const host = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch(process.env.NONAME_CHROMIUM ? {executablePath:process.env.NONAME_CHROMIUM,args:['--no-sandbox']} : {});
  try {
    const ctx = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    let revision = 0;
    await ctx.route('https://**.supabase.co/**', route => {
      const request = new URL(route.request().url());
      const table = request.pathname.split('/').at(-1);
      const tables = {
        seasons:[{id:season,title:'Зимний кубок 2026',is_published:true,sort_order:0}],
        matches:(request.searchParams.get('select')?.replace(/\s/g,'')==='id,source_payload'?[...rows,...photoSource]:rows).map(row=>row.match), players:data.players,
        match_players:rows.flatMap(row=>row.lineup), player_match_stats:rows.flatMap(row=>row.stats),
        match_team_stats:rows.flatMap(row=>row.teamStats?[row.teamStats]:[]),
        match_goals:revision===0?rows.flatMap(row=>row.goals):revision===1?rows.flatMap(row=>row.goals).slice(1):[],
        match_cards:rows.flatMap(row=>row.cards), match_fives:rows.flatMap(row=>row.fives),
      };
      return route.fulfill({json:tables[table]??[]});
    });
    await ctx.route('https://**.bizmrg.com/**',route=>{
      const file=assetMap[route.request().url()];
      return file?route.fulfill({path:file}):process.env.NONAME_VISUAL_ASSETS?route.abort():route.fulfill({path:path.join(root,'icons/noname-mark.png')});
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(host+'/?season='+season);
    await page.locator('#seasonKpis .kpi').first().waitFor();
    fs.mkdirSync(screenshots,{recursive:true});
    const readyImages = async () => {
      if(!process.env.NONAME_VISUAL_ASSETS)return;
      await page.evaluate(async () => Promise.all([...document.images].filter(img=>img.getBoundingClientRect().height>0)
        .map(img=>{img.loading='eager';return img.decode().catch(()=>{});})));
    };
    const capture = async name => {
      await page.evaluate(()=>scrollTo(0,0));
      await readyImages();
      await page.screenshot({path:path.join(screenshots,name+'.png'),animations:'disabled'});
    };
    const tab = key => page.locator('.club-main-nav [data-tab='+key+']');
    const selectAnalysis = key => page.locator('#analysisSection').selectOption(key);
    const assertScoreboardAlignment = async () => {
      const positions = await page.locator('.home-score-grid').evaluate(grid => {
        const [home, score, away] = grid.children;
        const center = node => {
          const {x,y,width,height} = node.getBoundingClientRect();
          return {x:x+width/2,y:y+height/2};
        };
        return {
          home: center(home.querySelector('.home-crest')), score: center(score), away: center(away.querySelector('.home-crest')),
          grid: center(grid), names: [home.lastElementChild.offsetTop, away.lastElementChild.offsetTop],
        };
      });
      assert.ok(Math.abs(positions.home.y-positions.away.y) <= 1, 'Home crests share a row');
      assert.ok(Math.abs(positions.score.y-positions.grid.y) <= 1, 'Score is vertically centered within the scoreboard panel');
      assert.ok(Math.abs(positions.score.x-positions.grid.x) <= 1, 'Score is horizontally centered');
      assert.equal(positions.names[0],positions.names[1],'Team names begin at the same height');
    };
    if (!baseline) await assertScoreboardAlignment();
    if(!baseline)assert.equal(await page.locator('.home-streak').textContent(),'2 победы подряд');
    await capture('01-home');
    await tab('matches').click();
    await capture('02-matches');
    if(!baseline)assert.equal(await page.locator('#matchDetails').isVisible(),false);
    await page.locator('#matchList .match').first().click();
    await page.locator('nav[aria-label="Разделы матча"]').waitFor();
    await readyImages();
    await page.screenshot({path:path.join(screenshots,'03-match.png'),animations:'disabled'});
    if(!baseline){
      const section=key=>page.locator('.match-tabs [data-match-section='+key+']');
      const roster=page.locator('[data-roster-id]');
      const checkWidth=async label=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0,label);
      const shot=async name=>{await readyImages();await page.screenshot({path:path.join(screenshots,name+'.png'),animations:'disabled'});};
      const initial=rows.reduce((latest,row)=>row.match.match_date>latest.match.match_date?row:latest);
      assert.equal(new URL(page.url()).searchParams.get('match'),initial.match.id,'Newest first sorts dated cup matches');
      assert.equal(await page.locator('#matchList').isVisible(),false);
      assert.equal(await tab('matches').getAttribute('aria-current'),'page');
      await section('players').click();
      assert.equal(await roster.count(),initial.lineup.length);
      assert.equal(await page.locator('[data-roster-id][open]').count(),0);
      await shot('09-roster-collapsed');
      await page.locator('#matchRosterFilter').selectOption('gk');
      assert.equal(await roster.filter({visible:true}).count(),initial.lineup.filter(item=>item.position==='gk').length);
      await page.locator('#matchRosterFilter').selectOption('field');
      assert.equal(await page.locator('[data-roster-id][data-roster-position=gk]:visible').count(),0);
      await page.locator('#matchRosterFilter').selectOption('all');
      await roster.nth(1).locator('summary').first().click();
      await roster.nth(2).locator('summary').first().click();
      const expanded=page.locator('[data-roster-id][open]');
      assert.equal(await expanded.count(),1);
      assert.ok(await expanded.getByRole('heading',{name:'Дриблинг',exact:true}).isVisible());
      await expanded.locator('.roster-breakdown summary').first().click();
      assert.ok(await expanded.getByText('Как рассчитана оценка',{exact:true}).isVisible());
      await expanded.locator('summary').first().scrollIntoViewIfNeeded();
      await shot('10-roster-expanded');
      await expanded.getByRole('button',{name:'Открыть профиль игрока'}).click();
      assert.equal(await tab('players').getAttribute('aria-current'),'page');
      await page.goBack();
      assert.equal(await section('players').getAttribute('aria-pressed'),'true');
      assert.equal(await expanded.count(),1);
      await page.locator('[data-stats-view=table]').click();
      assert.ok(await page.locator('.stats-table-wrap').evaluate(node=>node.scrollWidth>node.clientWidth));
      await checkWidth('Full match table stays within the page');
      await page.evaluate(()=>scrollTo(0,650));
      const sticky=await page.locator('.match-tabs').boundingBox();
      assert.ok(sticky.y>=-1&&sticky.y<10,'Match tabs stay at the top after scrolling');
      await section('events').click();
      assert.ok(await page.getByText('Перерыв',{exact:true}).isVisible());
      await shot('11-timeline');
      if(process.env.NONAME_VISUAL_ASSETS){
        await page.locator('.match-timeline').screenshot({path:path.join(screenshots,'15-timeline-full.png'),animations:'disabled'});
      }
      await page.getByRole('button',{name:'К матчам'}).click();
      await page.locator('#matchList').waitFor();
      assert.equal(await page.locator('#matchDetails').isVisible(),false);
      await page.locator('#matchResultFilter').selectOption('Победа');
      await page.locator('#matchSort').selectOption('old');
      await page.locator('#matchList .match').first().click();
      await page.goBack();
      assert.equal(await page.locator('#matchResultFilter').inputValue(),'Победа');
      assert.equal(await page.locator('#matchSort').inputValue(),'old');
      await page.goto(host+'/?match='+initial.match.id+'&view=stats#matchDetails');
      await section('stats').waitFor();
      assert.equal(await section('stats').getAttribute('aria-pressed'),'true');
      for(const [width,height] of [[320,740],[360,800],[375,800],[390,844],[412,860],[430,900],[768,980],[844,390],[1024,768],[1280,800],[1920,1080]]){
        await page.setViewportSize({width,height});
        for(const key of ['overview','players','stats','events']){
          await section(key).click();
          await checkWidth('Match '+key+' at '+width);
        }
        if(width>=1024)assert.ok(await page.locator('#matchList').isVisible(),'Desktop has both match panels');
      }
      await page.setViewportSize({width:1280,height:950});
      await section('overview').click();
      await capture('14-desktop');
      await page.setViewportSize({width:390,height:844});
    }
    await tab('players').click();
    await capture('04-players');
    const details = page.locator('#playersTab details').filter({has:page.getByText('Статистика игроков за сезон',{exact:true})});
    const totals = page.locator('#playerTotals');
    const summary = details.locator('summary').first();
    await summary.click();
    await summary.scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(screenshots,'05-player-table.png'),animations:'disabled'});
    await tab('team').click();
    await selectAnalysis('team');
    await capture('06-team');
    await selectAnalysis('timing');
    await capture('07-timing');
    if(!baseline && process.env.NONAME_VISUAL_ASSETS){
      await page.locator('.timing-comparison').screenshot({path:path.join(screenshots,'16-halves.png')});
    }
    if (!baseline) {
      assert.deepEqual(await page.locator('.timing-peak > span').allTextContents(),['21–30','31–40']);
      assert.equal(await page.locator('.goal-coverage,.timing-warning').count(),0);
      assert.deepEqual(await page.locator('.timing-kpi b').allTextContents(),['13','7','+6']);
      assert.deepEqual(await page.locator('.timing-intervals li b').allTextContents(),['2','2','0','1','4','3','4','1','3','0']);
      for(const [name,values] of [['Первый тайм',['3','5','−2']],['Второй тайм',['10','2','+8']]]){
        const actual=await page.locator('.timing-half').filter({has:page.getByRole('heading',{name,exact:true})}).locator('dd').allTextContents();
        assert.deepEqual(actual,values.map(v=>v.replace('−','-')));
      }
    }
    await selectAnalysis('awards');
    await capture('08-awards');
    if(!baseline){
      await selectAnalysis('lines');
      assert.deepEqual(await page.locator('.line-meter b').allTextContents(),['76,19%','85,71%','78,68%','50%','51,85%','61,9%']);
      await capture('12-lines');
      await selectAnalysis('scenarios');
      assert.deepEqual(await page.locator('.scenario-kpis .kpi b').allTextContents(),['2','0','0','100%']);
      const appearance=await page.locator('.scenario-kpis .kpi').evaluateAll(cards=>cards.map(card=>{
        const icon=card.querySelector('.premium-icon');
        return [getComputedStyle(icon).color,icon.getBoundingClientRect().width,icon.getAttribute('stroke-width'),getComputedStyle(card.querySelector('b')).color];
      }));
      assert.deepEqual(appearance,['rgb(89, 217, 155)','rgb(255, 133, 141)','rgb(114, 175, 255)','rgb(230, 189, 113)']
        .map(color=>[color,24,'1.7','rgb(255, 255, 255)']));
      assert.equal(await page.locator('.scenario-ring').evaluate(node=>node.style.getPropertyValue('--home-share')),'50%');
      assert.deepEqual(await page.locator('.first-goal-row span').allTextContents(),['Матчей · 1','Побед · 1','Матчей · 1','Побед · 1']);
      await capture('13-scenarios');
    }
    if (baseline) return;

    for(const [width,height] of [[320,740],[360,800],[390,844],[412,860],[430,900],[768,980],[844,390],[1024,768],[1280,800]]){
      await page.setViewportSize({width,height});
      await tab('home').click();
      await assertScoreboardAlignment();
      await tab('players').click();
      if(await details.getAttribute('open')!==null)await summary.click();
      const measure = () => page.evaluate(()=>({
        viewport:document.documentElement.clientWidth, document:document.documentElement.scrollWidth,
        body:document.body.scrollWidth, scale:window.visualViewport?.scale,
      }));
      const closed = await measure();
      await summary.click();
      const opened = await measure();
      assert.deepEqual(opened,closed,'Expandable table must not alter viewport at '+width);
      assert.equal(opened.document,opened.viewport,'Global overflow at '+width);
      assert.equal(opened.body,opened.viewport,'Body overflow at '+width);
      const geometry=await totals.evaluate(node=>{
        const first=node.querySelector('thead th');
        const left=first.getBoundingClientRect().left;
        node.scrollLeft=node.scrollWidth;
        const bounds=node.getBoundingClientRect();
        const last=node.querySelector('thead th:last-child').getBoundingClientRect();
        return {overflow:node.scrollWidth>node.clientWidth,left,sticky:first.getBoundingClientRect().left,
          lastVisible:last.right<=bounds.right+1&&last.left>=bounds.left-1};
      });
      if(width<=768)assert.ok(geometry.overflow,'Table has a local scroll at '+width);
      if(geometry.overflow)assert.ok(geometry.lastVisible&&Math.abs(geometry.left-geometry.sticky)<=1,'Sticky names and last column at '+width);
      for(const field of await page.locator('.npr-rank-filters select').all()){
        const bounds=await field.boundingBox();
        assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=width,'Visible ranking filter at '+width);
      }
      const nav=page.locator('.club-main-nav');
      assert.equal(await tab('players').getAttribute('aria-current'),'page');
      if(width<1000){
        assert.equal(await nav.evaluate(node=>getComputedStyle(node).position),'fixed');
        await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));
        const bottom=await totals.boundingBox(), bar=await nav.boundingBox();
        assert.ok(bottom && bar && bottom.y+bottom.height<=bar.y+1,'Scroll reveals content above nav at '+width);
      }
    }
    await page.setViewportSize({width:390,height:844});
    await page.reload();
    await tab('players').waitFor();
    assert.equal(await tab('players').getAttribute('aria-current'),'page');
    await page.getByRole('button',{name:'Профиль',exact:true}).click();
    const email=page.getByLabel('E-mail',{exact:true});
    await email.focus();
    assert.equal(await page.locator('.club-main-nav').isVisible(),false);
    await page.getByRole('button',{name:'Закрыть',exact:true}).click();
    assert.ok(await page.locator('.club-main-nav').isVisible());
    revision++;
    await page.goto(host+'/?season='+season+'&tab=team');
    await page.locator('#seasonStatus[data-state=ready]').waitFor();
    await selectAnalysis('timing');
    await page.getByText('Аналитика построена на неполных данных',{exact:true}).waitFor();
    assert.match(await page.locator('.timing-source').innerText(),/по счетам матчей/);
    assert.equal(await page.locator('.goal-coverage').count(),0);
    await page.locator('#timingMode').selectOption('balance');
    assert.deepEqual(await page.locator('.timing-intervals b').allTextContents(),Array(5).fill('—'));
    revision++;
    await page.reload();
    await page.locator('#seasonStatus[data-state=ready]').waitFor();
    await selectAnalysis('timing');
    await page.getByText('Аналитика по минутам пока недоступна',{exact:true}).waitFor();
    assert.equal(await page.locator('.timing-kpi,.timing-lane').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS mobile PWA: 11 viewports, separate match views, sticky tabs and tables, roster/profile Back, select filters, scenarios, goal minutes, screenshots.');
  } finally { await browser.close(); }
}

run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());
