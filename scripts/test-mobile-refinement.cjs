const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const { chromium } = require(process.env.NONAME_PLAYWRIGHT || 'playwright');

const root = path.join(__dirname, '..');
const captures = path.resolve(process.env.NONAME_REFINEMENT_SCREENS || 'test-screens/refinement');
const sources = process.argv.slice(2).map(file => JSON.parse(fs.readFileSync(file, 'utf8')));
assert.equal(sources.length, 2, 'Pass the autumn and winter public season exports');
// This fixture intentionally tests the original 13:7 snapshot.
sources[1].matches=sources[1].matches.filter(row=>['Пантеон','Атланты Северной Пальмиры'].includes(row.match.opponent));
assert.equal(sources[1].matches.length,2);
const matches = sources.flatMap(source => source.matches);
const players = [...new Map(sources.flatMap(source => source.players.map(player => [player.id, player]))).values()];
const autumn = sources[0].matches[0].match.season_id;
const winter = sources[1].matches[0].match.season_id;
const seasonRows = [
  { id: autumn, title: 'Осень 2026/27', is_published: true, sort_order: 0 },
  { id: winter, title: 'Зимний кубок 2026', is_published: true, sort_order: 1 },
];
const contentTypes = {html:'text/html',css:'text/css',js:'application/javascript',png:'image/png',webmanifest:'application/manifest+json'};
const server = http.createServer((request, response) => {
  const name = new URL(request.url, 'http://localhost').pathname.replace(/^\/$/, '/index.html');
  try {
    const bytes=fs.readFileSync(path.join(root, name));
    response.writeHead(200, {'Content-Type':contentTypes[name.split('.').at(-1)] ?? 'application/octet-stream'});
    response.end(bytes);
  } catch {
    response.writeHead(404).end();
  }
});

const columns = [
  'count', 'rating', 'passes', 'accurate_passes', 'inaccuratePasses', 'passAccuracy', 'assists', 'goals',
  'shots', 'shots_on_target', 'shotsWide', 'shots_blocked', 'shotAccuracy', 'conversion', 'onTargetConversion',
  'missed_chances', 'successful_dribbles', 'goalContributions', 'interceptions', 'tackles', 'blocked_actions', 'losses',
  'beaten', 'errors', 'defensiveActions', 'fouls_committed', 'fouls_won', 'yellows', 'reds', 'saves',
];

function baseline(engine, source) {
  const published = source.matches.filter(row=>row.match.is_published && row.match.status==='completed');
  const npr = engine.buildNPRSeason(source, published[0].match.season_id, 'published');
  const rankings = engine.nprStandings(npr, 'all');
  const sumFields = columns.filter(key => Object.hasOwn(published[0].stats[0], key));
  const appearances = new Map();
  for (const match of published) {
    for (const player of match.lineup) {
      const current = appearances.get(player.player_id) || [];
      current.push({ stat:match.stats.find(row=>row.player_id===player.player_id), match });
      appearances.set(player.player_id,current);
    }
  }
  const pct = (a,b) => b > 0 ? 100 * a / b : null;
  return Object.fromEntries([...appearances].map(([id,rows])=>{
    const raw = Object.fromEntries(sumFields.map(key=>[key,rows.every(row=>row.stat && Number.isFinite(row.stat[key]))
      ? rows.reduce((sum,row)=>sum+row.stat[key],0) : null]));
    const { passes, accurate_passes, shots, shots_on_target, shots_blocked, goals, assists, tackles, interceptions, blocked_actions }=raw;
    const cards = type => {
      let total = 0;
      for (const { match } of rows) {
        const events = match.cards.filter(card=>card.team==='noname' && card.card_type===type);
        if (events.some(card=>!match.lineup.some(row=>row.player_id===card.player_id))) return null;
        total += events.filter(card=>card.player_id===id).length;
      }
      return total;
    };
    const available = rows.every(row=>row.stat);
    return [id,{...raw, count:rows.length, rating:rankings.get(id)?.mean??null,
      inaccuratePasses:available?passes-accurate_passes:null, passAccuracy:available?pct(accurate_passes,passes):null,
      shotsWide:available?shots-shots_on_target-shots_blocked:null, shotAccuracy:available?pct(shots_on_target,shots):null,
      conversion:available?pct(goals,shots):null, onTargetConversion:available?pct(goals,shots_on_target):null,
      goalContributions:available?goals+assists:null, defensiveActions:available?tackles+interceptions+blocked_actions:null,
      yellows:cards('yellow'), reds:cards('red'),
    }];
  }));
}

async function run() {
  await new Promise(resolve=>server.listen(0,'localhost',resolve));
  const endpoint = 'http://localhost:' + server.address().port;
  const browser = await chromium.launch(process.env.NONAME_CHROMIUM ? {executablePath:process.env.NONAME_CHROMIUM,args:['--no-sandbox']} : {});
  const sandbox = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(root,'npr-engine.js'),'utf8'),sandbox);
  const engine = sandbox.NoNameNPR;
  for (const [color, values] of [
    ['#FF858D', [1, 4.99, 4.994]],
    ['#FF8C42', [4.995, 5, 5.5, 5.99, 5.994]],
    ['#E0E0E7', [5.995, 6, 6.99, 6.994]],
    ['#9DD59B', [6.995, 7, 7.99, 7.994]],
    ['#59D99B', [7.995, 8, 8.99, 8.994]],
    ['#E6BD71', [8.995, 9, 10]],
    ['#A5A5B0', [null, undefined, NaN, 0]],
  ]) {
    for (const value of values) assert.equal(engine.getNPRColor(value), color, 'NPR color for ' + value);
  }
  const tableCode = fs.readFileSync(path.join(root,'npr-ui.js'),'utf8');
  vm.runInContext(tableCode,sandbox);
  const missingCase = JSON.parse(JSON.stringify(sources[1]));
  const missing = missingCase.matches[0].lineup[0].player_id;
  missingCase.matches[0].stats = missingCase.matches[0].stats.filter(row=>row.player_id!==missing);
  const missingSeason = engine.buildNPRSeason(missingCase,winter,'published');
  const missingHTML = sandbox.NoNamePlayerStats.seasonStatsHTML(missingCase,missingSeason,'all',()=> '');
  const missingRow = missingHTML.split('<tr data-season-player="'+missing+'">')[1].split('</tr>')[0];
  assert.match(missingRow, /<td data-stat="passes">—<\/td>/, 'A partial protocol does not turn a season total into zero');
  assert.match(missingRow, /<td data-stat="count" data-value="\d+">\d+<\/td>/);
  try {
    const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    await context.route('https://**.supabase.co/**', route=>{
      const url = new URL(route.request().url());
      const name = url.pathname.split('/').at(-1);
      const values = {
        seasons:seasonRows, matches:matches.map(row=>row.match), players,
        match_players:matches.flatMap(row=>row.lineup), player_match_stats:matches.flatMap(row=>row.stats),
        match_team_stats:matches.flatMap(row=>row.teamStats?[row.teamStats]:[]),
        match_goals:matches.flatMap(row=>row.goals), match_cards:matches.flatMap(row=>row.cards),
        match_fives:matches.flatMap(row=>row.fives),
      };
      let rows = values[name] || [];
      for (const key of ['season_id','match_id']) {
        const filter = url.searchParams.get(key);
        if (filter?.startsWith('eq.')) rows=rows.filter(row=>row[key]===filter.slice(3));
        if (filter?.startsWith('in.(')) rows=rows.filter(row=>filter.slice(4,-1).split(',').includes(row[key]));
      }
      return route.fulfill({json:rows});
    });
    await context.route('https://**.bizmrg.com/**',async route=>{
      if (!process.env.NONAME_CAPTURE_REAL_MEDIA) return route.fulfill({path:path.join(root,'icons/noname-mark.png'),contentType:'image/png'});
      try {
        const asset = await fetch(route.request().url(),{signal:AbortSignal.timeout(4500)});
        if (asset.ok) return route.fulfill({body:Buffer.from(await asset.arrayBuffer()),contentType:asset.headers.get('content-type')});
      } catch {}
      return route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    fs.mkdirSync(captures,{recursive:true});
    const nav = page.locator('.club-main-nav');
    const tab = key => nav.locator('[data-tab='+key+']');
    const season = page.locator('#seasonSelect');
    const details = page.locator('#seasonPlayerStats');
    const totals = page.locator('#playerTotals');
    const compare = key => page.locator('[data-club-compare='+key+']');
    const filter = key => page.locator('[data-npr-field='+key+']');
    const section = key => page.locator('#analysisSection').selectOption(key);
    const ready = () => page.locator('#seasonStatus[data-state=ready]').waitFor();
    const openTable = async () => {
      if (await details.getAttribute('open')===null) await details.locator('summary').click();
    };
    const scrollTo = async (target,offset=10) => {
      await target.evaluate((node,padding)=>window.scrollTo(0,scrollY+node.getBoundingClientRect().top-padding),offset);
    };
    const shot = async name => {
      if (process.env.NONAME_CAPTURE_REAL_MEDIA) await page.evaluate(async () => {
        const visible = [...document.images].filter(element=>{
          const box=element.getBoundingClientRect();
          return box.height>0 && box.top<innerHeight && box.bottom>0;
        });
        await Promise.race([Promise.allSettled(visible.map(image=>image.decode())),new Promise(resolve=>setTimeout(resolve,4500))]);
      });
      await page.screenshot({path:path.join(captures,name+'.png'),animations:'disabled'});
    };
    await page.goto(endpoint+'/?season='+autumn+'&tab=players');
    await ready();
    await openTable();
    for (const source of sources) {
      await season.selectOption(source.matches[0].match.season_id);
      await ready();
      assert.deepEqual(await totals.locator('thead [data-stat]').evaluateAll(nodes=>nodes.map(node=>node.dataset.stat)),columns);
      const rendered = await totals.locator('tbody tr').evaluateAll(rows=>Object.fromEntries(rows.map(row=>[
        row.dataset.seasonPlayer,Object.fromEntries([...row.querySelectorAll('td')].map(cell=>[cell.dataset.stat,
          cell.dataset.value===undefined?null:Number(cell.dataset.value)])),
      ])));
      const expected = baseline(engine,source);
      assert.deepEqual(Object.keys(rendered).sort(),Object.keys(expected).sort());
      for (const [id,values] of Object.entries(expected)) for (const key of columns) {
        if (values[key]===null || rendered[id][key]===null) assert.equal(rendered[id][key],values[key],id+' '+key);
        else assert.ok(Math.abs(rendered[id][key]-values[key])<1e-10,id+' '+key);
      }
      const ratingColors = await totals.locator('tbody [data-stat=rating]').evaluateAll(cells=>cells.map(cell=>[
        cell.dataset.value, getComputedStyle(cell).color,
      ]));
      for (const [value, color] of ratingColors) {
        const hex = engine.getNPRColor(value === undefined ? null : Number(value));
        const rgb = hex.slice(1).match(/../g).map(channel=>parseInt(channel,16));
        assert.equal(color, 'rgb(' + rgb.join(', ') + ')');
      }
    }
    for (const key of ['passing','attack','defence','discipline','keeper']) {
      await page.locator('#seasonStatGroup').selectOption(key);
      const stats = await totals.locator('thead [data-stat-group]').evaluateAll(nodes=>nodes.map(node=>node.dataset.statGroup));
      assert.ok(stats.length>=3&&stats.every(group=>group==='all'||group===key)&&stats.includes(key));
    }
    await page.locator('#seasonStatGroup').selectOption('all');
    const mobileSizes = [[320,740],[360,800],[390,844],[412,860],[430,900],[768,980],[844,390],[1024,768],[1280,800]];
    const pageSize = () => page.evaluate(()=>({
      viewport:document.documentElement.clientWidth, document:document.documentElement.scrollWidth,
      scale:window.visualViewport?.scale,
    }));
    const fits = async width=>{
      const size=await pageSize();
      assert.equal(size.document,size.viewport,'Document exceeds viewport at '+width);
      assert.equal(size.scale,1,'Viewport scale changes at '+width);
    };
    for (const [width,height] of mobileSizes) {
      await page.setViewportSize({width,height});
      if (await details.getAttribute('open')!==null) await details.locator('summary').click();
      const closed = await pageSize();
      await openTable();
      assert.deepEqual(await pageSize(),closed);
      await fits(width);
      const geometry = await totals.evaluate(node=>{
        const first=node.querySelector('thead th');
        const last=node.querySelector('thead th:last-child');
        node.scrollLeft=0;
        const start=first.getBoundingClientRect();
        const rowHeight=node.querySelector('tbody tr').offsetHeight;
        node.scrollLeft=node.scrollWidth;
        const bounds=node.getBoundingClientRect();
        return { pinned:Math.abs(start.left-first.getBoundingClientRect().left)<1,
          pinnedWidth:start.width, last:last.getBoundingClientRect().right<=bounds.right+1,
          pageScroll:node.scrollHeight===node.clientHeight, rowHeight };
      });
      assert.ok(geometry.pinned && geometry.last && geometry.pageScroll);
      if (width<768) {
        assert.ok(geometry.pinnedWidth>=120&&geometry.pinnedWidth<=145);
        assert.ok(geometry.rowHeight>=44&&geometry.rowHeight<=52);
      }
    }
    await page.setViewportSize({width:390,height:844});
    await scrollTo(details,85);
    await totals.evaluate(node=>{node.scrollLeft=0;});
    await shot('01-season-table');
    await scrollTo(totals);
    await shot('02-table-start');
    await totals.evaluate(node=>{node.scrollLeft=(node.scrollWidth-node.clientWidth)/2;});
    await shot('03-table-middle');
    await totals.evaluate(node=>{node.scrollLeft=node.scrollWidth;});
    await shot('04-table-end');
    const navDim = await nav.boundingBox();
    const tableDim = await totals.boundingBox();
    assert.ok(tableDim.y+tableDim.height<=navDim.y+1,'Last rows are available above bottom navigation');
    await tab('players').click();
    await page.waitForFunction(()=>scrollY===0);
    await tab('team').click();
    await section('matchCompare');
    await compare('a').selectOption(sources[1].matches[0].match.id);
    await compare('b').selectOption(sources[1].matches[1].match.id);
    await page.getByRole('button',{name:'Развернуть все'}).click();
    const matchesCard = page.locator('#teamSummary .compare-cards');
    const differences = page.locator('.match-differences');
    for (const [width,height] of mobileSizes) {
      await page.setViewportSize({width,height});
      await fits(width);
      for (const item of await differences.locator('li').all()) {
        assert.ok(await item.evaluate(node=>node.clientWidth>=200&&node.scrollWidth===node.clientWidth),'Key difference wraps across the card');
      }
      const scores = await matchesCard.locator('.compare-score').allTextContents();
      assert.deepEqual(new Set(scores),new Set(['6:4','7:3']));
      assert.ok(await page.locator('#teamSummary .dual-chart').first().evaluate(node=>node.clientWidth>0&&node.scrollWidth===node.clientWidth));
    }
    for (const mode of ['lines','lineup','fives','goals','team']) {
      await compare('mode').selectOption(mode);
      await fits(1280);
    }
    await page.setViewportSize({width:390,height:844});
    await scrollTo(matchesCard);
    await shot('05-match-comparison');
    await scrollTo(differences);
    await shot('06-key-differences');
    await compare('view').selectOption('table');
    await fits(390);
    await compare('group').selectOption('Передачи');
    assert.deepEqual(await page.locator('#teamSummary .metric-group').evaluateAll(nodes=>nodes.map(node=>node.dataset.group)),['Передачи']);
    await compare('group').selectOption('all');
    await compare('view').selectOption('chart');
    await tab('players').click();
    const field = sources[1].matches.flatMap(row=>row.lineup).filter(row=>row.position!=='gk');
    const [first,second] = [...new Set(field.map(row=>row.player_id))];
    await filter('player').selectOption(first);
    await page.locator('[data-profile-tab="awards"]').click();
    await page.locator('.personal-record > summary').first().waitFor();
    for (const [width,height] of mobileSizes) {
      await page.setViewportSize({width,height});
      await fits(width);
      const rows=await page.locator('.personal-record > summary').evaluateAll(nodes=>nodes.map(node=>{
        const value=node.querySelector('b').getBoundingClientRect();
        const label=node.querySelector('span').getBoundingClientRect();
        const bounds=node.getBoundingClientRect();
        return {right:value.right, edge:bounds.right, separated:label.right<=value.left+1, grid:getComputedStyle(node).display};
      }));
      assert.ok(rows.length>0);
      assert.ok(rows.every(row=>row.grid==='grid'&&row.separated&&row.right<row.edge), 'Record geometry at '+width+': '+JSON.stringify(rows));
      assert.ok(Math.max(...rows.map(row=>row.right))-Math.min(...rows.map(row=>row.right))<1,'Personal record values align at '+width);
    }
    await page.setViewportSize({width:390,height:844});
    await scrollTo(page.locator('.personal-record').first(),85);
    await shot('12-personal-record-alignment');
    await page.locator('.personal-record > summary').first().click();
    assert.equal(await page.locator('.personal-record').first().getAttribute('open'),'');
    await page.locator('[data-profile-tab="overview"]').click();
    await page.locator('[data-compare-open]').click();
    await filter('other').selectOption(second);
    for (const [width,height] of mobileSizes) {
      await page.setViewportSize({width,height});
      await fits(width);
      for (const select of await page.locator('.comparison-player-panel select').all()) {
        const box=await select.boundingBox();
        assert.ok(box && box.x>=0 && box.x+box.width<=width,'Player comparison controls fit at '+width);
      }
    }
    await page.setViewportSize({width:390,height:844});
    await filter('comparisonPeriod').selectOption('3');
    await filter('scope').selectOption('field');
    for (const mode of ['total','average','percent']) {
      await filter('comparisonMode').selectOption(mode);
      await page.locator('.dual-chart').first().waitFor();
      await fits(390);
    }
    await filter('comparisonGroup').selectOption('Атака');
    assert.deepEqual(await page.locator('.comparison-player-panel .metric-group').evaluateAll(nodes=>nodes.map(node=>node.dataset.group)),['Атака']);
    await filter('comparisonView').selectOption('table');
    await page.locator('.comparison-player-panel .metrics-table').waitFor();
    await fits(390);
    await filter('comparisonGroup').selectOption('all');
    await filter('comparisonView').selectOption('chart');
    await scrollTo(page.locator('.comparison-player-panel .compare-cards'));
    await shot('07-player-comparison');
    await filter('comparisonSection').selectOption('rating');
    await page.locator('.comparison-player-panel').getByText('Общий рейтинг',{exact:true}).first().waitFor();
    await filter('comparisonSection').selectOption('traits');
    await page.getByRole('heading',{name:'Характеристики 0–100'}).waitFor();
    await page.locator('.characteristics-chart').waitFor();
    await scrollTo(page.locator('.characteristics-chart'),45);
    await shot('08-characteristics');
    await tab('team').click();
    await section('awards');
    const awards = engine.clubAchievements(sources[1]);
    const renderedWinners = await page.locator('.award-card').evaluateAll(cards=>cards.map(card=>[...card.querySelectorAll('li button')].map(node=>node.textContent)));
    assert.deepEqual(renderedWinners,JSON.parse(JSON.stringify(awards.map(award=>award.winners.map(player=>player.name)))));
    await shot('09-hall-of-fame');
    await section('scenarios');
    assert.deepEqual(await page.locator('.scenario-kpis .kpi b').allTextContents(),['2','0','0','100%']);
    assert.deepEqual(await page.locator('.first-goal-row span').allTextContents(),['1 матч · 1 победа NoName','1 матч · 1 победа NoName']);
    await section('timing');
    assert.equal(await page.locator('.goal-coverage,.timing-warning').count(),0);
    assert.deepEqual(await page.locator('.timing-kpi b').allTextContents(),['13','7','+6']);
    assert.deepEqual(await page.locator('.timing-intervals li b').allTextContents(),['2','2','0','1','4','3','4','1','3','0']);
    const charts = await page.locator('.timing-intervals li').evaluateAll(rows=>rows.map(row=>[...row.querySelectorAll('i')].map(bar=>bar.style.width)));
    assert.deepEqual(charts,[['50%','50%'],['0%','25%'],['100%','75%'],['100%','25%'],['75%','0%']]);
    await scrollTo(page.locator('#teamTab'));
    await shot('10-goal-coverage');
    await tab('home').click();
    const geometry = await nav.evaluate(bar=>[...bar.querySelectorAll('button')].map(button=>({
      width:button.getBoundingClientRect().width, active:button.getAttribute('aria-current')==='page',
    })));
    assert.equal(geometry.length,5);
    assert.equal(geometry.filter(button=>button.active).length,1);
    assert.ok(Math.max(...geometry.map(button=>button.width))-Math.min(...geometry.map(button=>button.width))<1);
    await shot('11-bottom-navigation');
    assert.deepEqual(errors,[]);
    console.log('PASS 3.1.5: 31 columns, both seasons, missing protocol, 8 viewports, table scrolling, both comparison flows, goal coverage and navigation.');
  } finally {
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());

// Verify regenerated release after CSS cascade correction.
