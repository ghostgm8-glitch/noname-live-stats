const assert = require('node:assert/strict');
const path = require('node:path');
const { mkdir } = require('node:fs/promises');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const match = '00000000-0000-4000-8000-000000000001';
const goal = '00000000-0000-4000-8000-000000000002';
const chance = '00000000-0000-4000-8000-000000000003';
const id = '00000000-0000-4000-8000-000000000004';
const hidden = '00000000-0000-4000-8000-000000000005';
const clip = { id, match_id: match, goal_id: goal, kind: 'goal_noname', title: 'Гол NoName', duration_ms: 12000,
  opponent: 'Соперник', minute: 5, player_name: 'Футболист', assist_name: 'Ассистент', has_thumbnail: false };
const origin = 'https://noname.example.test';
const api = 'https://db.example.test';
const media = 'https://media.example.test';

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.HIGHLIGHTS_CHROMIUM });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const sign = [];
    await page.route(origin + '/*', route => route.fulfill({ contentType: 'text/html', body: `
      <main id="match"><div data-highlight-filters></div>
        <div data-highlight-group="first"><div class="clean-event" data-event-kind="goal" data-event-id="${goal}" data-minute="5"><span>Гол</span></div></div>
        <div data-highlight-group="second"><div class="clean-event" data-event-kind="card" data-minute="40"><span>Карточка</span></div></div>
      </main><section id="profile"></section>` }));
    await page.route(api + '/**', async route => {
      const request = route.request();
      const headers = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'apikey, content-type',
        'access-control-allow-methods': 'POST, OPTIONS', 'content-type': 'application/json' };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      assert.equal(request.headers().authorization, undefined);
      const data = request.postDataJSON();
      const url = new URL(request.url());
      if (url.pathname.endsWith('highlights_match_chances')) return route.fulfill({ status: 200, headers, json: [
        { id: chance, match_id: match, minute: 8, player_name: 'Игрок момента' },
      ] });
      if (url.pathname.endsWith('highlights_videos')) return route.fulfill({ status: 200, headers, json: data.p_id === hidden ? [] : [clip] });
      sign.push(data.action);
      return route.fulfill({ status: 200, headers, json: { url: media + '/clip.mp4?signature=temporary' } });
    });
    await page.route(media + '/**', route => route.fulfill({ status: 404, headers: { 'access-control-allow-origin': origin } }));
    await page.goto(origin + '/app');
    await page.addStyleTag({ path: path.resolve(__dirname, '../npr.css') });
    await page.addStyleTag({ path: path.resolve(__dirname, '../highlights.css') });
    await page.addScriptTag({ path: path.resolve(__dirname, '../highlights-ui.js') });
    await page.evaluate(async ({ api, match }) => {
      window.hl = NoNameHighlights.connect(api, 'test-publishable', () => ({ seasons: [], matches: [], players: [] }));
      await hl.loadMatch(document.querySelector('#match'), { id: match });
    }, { api, match });
    const order = await page.locator('#match [data-event-kind]').evaluateAll(rows => rows.map(row => row.dataset.eventKind));
    assert.deepEqual(order, ['goal', 'chance', 'card']);
    assert.deepEqual(sign, [], 'video must not be signed before opening it');
    const screenshots = process.env.HIGHLIGHTS_SCREENSHOTS;
    if (screenshots) {
      await mkdir(screenshots, { recursive: true });
      await page.screenshot({ path: path.join(screenshots, 'Highlights-Mobile-Timeline.png') });
    }
    await page.getByLabel('События').selectOption('video');
    assert.equal(await page.locator('#match [data-event-kind]:visible').count(), 1);
    await page.getByRole('button', { name: /Смотреть видео/ }).click();
    await page.locator('dialog video[src]').waitFor();
    assert.equal(await page.locator('dialog video').evaluate(video => video.autoplay), false);
    await page.getByRole('button', { name: 'Закрыть' }).click();
    await page.locator('dialog').waitFor({ state: 'detached' });
    assert.equal(await page.getByLabel('События').inputValue(), 'video');
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('noname-player-videos',
      { detail: { root: document.querySelector('#profile'), player: 'fixture-player' } })));
    await page.locator('#profile .hl-card').waitFor();
    assert.match(await page.locator('#profile .hl-card').textContent(), /Ассистент/);
    if (screenshots) await page.screenshot({ path: path.join(screenshots, 'Highlights-Mobile-Player.png') });
    await page.evaluate(id => hl.openById(id), hidden);
    assert.equal(await page.locator('dialog[open] h2').textContent(), 'Видео недоступно');
    assert.deepEqual(sign, ['play'], 'hidden public link must not request a signed URL');
    console.log('PASS Web Highlights: timeline, filters, on-demand player, profile and hidden share links');
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
