const assert = require('node:assert/strict');
const path = require('node:path');
const { mkdir, readFile } = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const match = '00000000-0000-4000-8000-000000000001';
const goal = '00000000-0000-4000-8000-000000000002';
const chance = '00000000-0000-4000-8000-000000000003';
const id = '00000000-0000-4000-8000-000000000004';
const hidden = '00000000-0000-4000-8000-000000000005';
const chanceClip = '00000000-0000-4000-8000-000000000006';
const card = '00000000-0000-4000-8000-000000000007';
const cardClip = '00000000-0000-4000-8000-000000000008';
const clip = { id, match_id: match, goal_id: goal, kind: 'goal_noname', title: 'Гол NoName', duration_ms: 12000,
  opponent: 'Соперник', minute: 5, player_name: 'Футболист', assist_name: 'Ассистент', has_thumbnail: false };
const missed = { ...clip, id: chanceClip, goal_id: null, chance_id: chance, kind: 'missed_chance',
  title: 'Нереализованный момент', minute: 8, player_name: 'Игрок момента', assist_name: null };
const booking = { ...clip, id: cardClip, goal_id: null, card_id: card, kind: 'yellow_card',
  title: 'Жёлтая карточка', minute: 40, assist_name: null };
const materialId = '00000000-0000-4000-8000-000000000010';
const origin = 'https://noname.example.test';
const api = 'https://db.example.test';
const media = 'https://media.example.test';

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.HIGHLIGHTS_CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const sign = [];
    const html = await readFile(path.resolve(__dirname, '../index.html'), 'utf8');
    const styles = [...html.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');
    await page.route(origin + '/*', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: `
      <!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
      <body><main id="match" class="panel"><h2>События матча</h2><section class="panel" data-studio-materials hidden></section><div data-highlight-filters></div>
        <h3>Первый тайм</h3><div data-highlight-group="first">
          <div class="clean-event" data-event-kind="goal" data-event-id="${goal}" data-minute="5">
            <b>5′</b><span><strong class="home-goal">Гол · NoName</strong><small>Футболист</small><small>ГП · Ассистент</small></span><b>1:0</b>
          </div></div>
        <h3>Второй тайм</h3><div data-highlight-group="second">
          <div class="clean-event" data-event-kind="card" data-event-id="${card}" data-minute="40"><b>40′</b><span>Жёлтая карточка</span></div>
        </div></main><section id="profile" class="panel" hidden><h2>Видео футболиста</h2><div id="profile-videos"></div></section></body></html>` }));
    await page.route(api + '/**', async route => {
      const request = route.request();
      const headers = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'apikey, content-type',
        'access-control-allow-methods': 'POST, OPTIONS', 'content-type': 'application/json' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      assert.equal(request.headers().authorization, undefined);
      const data = request.postDataJSON();
      const url = new URL(request.url());
      if (url.pathname.endsWith('match_event_order')) return route.fulfill({ status:200,headers,json:{8:['00000000-0000-4000-8000-000000000009',chance]} });
      if (url.pathname.endsWith('highlights_match_chances')) return route.fulfill({ status: 200, headers, json: [
        { id: chance, match_id: match, minute: 8, player_name: 'Игрок момента' },
        { id: '00000000-0000-4000-8000-000000000009', match_id: match, minute: 8, player_name: 'Другой игрок момента' },
      ] });
      if (url.pathname.endsWith('studio_media_list')) return route.fulfill({ status: 200, headers, json: [
        { id:materialId, match_id:data.p_match ?? null, kind:data.p_match ? 'review' : 'player',
          title:data.p_match ? 'Видеообзор матча' : 'Видео футболиста', duration_ms:75000 },
      ] });
      if (url.pathname.endsWith('highlights_videos')) return route.fulfill({
        status: 200, headers, json: data.p_id === hidden ? [] : data.p_player ? [clip] : [clip, missed, booking],
      });
      sign.push([data.action,data.id]);
      return route.fulfill({ status: 200, headers, json: { url: media + '/clip.mp4?signature=temporary' } });
    });
    await page.route(media + '/**', route => route.fulfill({ status: 404, headers: { 'access-control-allow-origin': origin } }));
    await page.goto(origin + '/app');
    await page.addStyleTag({ content: styles });
    await page.addStyleTag({ path: path.resolve(__dirname, '../npr.css') });
    await page.addStyleTag({ path: path.resolve(__dirname, '../highlights.css') });
    await page.addScriptTag({ path: path.resolve(__dirname, '../premium-ui.js') });
    await page.addScriptTag({ path: path.resolve(__dirname, '../highlights-ui.js') });
    await page.evaluate(async ({ api, match }) => {
      window.hl = NoNameHighlights.connect(api, 'test-publishable', () => ({ seasons: [], matches: [], players: [] }));
      await hl.loadMatch(document.querySelector('#match'), { id: match });
    }, { api, match });
    const order = await page.locator('#match [data-event-kind]').evaluateAll(rows => rows.map(row => row.dataset.eventKind));
    assert.equal(await page.locator('#match [data-event-kind="chance"]').last().getAttribute('data-event-id'),chance);
    assert.deepEqual(order, ['goal', 'chance', 'chance', 'card']);
    assert.deepEqual(sign, [], 'video must not be signed before opening it');
    const screenshots = process.env.HIGHLIGHTS_SCREENSHOTS;
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await page.locator('#match').screenshot({ path: path.join(screenshots, 'Highlights-Mobile-Timeline.png') });
    }
    await page.getByRole('heading', { name:'Видеообзор', exact:true }).waitFor();
    await page.getByRole('button', { name:'Видеообзор матча · 01:15' }).click();
    await page.locator('dialog video[src]').waitFor();
    assert.equal(await page.locator('dialog h2').textContent(),'Видеообзор матча');
    assert.equal(await page.locator('dialog').getByRole('button',{name:'Скачать'}).count(),1);
    if (screenshots) await page.locator('dialog').screenshot({ path:path.join(screenshots,'PWA-Video-Review-Test.png') });
    await page.getByRole('button', { name:'Закрыть' }).click();
    await page.locator('dialog').waitFor({ state:'detached' });
    await page.getByLabel('События').selectOption('video');
    assert.equal(await page.locator('#match [data-event-kind]:visible').count(), 3);
    await page.locator('[data-event-kind="goal"]').getByRole('button', { name: /Смотреть видео/ }).click();
    await page.locator('dialog video[src]').waitFor();
    assert.equal(await page.locator('dialog video').evaluate(video => video.autoplay), false);
    const matchLink=new URL(await page.getByRole('link',{name:'К событиям матча'}).getAttribute('href'));
    assert.equal(matchLink.searchParams.get('match'),match);
    assert.equal(matchLink.searchParams.get('view'),'events');
    await page.goBack();
    await page.locator('dialog').waitFor({ state: 'detached' });
    assert.equal(await page.getByLabel('События').inputValue(), 'video');
    await page.locator('[data-event-kind="chance"]').getByRole('button', { name: /Смотреть видео/ }).click();
    await page.locator('dialog video[src]').waitFor();
    assert.equal(await page.locator('dialog h2').textContent(), 'Нереализованный момент');
    for (const width of [320, 355, 360, 390, 412, 430, 768, 1280]) {
      await page.setViewportSize({width, height:844});
      for (const size of [100, 150]) {
        await page.evaluate(size => { document.documentElement.style.fontSize = size+'%'; }, size);
        const close = page.getByRole('button', {name:'Закрыть', exact:true});
        const bounds = await close.boundingBox();
        const title = await page.locator('dialog h2').boundingBox();
        assert.equal(bounds.width,44);
        assert.equal(bounds.height,44);
        assert.ok(title.x+title.width<=bounds.x && bounds.x+44<=width);
        assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
        if (width===355 && size===100 && screenshots)
          await page.locator('dialog .hl-heading').screenshot({path:path.join(screenshots,'Close-355.png')});
      }
    }
    await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button', { name: 'Закрыть' }).click();
    await page.locator('dialog').waitFor({ state: 'detached' });
    await page.locator('[data-event-kind="card"]').getByRole('button', { name: /Смотреть видео/ }).click();
    await page.locator('dialog video[src]').waitFor();
    assert.equal(await page.locator('dialog h2').textContent(), 'Жёлтая карточка');
    await page.getByRole('button', { name: 'Закрыть' }).click();
    await page.locator('dialog').waitFor({ state: 'detached' });
    await page.evaluate(() => {
      document.querySelector('#match').hidden = true;
      document.querySelector('#profile').hidden = false;
      document.dispatchEvent(new CustomEvent('noname-player-videos',
        { detail: { root: document.querySelector('#profile-videos'), player: 'fixture-player' } }));
    });
    await page.locator('#profile .hl-card:has(.hl-thumb[aria-label^="Смотреть"])').waitFor();
    await page.getByRole('heading',{name:'Персональные подборки'}).waitFor();
    assert.match(await page.locator('#profile .hl-card:has(.hl-thumb[aria-label^="Смотреть"])').textContent(), /Ассистент/);
    if (screenshots) await page.locator('#profile').screenshot({ path: path.join(screenshots, 'Highlights-Mobile-Player.png') });
    await page.evaluate(id => hl.openById(id), hidden);
    assert.equal(await page.locator('dialog[open] h2').textContent(), 'Видео недоступно');
    assert.deepEqual(sign, [['studio_material_play',materialId],['play',id],['play',chanceClip],['play',cardClip]], 'hidden public link must not request a signed URL');
    console.log('PASS Web Highlights: timeline, filters, on-demand player, profile and hidden share links');
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
