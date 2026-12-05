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
const rows = data.matches.filter(row => row.match.is_published && row.match.status === 'completed');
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
      const table = new URL(route.request().url()).pathname.split('/').at(-1);
      const tables = {
        seasons:[{id:season,title:'Зимний кубок 2026',is_published:true,sort_order:0}],
        matches:rows.map(row=>row.match), players:data.players,
        match_players:rows.flatMap(row=>row.lineup), player_match_stats:rows.flatMap(row=>row.stats),
        match_team_stats:rows.flatMap(row=>row.teamStats?[row.teamStats]:[]),
        match_goals:revision===0?rows.flatMap(row=>row.goals):revision===1?rows.flatMap(row=>row.goals).slice(1):[],
        match_cards:rows.flatMap(row=>row.cards), match_fives:rows.flatMap(row=>row.fives),
      };
      return route.fulfill({json:tables[table]??[]});
    });
    await ctx.route('https://**.bizmrg.com/**',route=>route.fulfill({path:path.join(root,'icons/noname-mark.png'),contentType:'image/png'}));
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(host+'/?season='+season);
    await page.locator('#seasonKpis .kpi').first().waitFor();
    fs.mkdirSync(screenshots,{recursive:true});
    const capture = async name => {
      await page.evaluate(()=>scrollTo(0,0));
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
    await capture('01-home');
    await tab('matches').click();
    await capture('02-matches');
    await page.locator('#matchList .match').first().click();
    await page.locator('nav[aria-label="Разделы матча"]').waitFor();
    await page.screenshot({path:path.join(screenshots,'03-match.png'),animations:'disabled'});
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
    if (!baseline) {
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
    console.log('PASS mobile PWA: 8 viewports, local and sticky season table, saved tab, keyboard, full and missing journals, screenshots.');
  } finally { await browser.close(); }
}

run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());
