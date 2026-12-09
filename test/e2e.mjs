/* End-to-end test in headless Chromium at 390px.
   Run:  node test/e2e.mjs                 (serves this repo locally)
         BASE=https://thow76.github.io/lits-homework/ node test/e2e.mjs   (live Pages URL)
   Uses the dummy unit (units/dummy) via ?unit=dummy. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch (_) { pw = require('/opt/node-tools/node_modules/playwright/index.js'); }
const { chromium } = pw;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };

let server, base = process.env.BASE;
if (!base) {
  server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(root, p);
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
}
if (!base.endsWith('/')) base += '/';
const URL_ = base + '?unit=dummy';

let failures = 0, passes = 0;
function check(cond, msg) { if (cond) { passes++; console.log('  ok   ' + msg); } else { failures++; console.log('  FAIL ' + msg); } }
const londonToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());
const addDays = (iso, d) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };

const browser = await chromium.launch();
const consoleErrors = [];
async function newContext(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, ...opts });
  await ctx.addInitScript(() => {
    window.__events = [];
    window.goatcounter = { count: (o) => window.__events.push(o.path) };
  });
  return ctx;
}
function watch(page) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('pageerror: ' + e.message));
}

/* Solve the current question correctly, using the engine's own data. */
async function solveCurrent(page) {
  const q = await page.evaluate(() => { const r = window.LITS.run; const x = r.qs[r.idx]; return { type: x.type, item: x.item, idx: r.idx, n: r.qs.length }; });
  const it = q.item;
  const tapOpt = async (text) => { await page.locator('.opt', { hasText: text }).first().click(); };
  switch (q.type) {
    case 'match': case 'story-question': case 'which-word': case 'understanding': case 'listen-choose': case 'sort': case 'missing-word':
      await page.locator(`.opt[data-value="${it.answer}"]`).click(); break;
    case 'yes-no': await page.locator(`.opt[data-value="${it.answer ? 'yes' : 'no'}"]`).click(); break;
    case 'audio-true-false': await page.locator(`.opt[data-value="${it.answer ? 'true' : 'false'}"]`).click(); break;
    case 'word-order':
      for (const w of it.sentence.trim().split(/\s+/)) await page.locator('#wordPool .tile:not(.used)', { hasText: new RegExp('^' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).first().click();
      await page.locator('#confirmBtn').click(); break;
    case 'spell-it':
      for (const c of it.word) await page.locator('#spellPool .tile:not(.used)', { hasText: new RegExp('^' + c + '$') }).first().click();
      await page.locator('#confirmBtn').click(); break;
    case 'conversation-order':
      for (let pos = 0; pos < it.lines.length; pos++) { // tap a line, then the one it swaps with
        const cur = Number(await page.locator('#convoList .orow').nth(pos).locator('.oline').getAttribute('data-id'));
        if (cur !== pos) { await page.locator(`#convoList .oline[data-id="${cur}"]`).click({ position: { x: 40, y: 15 } }); await page.locator(`#convoList .oline[data-id="${pos}"]`).click({ position: { x: 40, y: 15 } }); }
      }
      await page.locator('#orderCheck').click(); break;
    case 'find-and-fix':
      await page.locator(`.opt[data-value="${it.answer}"]`).click(); break;
    case 'capital-letters': {
      const words = it.sentence.trim().split(/\s+/);
      for (const w of words) if (/^[A-Z]/.test(w)) await page.locator('.words .word:not(.right)', { hasText: new RegExp('^' + w.replace(/[.!?]$/, '').toLowerCase() + '$') }).click();
      for (const w of words) if (/[.!?]$/.test(w)) await page.locator('.words .word', { hasText: new RegExp('^' + w.replace(/[.!?]$/, '') + '$', 'i') }).click();
      break;
    }
    default: throw new Error('no solver for ' + q.type);
  }
  await page.locator('.btn[data-key="next"]').waitFor({ timeout: 3000 });
  await page.locator('.btn[data-key="next"]').click();
  return q;
}

/* Give a wrong answer to the current question (choice types only). */
async function wrongCurrent(page) {
  const q = await page.evaluate(() => { const r = window.LITS.run; const x = r.qs[r.idx]; return { type: x.type, item: x.item }; });
  const it = q.item;
  if (q.type === 'yes-no') await page.locator(`.opt[data-value="${it.answer ? 'no' : 'yes'}"]`).click();
  else await page.locator('.opt:not(:disabled):not([data-value="' + it.answer + '"])').first().click();
  await page.locator('#actions .btn.secondary').waitFor({ timeout: 3000 });
}

console.log('Testing ' + URL_);
{
  console.log('\n[1] Home screen, locking by date, counting note');
  const ctx = await newContext();
  const page = await ctx.newPage(); watch(page);
  // Patch release dates relative to today (Europe/London): section two yesterday, section three tomorrow.
  await page.route('**/units/dummy/unit.json', async (route) => {
    const r = await route.fetch(); const j = await r.json();
    j.sections[1].release = addDays(londonToday(), -1); j.sections[2].release = addDays(londonToday(), 1);
    await route.fulfill({ response: r, json: j });
  });
  await page.goto(URL_);
  await page.locator('.section-row').first().waitFor();
  const rows = page.locator('.section-row');
  check((await rows.count()) === 3, 'three section rows');
  check(await rows.nth(1).evaluate((e) => !e.classList.contains('locked')), 'section released yesterday is open');
  check(await rows.nth(2).evaluate((e) => e.classList.contains('locked') && e.disabled), 'section released tomorrow is locked');
  check(await rows.nth(2).locator('svg').count() === 1 && (await rows.nth(2).locator('.score').count()) === 0, 'locked row shows padlock and no score');
  const maxQ = await page.evaluate(() => window.LITS.questionsOf(window.LITS.state.unit.sections[0]).length);
  check((await page.locator('#unitTotal').textContent()).trim() === `0 / ${maxQ * 5 + 5}`, 'unit total counts open sections only: 0 / ' + (maxQ * 5 + 5));
  check((await page.locator('#countingNote').textContent()).includes('counts visits anonymously'), 'counting note shown');
  check((await page.evaluate(() => window.__events)).join(',') === 'opened', 'opened event sent once');
  // sizes
  const rowH = await rows.first().evaluate((e) => e.getBoundingClientRect().height);
  check(rowH >= 56, 'section row at least 56px tall (' + Math.round(rowH) + ')');
  const bodyFs = await page.evaluate(() => getComputedStyle(document.body).fontSize);
  check(bodyFs === '18px', 'body text 18px (' + bodyFs + ')');

  console.log('\n[2] Play every activity type correctly');
  await rows.first().click();
  await page.locator('.qcontent').waitFor();
  const qFs = await page.locator('.qbar').evaluate(() => getComputedStyle(document.querySelector('.q, .opt')).fontSize);
  check(qFs === '20px', 'question/answer text 20px (' + qFs + ')');
  const optH = await page.locator('.opt').first().evaluate((e) => e.getBoundingClientRect().height);
  check(optH >= 56, 'answer option at least 56px tall (' + Math.round(optH) + ')');
  const types = new Set();
  for (let i = 0; i < maxQ; i++) {
    const q = await solveCurrent(page); types.add(q.type);
  }
  await page.locator('.finished').waitFor();
  check(types.size === 13, 'played 13 activity types: ' + [...types].join(', '));
  check((await page.locator('#sectionScore').textContent()).trim() === `${maxQ * 5} / ${maxQ * 5}`, 'full marks ' + maxQ * 5);
  check((await page.evaluate(() => window.__events)).join(',') === 'opened,section finished', 'section finished event sent');
  check(await page.locator('#actions, .actions').locator('.btn[data-key="next"]').count() === 1, 'Next section button shown');

  console.log('\n[3] Next section, wrong answers, lives, Show answer, unit finished event');
  await page.locator('.btn[data-key="next"]').click();
  await page.locator('.qcontent').waitFor();
  await wrongCurrent(page);
  check((await page.locator('#lives svg.lit').count()) === 1, 'one X lit after one wrong answer');
  check((await page.locator('.btn[data-key="tryAgain"]').count()) === 1, 'Try again offered');
  await page.locator('.btn[data-key="tryAgain"]').click();
  await solveCurrent(page);
  await page.locator('.finished').waitFor();
  check((await page.locator('#sectionScore').textContent()).trim() === '3 / 5', 'right second time scores 3');
  check((await page.evaluate(() => window.__events)).join(',') === 'opened,section finished,section finished,unit finished', 'unit finished when every open section finished');
  await page.locator('.btn[data-key="home"]').click();
  check((await page.locator('#unitTotal').textContent()).trim() === `${maxQ * 5 + 3} / ${maxQ * 5 + 5}`, 'home total updated');
  check((await page.locator('.section-row').first().locator('svg.tick').count()) === 1, 'finished section shows tick');

  console.log('\n[4] Start again (are you sure), replay beats best, Show answer scores 0');
  await page.locator('.section-row').nth(1).click();
  await page.locator('.finished').waitFor();
  await page.locator('.btn[data-key="startAgain"]').click();
  check((await page.locator('.confirm').count()) === 1, 'Are you sure? shown');
  await page.locator('.confirm .btn[data-key="no"]').click();
  check((await page.locator('.confirm').count()) === 0, 'No keeps the finished screen');
  await page.locator('.btn[data-key="startAgain"]').click();
  await page.locator('.confirm .btn[data-key="yes"]').click();
  await page.locator('.qcontent').waitFor();
  await wrongCurrent(page);
  check(await page.locator('.opt.wrong').count() === 1, 'wrong option framed red');
  await page.locator('.btn[data-key="tryAgain"]').click();
  check(await page.locator('.opt.tried:disabled').count() === 1, 'tried option greyed out');
  // Top-bar Start again, mid-question: one life is lit and one option greyed; restart clears both.
  await page.locator('#restartBtn').click();
  check((await page.locator('.confirm').count()) === 1, 'top-bar Start again asks Are you sure?');
  await page.locator('.confirm .btn[data-key="no"]').click();
  check((await page.locator('.confirm').count()) === 0 && (await page.locator('.opt.tried:disabled').count()) === 1, 'No keeps the question as it was');
  await page.locator('#restartBtn').click();
  await page.locator('.confirm .btn[data-key="yes"]').click();
  await page.locator('.qcontent').waitFor();
  check((await page.locator('#lives svg.lit').count()) === 0 && (await page.locator('.opt.tried').count()) === 0, 'Yes restarts the section with fresh lives');
  check((await page.locator('#restartBtn').count()) === 1, 'top-bar Start again shown on question screen');
  await page.locator('#homeBtn').click();
  check((await page.locator('#restartBtn').count()) === 0, 'top-bar Start again hidden on home');
  await page.locator('.section-row').nth(1).click();
  await page.locator('.qcontent').waitFor();
  await wrongCurrent(page);
  await page.locator('.btn[data-key="tryAgain"]').click();
  await page.locator('#homeBtn').click();
  await page.locator('.section-row').first().waitFor();
  check((await page.locator('.section-row').nth(1).locator('.score').textContent()).trim() === '3 / 5', 'best score shown during a replay');
  check((await page.locator('.section-row').nth(1).locator('svg.tick').count()) === 1, 'section stays ticked during a replay');
  await page.locator('.section-row').nth(1).click();
  await page.locator('.qcontent').waitFor();
  check((await page.locator('#lives svg.lit').count()) === 0, 'progress resumes with a fresh question');
  await solveCurrent(page);
  await page.locator('.finished').waitFor();
  check((await page.locator('#sectionScore').textContent()).trim() === '5 / 5', 'replay scored 5');
  await page.locator('.btn[data-key="home"]').click();
  check((await page.locator('.section-row').nth(1).locator('.score').textContent()).trim() === '5 / 5', 'replay that beats the best updates it');

  // Show answer: replay section one, get word order wrong three times
  await page.locator('.section-row').first().click();
  await page.locator('.finished').waitFor();
  await page.locator('.btn[data-key="startAgain"]').click();
  await page.locator('.confirm .btn[data-key="yes"]').click();
  await page.locator('.qcontent').waitFor();
  let qt = '';
  while (qt !== 'word-order') {
    qt = await page.evaluate(() => { const r = window.LITS.run; return r.qs[r.idx].type; });
    if (qt !== 'word-order') await solveCurrent(page);
  }
  const sentence = await page.evaluate(() => window.LITS.run.qs[window.LITS.run.idx].item.sentence);
  const rev = sentence.trim().split(/\s+/).reverse();
  for (let i = 0; i < 3; i++) {
    for (const w of rev) await page.locator('#wordPool .tile:not(.used)', { hasText: new RegExp('^' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') }).first().click();
    await page.locator('#confirmBtn').click();
    await page.locator('#actions .btn.secondary').waitFor();
    if (i < 2) { check(await page.locator('.btn[data-key="tryAgain"]').count() === 1, 'Try again after wrong confirm ' + (i + 1)); await page.locator('.btn[data-key="tryAgain"]').click(); }
  }
  check((await page.locator('#lives svg.lit').count()) === 3, 'three X marks lit');
  check(await page.locator('.btn[data-key="tryAgain"]').count() === 0 && await page.locator('.btn[data-key="showAnswer"]').count() === 1, 'only Show answer after third wrong answer');
  await page.locator('.btn[data-key="showAnswer"]').click();
  check((await page.locator('#wordLine .wo-text').textContent()).trim() === sentence, 'correct sentence revealed');
  await page.locator('.btn[data-key="next"]').click();
  while (!(await page.locator('.finished').count())) await solveCurrent(page);
  check((await page.locator('#sectionScore').textContent()).trim() === `${maxQ * 5 - 5} / ${maxQ * 5}`, 'revealed question scored 0');
  check((await page.locator('.finished .best').textContent()).includes(`${maxQ * 5} / ${maxQ * 5}`), 'best score still shown on finished screen');
  await page.locator('.btn[data-key="next"]').click(); // next section (two)
  await page.locator('.qcontent, .finished').first().waitFor();
  await page.locator('#homeBtn').click();
  await page.locator('.section-row').first().waitFor();
  check((await page.locator('.section-row').first().locator('.score').textContent()).trim() === `${maxQ * 5} / ${maxQ * 5}`, 'replay did not lower best score');
  await page.reload(); await page.locator('.section-row').first().waitFor();
  check((await page.locator('#unitTotal').textContent()).trim() === `${maxQ * 5 + 5} / ${maxQ * 5 + 5}`, 'best scores survive a reload');
  check((await page.evaluate(() => window.__events)).join(',') === 'opened', 'reload sends only opened (no repeat section/unit events)');

  console.log('\n[5] Offline reload after first load (service worker)');
  if (base.startsWith('http://127.0.0.1')) console.log('   (local http server: service worker is allowed on 127.0.0.1)');
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 10000 }).catch(() => {});
  const hasSW = await page.evaluate(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller));
  check(hasSW, 'service worker controls the page');
  await page.waitForTimeout(1500);
  await ctx.setOffline(true);
  let offlineOk = false;
  try { await page.reload({ waitUntil: 'load' }); await page.locator('.section-row').first().waitFor({ timeout: 8000 }); offlineOk = true; } catch (e) { console.log('   offline reload error: ' + e.message.split('\n')[0]); }
  check(offlineOk, 'page loads offline with sections');
  if (offlineOk) {
    await page.locator('.section-row').first().click();
    await page.locator('.finished').waitFor();
    await page.locator('.btn[data-key="startAgain"]').click();
    await page.locator('.confirm .btn[data-key="yes"]').click();
    await page.locator('.qcontent').waitFor();
    const imgOk = await page.locator('img.qimg').first().evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false);
    check(imgOk, 'unit image available offline');
  }
  await ctx.setOffline(false);
  await ctx.close();
}
{
  console.log('\n[6] Arabic interface labels (browser language ar)');
  const ctx = await newContext({ locale: 'ar' });
  const page = await ctx.newPage(); watch(page);
  await page.goto(URL_);
  await page.locator('.section-row').first().waitFor();
  check((await page.evaluate(() => document.documentElement.dir === 'rtl' && getComputedStyle(document.body).direction === 'rtl')) === true, 'interface is right-to-left');
  check((await page.locator('#countingNote').textContent()).includes('مجهول'), 'Arabic counting note shown under English');
  await page.locator('.section-row').first().click();
  await page.locator('.qcontent').waitFor();
  check((await page.locator('.qcontent').evaluate((e) => getComputedStyle(e).direction)) === 'ltr', 'learning content stays left-to-right');
  check((await page.locator('.qcontent').getAttribute('translate')) === 'no' && (await page.locator('.qcontent').getAttribute('lang')) === 'en', 'learning content marked lang=en translate=no');
  await wrongCurrent(page);
  const tryBtn = page.locator('.btn[data-key="tryAgain"]');
  check((await tryBtn.locator('.l2').textContent()) === 'حاول مرة أخرى', 'Try again shows Arabic label beside English');
  check((await tryBtn.locator('.l1').textContent()) === 'Try again', 'English word kept');
  await ctx.close();
}
{
  console.log('\n[7] Manifest');
  const ctx = await newContext();
  const page = await ctx.newPage(); watch(page);
  await page.goto(URL_);
  const m = await page.evaluate(async () => { const r = await fetch('manifest.webmanifest'); return { ok: r.ok, type: r.headers.get('content-type'), json: await r.json() }; });
  check(m.ok && m.json.name && m.json.icons && m.json.icons.length >= 2 && m.json.display === 'standalone', 'manifest valid with icons and standalone display');
  const icons = await page.evaluate(async (icons) => { const out = []; for (const i of icons) { const r = await fetch(i.src); out.push(r.ok); } return out; }, m.json.icons);
  check(icons.every(Boolean), 'all manifest icons fetch');
  await ctx.close();
}
{
  console.log('\n[8] The story (freestanding) and story questions');
  const ctx = await newContext();
  const page = await ctx.newPage(); watch(page);
  await page.goto(base + '?unit=storytest');
  await page.locator('.story-row').waitFor();
  check((await page.locator('.story-row').count()) === 1 && (await page.locator('.section-row').count()) === 1, 'home shows the story row above one section row');
  check((await page.locator('#unitTotal').textContent()).trim() === '0 / 10', 'the story adds nothing to the score');
  check((await page.evaluate(() => { const s = document.querySelector('.story-row').getBoundingClientRect(), r = document.querySelector('.section-row').getBoundingClientRect(); return s.bottom <= r.top; })) === true, 'story row sits above the sections');
  await page.locator('.story-row').click();
  await page.locator('.story-card').waitFor();
  check((await page.locator('.story-sentence').textContent()) === 'Amina goes to the shop.', 'Pictures view opens on the first sentence');
  check((await page.locator('.story-content .progress-text').textContent()) === '1 / 3', 'page counter 1 / 3');
  check(await page.locator('.btn[data-key="back"]').isDisabled(), 'Back is off on the first page');
  check((await page.locator('.story-content .btn.listen').count()) === 1 && (await page.locator('.story-img').count()) === 1, 'picture and Listen shown');
  check((await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)) === true, 'story page fits the phone screen');
  await page.locator('.btn[data-key="next"]').click();
  check((await page.locator('.story-sentence').textContent()) === 'She buys bread.', 'Next goes to the second sentence');
  await page.locator('.btn[data-key="back"]').click();
  check((await page.locator('.story-sentence').textContent()) === 'Amina goes to the shop.', 'Back returns to the first sentence');
  await page.locator('.btn[data-key="next"]').click(); await page.locator('.btn[data-key="next"]').click();
  check((await page.locator('.story-nav .btn[data-key="home"]').count()) === 1 && (await page.locator('.story-nav .btn[data-key="next"]').count()) === 0, 'the last page offers Home in place of Next');
  await page.locator('.btn.tab[data-view="text"]').click();
  check((await page.locator('.story-line').count()) === 3 && (await page.locator('.story-line .minilisten').count()) === 3, 'Text view lists every sentence with its own listen button');
  check((await page.locator('#storyAll').count()) === 1, 'Text view has one button for the whole story');
  check((await page.locator('.story-content').getAttribute('translate')) === 'no', 'story text is marked as learning content');
  await page.locator('.btn.tab[data-view="pictures"]').click();
  check((await page.locator('.story-sentence').textContent()) === 'She buys milk.', 'switching views keeps the place in the story');
  await page.locator('.story-nav .btn[data-key="home"]').click();
  await page.locator('.section-row').waitFor();
  check((await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('lits.storytest')).length)) === 0, 'reading the story saves nothing');

  await page.locator('.section-row').click();
  await page.locator('.qcontent.intro').waitFor();
  check((await page.locator('.intro-text').textContent()) === 'This game is about places and things.', 'the game opens with its instruction screen');
  check((await page.locator('.intro-row').count()) === 2 && (await page.locator('.intro-word').first().textContent()) === 'Where?', 'instruction shows a row for each question word');
  check((await page.locator('.qcontent .own').count()) === 0, 'no own-language text before a language is chosen');
  check((await page.locator('.lang-btn').count()) === 1 && (await page.locator('.lang-btn').textContent()) === 'العربية', 'the language button is written in its own language');
  check((await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)) === true, 'instruction screen fits the phone screen');
  await page.locator('.btn[data-key="start"]').click();
  await page.locator('.story-q').waitFor();
  check((await page.locator('.story-q .qword').textContent()) === 'Where', 'the question word is marked');
  check((await page.locator('.opt.pic img').count()) === 3, 'three picture answers');
  check((await page.evaluate(() => { const o = document.querySelector('.options').getBoundingClientRect(), l = document.querySelector('.qcontent .btn.listen').getBoundingClientRect(); return l.top >= o.bottom; })) === true, 'Listen sits below the answers');
  await page.locator('.opt[data-value="bread"]').click();
  await page.locator('#lookBtn').waitFor();
  await page.waitForTimeout(900);
  check((await page.locator('.look').count()) === 0 && (await page.locator('.options').isVisible()), 'a wrong tap leaves the question on screen');
  check(await page.locator('.opt[data-value="bread"]').evaluate((b) => b.classList.contains('wrong') && b.classList.contains('shake')), 'the wrong answer stays red and shakes');
  check((await page.locator('#lookBtn .l1').textContent()) === 'Listen and read' && (await page.locator('#actions .btn').count()) === 1, 'Listen and read is the only button after a wrong tap');
  check((await page.locator('#lives svg.lit').count()) === 1, 'one life used');
  await page.locator('#lookBtn').click();
  check((await page.locator('.look .story-sentence').textContent()) === 'Amina goes to the shop.', 'Listen and read shows the story page that holds the answer');
  check((await page.locator('.act-head').textContent()) === 'Listen and read.', 'the heading says Listen and read.');
  check((await page.locator('.options').isVisible()) === false && (await page.locator('#lookBtn').count()) === 0, 'the question is hidden on the story page');
  check((await page.locator('.btn[data-key="tryAgain"]').count()) === 0, 'no Try again before Listen is tapped');
  check((await page.locator('#helpOwn').count()) === 0, 'no own-language help button when no language is chosen');
  await page.locator('.look .btn.listen').click();
  check((await page.locator('.btn[data-key="tryAgain"]').count()) === 1, 'Try again appears after Listen is tapped');
  await page.locator('.look .btn.listen').click();
  check((await page.locator('.btn[data-key="tryAgain"]').count()) === 1, 'tapping Listen again does not add a second Try again');
  await page.locator('.btn[data-key="tryAgain"]').click();
  check((await page.locator('.look').count()) === 0 && (await page.locator('.options').isVisible()), 'Try again brings the question back');
  check((await page.locator('.act-head').textContent()) === 'Listen. Choose the answer.', 'the heading is restored');
  check(await page.locator('.opt[data-value="bread"]').isDisabled(), 'the tried answer is switched off');
  await page.locator('.opt[data-value="milk"]').click();
  await page.locator('#lookBtn').waitFor();
  check((await page.locator('#actions .btn').count()) === 1 && (await page.locator('#lives svg.lit').count()) === 2, 'a second wrong tap again offers only Listen and read');
  await page.locator('#lookBtn').click(); await page.locator('.look .btn.listen').click(); await page.locator('.btn[data-key="tryAgain"]').click();
  check(await page.locator('.opt[data-value="milk"]').isDisabled(), 'both tried answers are switched off');
  await page.locator('.opt[data-value="the shop"]').click();
  await page.locator('.btn[data-key="next"]').waitFor();
  check((await page.locator('.opt.right .opt-score').textContent()) === '+1', 'third try scores 1, shown in the green answer');
  await page.locator('.btn[data-key="next"]').click();
  await page.locator('.opt[data-value="bread"]').click();
  await page.locator('.btn[data-key="next"]').click();
  await page.locator('.sum-q').first().waitFor();
  check((await page.locator('.act-head').textContent()) === 'Well done', 'a summary follows the last question');
  check((await page.locator('.sum-q').count()) === 2 && (await page.locator('.sum-a').first().textContent()) === 'the shop', 'summary shows each question word with its answer');
  check((await page.locator('.qcontent .own').count()) === 0, 'summary has no own-language text when no language is chosen');
  await page.locator('.btn[data-key="next"]').click();
  check((await page.locator('#sectionScore').textContent()).trim() === '6 / 10', 'section score 6 / 10');

  // Choosing a language: instruction, help after a wrong answer, summary.
  await page.locator('.btn[data-key="startAgain"]').click(); await page.locator('.confirm .btn[data-key="yes"]').click();
  await page.locator('.lang-btn').click();
  check((await page.locator('.qcontent p.own').textContent()) === 'هذه اللعبة عن الأماكن والأشياء.', 'tapping the language button shows the instruction in that language');
  check((await page.locator('.intro-row .own').count()) === 2 && (await page.locator('.lang-btn').count()) === 0, 'each row gets its own-language line and the language buttons go away');
  check((await page.locator('.intro-text').textContent()) === 'This game is about places and things.', 'the English instruction stays');
  check((await page.evaluate(() => localStorage.getItem('lits.lang'))) === 'ar' && (await page.evaluate(() => document.documentElement.dir)) === 'ltr', 'the choice is remembered and the page layout does not flip');
  await page.locator('.btn[data-key="start"]').click();
  check((await page.locator('.qcontent .own').count()) === 0, 'the question itself shows no own-language text');
  await page.locator('.opt[data-value="bread"]').click();
  await page.locator('#lookBtn').click();
  await page.locator('#helpOwn').waitFor({ timeout: 3000 });
  check((await page.locator('.btn[data-key="tryAgain"]').count()) === 0, 'help is offered before Listen is tapped');
  await page.locator('.look .btn.listen').click();
  check((await page.locator('#helpOwn').textContent()) === 'مساعدة بالعربية', 'the story page offers help, written in the learner\'s language');
  check((await page.evaluate(() => { const a = document.querySelector('.btn[data-key="tryAgain"]').getBoundingClientRect(), h = document.querySelector('#helpOwn').getBoundingClientRect(); return h.top >= a.bottom; })) === true, 'the help button sits below Try again');
  check((await page.locator('.own-help').count()) === 0, 'help text is hidden until asked for');
  await page.locator('#helpOwn').click();
  check((await page.locator('.own-sentence').textContent()) === 'أمينة تذهب إلى المتجر.', 'help shows the story sentence in the learner\'s language');
  check((await page.locator('.own-meaning').textContent()).includes('Where? = a place') && (await page.locator('.own-meaning .own').textContent()) === 'أين؟ = مكان', 'help explains the question word in both languages');
  check((await page.locator('.look .story-sentence').textContent()) === 'Amina goes to the shop.', 'the English sentence stays');
  await page.locator('.btn[data-key="tryAgain"]').click();
  check((await page.locator('#helpOwn').count()) === 0 && (await page.locator('.qcontent .own').count()) === 0, 'help is gone when the question comes back');
  await page.locator('.opt[data-value="the shop"]').click(); await page.locator('.btn[data-key="next"]').click();
  check((await page.locator('.story-q').count()) === 1 && (await page.locator('.qcontent .own').count()) === 0, 'the next question starts in English only');
  await page.locator('.opt[data-value="bread"]').click(); await page.locator('.btn[data-key="next"]').click();
  await page.locator('.sum-q').first().waitFor();
  check((await page.locator('.intro-row .own').count()) === 2, 'summary adds the own-language meaning for each question word');
  await ctx.close();
}
{
  console.log('\n[9] My words (word lists, flashcards, matching game)');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await page.goto(base + '?unit=storytest');
  await page.locator('.words-row').waitFor();
  check((await page.locator('.words-row').count()) === 1 && (await page.locator('.section-row').count()) === 1, 'home shows one My words row and adds no section row');
  check((await page.locator('#unitTotal').textContent()).trim() === '0 / 10', 'My words adds nothing to the score');
  check((await page.evaluate(() => document.querySelector('.words-row').getBoundingClientRect().top >= document.querySelector('.section-row').getBoundingClientRect().bottom)) === true, 'My words sits below the sections');
  await page.locator('.words-row').click();
  await page.locator('#wordSets').waitFor();
  check((await page.locator('.mw-row .name').allTextContents()).join('|') === 'Verbs|Things|Match verbs|Match things|Again', 'My words lists the two sets, their matching games and the Again pile');
  check((await page.locator('#wordsKnown').textContent()) === '0 / 5' && (await page.locator('.mw-row.again').isDisabled()), 'nothing known yet and the Again pile is empty and off');
  check((await page.locator('.mw [lang="ar"]').count()) === 1 && (await page.locator('#wordsReverse [lang="ar"]').count()) === 1, 'the only own-language text on the screen is the label of the own-language-first switch');
  await page.locator('[data-words="list-verbs"]').click();
  check((await page.locator('.mw-item').count()) === 2 && (await page.locator('.mw-item .minilisten').count()) === 4, 'the list shows each word with a listen button for the word and for the sentence');
  check((await page.locator('.mw-item').first().locator('.mw-sent b').textContent()) === 'goes', 'the word is picked out inside its sentence');
  check((await page.locator('.mw-meaning:visible').count()) === 0, 'meanings are hidden until asked for');
  await page.locator('.mw-own').first().click();
  check((await page.locator('.mw-mword:visible').textContent()) === 'تذهب' && (await page.locator('.mw-msent:visible b').textContent()) === 'تذهب', 'the own-language button shows the meaning and its sentence');
  await page.locator('#wordsPractise').click();
  check((await page.locator('#cardCount').textContent()) === '1 / 2' && (await page.locator('.mw-cword').textContent()) === 'goes' && (await page.locator('.mw-card [lang="ar"]').count()) === 0, 'the card front is English only: sentence, then the word');
  const y1 = await page.evaluate(() => document.querySelector('#cardActions').getBoundingClientRect().top);
  await page.locator('#cardTurn').click();
  check((await page.locator('.mw-oword').textContent()) === 'تذهب' && (await page.locator('.mw-cword').count()) === 1, 'turned over: the meaning is added and the English stays');
  check((await page.evaluate(() => document.querySelector('#cardActions').getBoundingClientRect().top)) === y1, 'the buttons do not move when the card turns');
  check((await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)) === true, 'the card fits the phone screen');
  await page.locator('#cardAgain').click();
  await page.locator('#cardTurn').click(); await page.locator('#cardKnow').click();
  check((await page.locator('#cardsKnown').textContent()) === '1' && (await page.locator('#cardsAgain').textContent()) === '1', 'the end screen counts I know it and Again');
  await page.locator('#endWords').click();
  check((await page.locator('#wordsKnown').textContent()) === '1 / 5' && (await page.locator('.mw-row.again .status').textContent()) === '1', 'progress is saved: one known, one in the Again pile');
  await page.reload(); await page.locator('.words-row').click();
  check((await page.locator('#wordsKnown').textContent()) === '1 / 5', 'progress survives a reload');
  await page.locator('[data-words="list-verbs"]').click(); await page.locator('#wordsPractise').click();
  check((await page.locator('.mw-cword').textContent()) === 'goes', 'the Again card comes first next time');
  await page.locator('#wordsBack').click(); await page.locator('#wordsBack').click();
  await page.locator('#wordsReverse').click();
  await page.locator('[data-words="again"]').click();
  check((await page.locator('.mw-oword').count()) === 1 && (await page.locator('.mw-cword').count()) === 0 && (await page.locator('.mw-card .minilisten').count()) === 0, 'own language first: the front shows the meaning with no English and no audio');
  await page.locator('#wordsBack').click(); await page.locator('#wordsReverse').click();
  await page.locator('[data-words="match-things"]').click();
  check((await page.locator('.mw-tile').count()) === 6 && (await page.locator('.mw-tile.up').count()) === 0, 'the matching game starts with every card face down');
  check((await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)) === true, 'the matching game fits the phone screen');
  await page.locator('.mw-tile.en[data-word="shop"]').click(); await page.locator('.mw-tile.en[data-word="milk"]').click();
  check((await page.locator('.mw-tile.miss').count()) === 2, 'two cards that do not match turn red');
  await page.waitForTimeout(1500);
  check((await page.locator('.mw-tile.up').count()) === 0, 'and turn back over');
  for (const w of ['shop', 'bread', 'milk']) { await page.locator(`.mw-tile.en[data-word="${w}"]`).click(); await page.locator(`.mw-tile.own[data-word="${w}"]`).click(); }
  check((await page.locator('#matchCount').textContent()) === '3 / 3' && (await page.locator('.mw-tile.done').count()) === 6, 'a word and its meaning stay up and turn green');
  await page.locator('#matchTurns').waitFor({ timeout: 3000 });
  check((await page.locator('#matchTurns').textContent()) === '4', 'the end screen counts the turns');
  await page.locator('#homeBtn').click();
  check((await page.locator('.words-row').count()) === 1, 'Home returns to the unit home screen');
  await ctx.close();
}
{
  console.log('\n[10] Sounds (listen, meet the words, which letter, which word)');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await page.goto(base + '?unit=shopping');
  await page.locator('.sounds-row').waitFor();
  const total = (await page.locator('#unitTotal').textContent()).trim();
  check((await page.locator('.sounds-row').count()) === 1 && (await page.evaluate(() => document.querySelector('.sounds-row').getBoundingClientRect().top >= document.querySelector('.words-row').getBoundingClientRect().bottom)) === true, 'home shows one Sounds row below My words');
  check((await page.evaluate(() => { const y = (s) => document.querySelector(s).getBoundingClientRect().top; const c = document.querySelector('[data-group=classReview]'), p = document.querySelector('[data-group=practice]'); return !!c && !!p && c.textContent.includes('Class review') && p.textContent.includes('Practice') && y('[data-group=classReview]') < y('.section-row') && y('[data-group=practice]') > y('.section-row') && y('[data-group=practice]') < y('.words-row'); })) === true, 'Class review label sits above the sections and Practice above My words');
  await page.locator('.sounds-row').click();
  await page.locator('#soundRows').waitFor();
  check((await page.locator('#soundRows [data-sound]').evaluateAll((els) => els.map((e) => e.dataset.sound).join('|'))) === 'intro|a|i|o|u', 'Sounds lists Listen and the four contrasts');
  await page.locator('[data-sound="intro"]').click();
  check((await page.locator('.sd-card').count()) === 2 && (await page.locator('.sd-card[data-word="self-checkout"] .sd-word b').count()) === 2, 'Listen shows the two unit words with every e picked out');
  check((await page.locator('.sd-card').first().locator('.sd-chip').allTextContents()).join(' ') === 'sound word sound word', 'each word has the sound, word, sound, word labels');
  await page.locator('.sd-card').first().locator('.sd-play').click();
  check((await page.locator('.sd-card').first().locator('.sd-chip.on').count()) === 1, 'pressing play lights up the first label');
  check((await page.locator('.sd-one').count()) === 4, 'each word has Sound only and Word only');
  await page.locator('#sdNext').click();
  check((await page.locator('[data-sound="intro"] .status svg').count()) === 1, 'Listen is ticked once it has been seen');
  await page.locator('[data-sound="i"]').click();
  check((await page.locator('.sd').getAttribute('data-step')) === 'meet' && (await page.locator('.sd-card[data-word="pen"] .sd-word b').textContent()) === 'e' && (await page.locator('.sd-card[data-word="pin"] .sd-word b').textContent()) === 'i', 'meet the words: pen and pin side by side with the vowel picked out');
  check((await page.locator('.sd-card img').count()) === 2 && (await page.evaluate(() => Array.from(document.querySelectorAll('.sd-card img')).every((i) => i.complete && i.naturalWidth > 0))) === true, 'both pictures load');
  check((await page.locator('#sdCount').textContent()) === '1 / 14', 'a contrast has 14 steps: 2 pairs, 4 letters, 8 words');
  await page.locator('#sdNext').click(); await page.locator('#sdNext').click();
  check((await page.locator('.sd').getAttribute('data-step')) === 'letter' && (await page.locator('.sd-slot').textContent()).trim() === '' && (await page.locator('#sdCheck').isDisabled()), 'which letter: the vowel is missing and Check waits for a letter');
  let ans = await page.locator('.sd').getAttribute('data-answer');
  const not = ans === 'e' ? 'i' : 'e';
  await page.locator(`.sd-letter[data-letter="${not}"]`).click();
  check((await page.locator('.sd-slot').textContent()) === not, 'tapping a letter puts it in the gap');
  await page.locator('#sdCheck').click();
  check((await page.locator('.sd-letter.wrong').count()) === 1 && (await page.locator('.feedback.wrong').count()) === 1 && (await page.locator('#sdNext').count()) === 0, 'the wrong letter turns red and the learner stays on the question');
  await page.locator(`.sd-letter[data-letter="${ans}"]`).click(); await page.locator('#sdCheck').click();
  check((await page.locator('.sd-letter.right').count()) === 1 && (await page.locator('.feedback.right').count()) === 1, 'the right letter turns green');
  check((await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)) === true, 'the letter question fits the phone screen');
  await page.locator('#sdNext').click();
  for (let i = 0; i < 3; i++) { ans = await page.locator('.sd').getAttribute('data-answer'); await page.locator(`.sd-letter[data-letter="${ans}"]`).click(); await page.locator('#sdCheck').click(); await page.locator('#sdNext').click(); }
  check((await page.locator('.sd').getAttribute('data-step')) === 'word' && (await page.locator('.sd img').count()) === 0 && (await page.locator('.sd-choice').count()) === 2, 'which word: no picture, one play button and two words');
  ans = await page.locator('.sd').getAttribute('data-answer');
  await page.locator(`.sd-choice:not([data-word="${ans}"])`).click();
  check((await page.locator('.sd-choice.wrong').count()) === 1 && (await page.locator('#sdBoth').count()) === 1 && (await page.locator('#sdAgain').count()) === 1, 'a wrong word offers Listen to both and Try again');
  await page.locator('#sdAgain').click();
  check((await page.locator('.sd-choice.wrong').count()) === 0 && (await page.locator('.sd').getAttribute('data-answer')) === ans, 'Try again brings the same word back');
  const asked = [];
  for (let i = 0; i < 8; i++) { ans = await page.locator('.sd').getAttribute('data-answer'); asked.push(ans); await page.locator(`.sd-choice[data-word="${ans}"]`).click(); await page.locator('#sdNext').click(); }
  check(['pen', 'pin', 'peg', 'pig'].every((w) => asked.filter((x) => x === w).length === 2), 'every word is asked twice');
  await page.locator('#sdHome').click();
  check((await page.locator('[data-sound="i"] .status svg').count()) === 1 && (await page.locator('[data-sound="a"] .status svg').count()) === 0, 'the finished contrast is ticked');
  await page.reload(); await page.locator('.sounds-row').waitFor();
  check((await page.locator('#unitTotal').textContent()).trim() === total, 'Sounds adds nothing to the score');
  await page.locator('.sounds-row').click();
  check((await page.locator('[data-sound="i"] .status svg').count()) === 1, 'progress survives a reload');
  await page.locator('#homeBtn').click();
  check((await page.locator('.sounds-row').count()) === 1, 'Home returns to the unit home screen');
  await ctx.close();
}

/* 11. Onboarding: language, walkthrough, choose a unit (no ?unit= in the address) */
{
  console.log('\n[11] Onboarding (language, walkthrough, choose a unit)');
  const ctx = await newContext();
  const page = await ctx.newPage(); watch(page);
  await page.goto(base);
  await page.locator('.ob-lang').first().waitFor();
  check((await page.locator('.ob-lang').evaluateAll((els) => els.map((e) => e.dataset.lang).join('|'))) === 'ar|uk|fa|lt', 'first visit shows the four languages, English is not a choice');
  check((await page.locator('.ob-lang[data-lang=ar] .ob-name').textContent()) === 'العربية' && (await page.locator('.ob-lang[data-lang=uk] .ob-name').textContent()) === 'Українська', 'each language is named in its own script');
  check((await page.locator('#obNext').isDisabled()) === true, 'Next waits for a language');
  check((await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)) === true, 'language screen fits the phone width');
  await page.locator('.ob-lang[data-lang=uk]').click();
  check((await page.locator('.ob-lang.on').getAttribute('data-lang')) === 'uk' && (await page.evaluate(() => localStorage.getItem('lits.lang'))) === 'uk', 'tapping a language selects and remembers it');
  check((await page.evaluate(() => document.querySelector('audio') === null && window.LITS.state.lang2)) === 'uk' && (await page.locator('#obNext .l2').textContent()) === 'Далі', 'Next now carries the chosen language under the English');
  await page.locator('#obNext').click();
  const steps = await page.evaluate(() => window.ONBOARD.steps);
  check(steps === 8 && (await page.locator('.ob-dots i').count()) === 8, 'the walkthrough has eight steps');
  check((await page.locator('#obCap').textContent()) === 'Оберіть розділ.' && (await page.locator('.ob-cap-en').textContent()) === 'Choose a unit.', 'a step shows its sentence in the chosen language with the English under it');
  check((await page.locator('#obListen').count()) === 1, 'a step has a Listen button when the language has recordings');
  let fits = true, hands = true;
  for (let i = 0; i < steps; i++) {
    if (!(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))) fits = false;
    if (i < steps - 1 && !(await page.evaluate(() => { const h = document.querySelector('.ob-demo .ob-hand'); if (!h) return false; const d = document.querySelector('.ob-demo').getBoundingClientRect(); return d.height > 100; }))) hands = false;
    if (i === 1) check((await page.locator('.ob-demo [data-ob=story]').count()) === 1 && (await page.locator('.ob-demo .ob-mm-row').count()) >= 5, 'step 2 shows the whole unit menu with The story on it');
    if (i === 3) check((await page.waitForFunction(() => { const im = document.querySelector('.ob-shot img'); return !!im && im.complete && im.naturalWidth > 0; }, null, { timeout: 5000 }).then(() => true, () => false)) === true, 'step 4 shows a real game screen');
    if (i < steps - 1) await page.locator('#obNext').click();
  }
  check(fits, 'every step fits the phone width');
  check(hands, 'every step before the last has a demo with the pointing hand');
  check((await page.locator('#obNext').getAttribute('data-key')) === 'start', 'the last step ends with Start');
  await page.locator('#obNext').click();
  await page.locator('.ob-unit').first().waitFor();
  check((await page.locator('.ob-unit').count()) === 1 && (await page.locator('.ob-unit .ob-ut').textContent()) === 'Shopping' && (await page.locator('.ob-unit .ob-ua').textContent()) === 'Покупки', 'the unit list shows Shopping with its name in the chosen language');
  check(/^0 \/ \d+$/.test((await page.locator('.ob-unit .ob-sc').textContent()).trim()), 'the unit shows its score');
  await page.locator('.ob-unit').click();
  await page.locator('.section-row').first().waitFor();
  check((await page.locator('#homeBtn').isVisible()) === true && (await page.locator('.unit-title').textContent()) === 'Shopping', 'choosing a unit opens its page, with a Home button');
  await page.locator('#homeBtn').click();
  check((await page.locator('.ob-unit').count()) === 1, 'Home on the unit page goes back to the list of units');
  await page.reload(); await page.locator('.ob-unit').first().waitFor();
  check((await page.locator('.ob-lang').count()) === 0, 'a later visit opens on the list of units, not the language screen');
  await page.locator('#obShowMe').click();
  check((await page.locator('.ob-dots i').count()) === 8, 'Show me replays the walkthrough');
  await page.locator('#obSkip').click();
  await page.locator('#obLang').click();
  check((await page.locator('.ob-lang.on').getAttribute('data-lang')) === 'uk', 'the letter button reopens the language screen with the choice kept');
  await page.locator('#obEnglish').click();
  check((await page.evaluate(() => localStorage.getItem('lits.lang'))) === 'en' && (await page.locator('.ob-cap-en').count()) === 0 && (await page.locator('#obListen').count()) === 0 && (await page.locator('#obCap').textContent()) === 'Choose a unit.', 'English only gives the walkthrough in English alone');
  await ctx.close();

  const ctx2 = await newContext({ locale: 'ar' });
  const page2 = await ctx2.newPage(); watch(page2);
  await page2.goto(base);
  await page2.locator('.ob-lang').first().waitFor();
  check((await page2.locator('.ob-lang.on').getAttribute('data-lang')) === 'ar' && (await page2.locator('#obNext').isDisabled()) === false, 'a phone set to Arabic starts with Arabic selected');
  await ctx2.close();
}
await browser.close();
if (server) server.close();
console.log('\nConsole errors: ' + (consoleErrors.length ? '\n  ' + consoleErrors.join('\n  ') : 'none'));
check(consoleErrors.filter((e) => !/goatcounter|gc\.zgo\.at|net::ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(e)).length === 0, 'no console errors (ignoring GoatCounter/offline fetches)');
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
