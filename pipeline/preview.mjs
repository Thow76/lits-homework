/* Preview sheet: a robot plays every question of a unit at phone size and makes one page to review.

   Run:  python3 pipeline/build.py <unit>      (first, so pipeline/out/<unit>/design.json is fresh)
         node pipeline/preview.mjs <unit>
   Makes pipeline/out/<unit>/preview.html (one file, pictures inside it).

   For each question the robot takes a picture as the learner first sees it, gives one wrong answer,
   takes a picture, taps Try again, gives the right answer and takes a picture. It records whether the
   question fits the phone screen and whether anything on the screen moved when the buttons appeared.
   Every section is opened for the preview, whatever its date. Nothing is sent to the visit counter.
   Exit code 1 if a question could not be played. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch (_) { pw = require('/opt/node-tools/node_modules/playwright/index.js'); }
const { chromium } = pw;

const unitId = process.argv[2];
if (!unitId) { console.log('usage: node pipeline/preview.mjs <unit>'); process.exit(2); }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'pipeline', 'out', unitId);
const designFile = path.join(outDir, 'design.json');
if (!fs.existsSync(designFile)) { console.log(`Run "python3 pipeline/build.py ${unitId}" first.`); process.exit(2); }
const design = JSON.parse(fs.readFileSync(designFile, 'utf8'));
const unit = JSON.parse(fs.readFileSync(path.join(root, 'units', unitId, 'unit.json'), 'utf8'));
const W = 390, H = 844;

const MIME = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* The taps that answer a question. wrong=true gives one wrong answer instead. */
async function answer(page, q, wrong) {
  const it = q.item;
  const swap = (a) => { const b = a.slice(); const j = b.findIndex((x) => x !== b[0]); if (j > 0) { [b[0], b[j]] = [b[j], b[0]]; } return b; };
  switch (q.type) {
    case 'match': case 'story-question': case 'which-word': case 'understanding': case 'listen-choose': case 'sort': case 'missing-word': case 'find-and-fix': case 'speech-bubble':
      if (wrong) await page.locator('.opt:not(:disabled)').evaluateAll((els, a) => { const e = els.find((x) => x.dataset.value !== a); e.click(); }, String(it.answer));
      else await page.locator('.opt:not(:disabled)').evaluateAll((els, a) => { els.find((x) => x.dataset.value === a).click(); }, String(it.answer));
      break;
    case 'yes-no': case 'audio-true-false': {
      const yes = q.type === 'yes-no' ? ['yes', 'no'] : ['true', 'false'];
      const right = (it.answer === true || it.answer === yes[0]) ? yes[0] : yes[1];
      await page.locator(`.opt[data-value="${wrong ? yes.find((x) => x !== right) : right}"]`).click(); break;
    }
    case 'word-order': {
      let ws = it.sentence.trim().split(/\s+/); if (wrong) ws = swap(ws);
      for (const w of ws) await page.locator('#wordPool .tile:not(.used)', { hasText: new RegExp('^' + reEsc(w) + '$') }).first().click();
      await page.locator('#confirmBtn').click(); break;
    }
    case 'spell-it': {
      let cs = it.word.split(''); if (wrong) cs = swap(cs);
      for (const c of cs) await page.locator('#spellPool .tile:not(.used)', { hasText: new RegExp('^' + reEsc(c) + '$') }).first().click();
      await page.locator('#confirmBtn').click(); break;
    }
    case 'conversation-order':
      if (wrong) { await page.locator('#orderCheck').click(); break; } // the lines start mixed up
      for (let pos = 0; pos < it.lines.length; pos++) { // tap a line, then the one it swaps with
        const cur = Number(await page.locator('#convoList .orow').nth(pos).locator('.oline').getAttribute('data-id'));
        if (cur !== pos) { await page.locator(`#convoList .oline[data-id="${cur}"]`).click({ position: { x: 40, y: 15 } }); await page.locator(`#convoList .oline[data-id="${pos}"]`).click({ position: { x: 40, y: 15 } }); }
      }
      await page.locator('#orderCheck').click(); break;
      break;
    case 'capital-letters': {
      const words = it.sentence.trim().split(/\s+/);
      if (wrong) { const w = words.find((x) => !/^[A-Z]/.test(x)); await page.locator('.words .word', { hasText: new RegExp('^' + reEsc(w.replace(/[.!?]$/, '').toLowerCase()) + '$') }).first().click(); break; }
      for (const w of words) if (/^[A-Z]/.test(w)) await page.locator('.words .word:not(.right)', { hasText: new RegExp('^' + reEsc(w.replace(/[.!?]$/, '').toLowerCase()) + '$') }).first().click();
      for (const w of words) if (/[.!?]$/.test(w)) await page.locator('.words .word', { hasText: new RegExp('^' + reEsc(w.replace(/[.!?]$/, '')) + '$', 'i') }).last().click();
      break;
    }
    default: throw new Error('the robot cannot play game type ' + q.type);
  }
}
const rightAnswerText = (q) => {
  const it = q.item;
  if (q.type === 'word-order') return it.sentence;
  if (q.type === 'spell-it') return it.word;
  if (q.type === 'capital-letters') return it.sentence;
  if (q.type === 'conversation-order') return it.lines.map((l) => l.text || l).join(' / ');
  if (typeof it.answer === 'boolean') return it.answer ? 'Yes / True' : 'No / False';
  return String(it.answer);
};

/* Remember where everything the learner can see is, so a later look can tell what moved. The lines of the
   ordering game are left out: the learner moves those on purpose. */
const remember = (page) => page.evaluate(() => {
  window.__seen = Array.from(document.querySelectorAll('.qcontent *, .qbar')).filter((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== 'hidden' && (e.children.length === 0 || e.matches('button, img')) && !e.closest('.olist'))
    .map((e) => ({ e, top: e.getBoundingClientRect().top + window.scrollY }));
  window.__scroll = window.scrollY;
});
const moved = (page) => page.evaluate(() => {
  let max = 0, what = '';
  for (const s of window.__seen) if (s.e.isConnected && s.e.getBoundingClientRect().height > 0) {
    const d = Math.abs(s.e.getBoundingClientRect().top + window.scrollY - s.top);
    if (d > max) { max = d; what = (s.e.textContent || '').trim().slice(0, 30) || s.e.className || s.e.tagName.toLowerCase(); }
  }
  return { shift: Math.round(max), scrolled: Math.round(Math.abs(window.scrollY - window.__scroll)), what };
});
const shot = async (page) => 'data:image/jpeg;base64,' + (await page.screenshot({ type: 'jpeg', quality: 60 })).toString('base64');
const settle = (page) => page.evaluate(() => Promise.all(Array.from(document.images).map((i) => i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));

const browser = await chromium.launch();
const results = []; let failed = 0;
for (let si = 0; si < unit.sections.length; si++) {
  const sec = unit.sections[si];
  const n = sec.activities.reduce((s, a) => s + a.items.length, 0);
  if (!n) continue;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => { window.goatcounter = { count() {} }; });
  const page = await ctx.newPage();
  await page.route('**/*', (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
  await page.route(`**/units/${unitId}/unit.json`, async (route) => { const r = await route.fetch(); const j = await r.json(); j.sections.forEach((s) => { delete s.release; }); await route.fulfill({ response: r, json: j }); });
  await page.goto(base + '?unit=' + unitId);
  await page.locator(`.section-row[data-section="${sec.id}"]`).click();
  for (let i = 0; i < n; i++) {
    const q = await page.evaluate(() => { const r = window.LITS.run; const x = r.qs[r.idx]; return { type: x.type, item: x.item, idx: r.idx, act: r.section.activities.indexOf(x.activity), title: x.activity.title }; });
    const row = { section: sec, q, n: i + 1, of: n };
    try {
      await page.locator('.qcontent').waitFor();
      // a game's comic: page through its frames to Start
      for (let k = 0; k < 30 && await page.locator('.comic-img').count() && !(await page.locator('.btn[data-key="start"]').count()); k++) await page.locator('.story-nav .btn[data-key="next"]').click();
      // a game's instruction screen, then its Watch screen if it has one
      for (let k = 0; k < 2 && await page.locator('.btn[data-key="start"]').count(); k++) await page.locator('.btn[data-key="start"]').click();
      await settle(page);
      row.fits = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1);
      row.start = await shot(page);
      await remember(page);
      await answer(page, q, true);
      if (q.type === 'story-question') { await page.locator('#lookBtn').click(); await page.locator('.look .btn.listen').click(); } // Listen and read, then Listen, before Try again
      await page.locator('.btn[data-key="tryAgain"]').waitFor({ timeout: 3000 });
      row.afterWrong = await moved(page); row.wrong = await shot(page);
      await page.locator('.btn[data-key="tryAgain"]').click();
      await answer(page, q, false);
      await page.locator('.btn[data-key="next"]').waitFor({ timeout: 3000 });
      row.afterRight = await moved(page); row.right = await shot(page);
      row.score = await page.evaluate(() => window.LITS.run.pending);
      await page.locator('.btn[data-key="next"]').click();
      if (await page.locator('.sum-q').count()) await page.locator('.btn[data-key="next"]').click(); // a game's summary screen
    } catch (err) { row.error = String(err.message || err).split('\n')[0]; failed++; results.push(row); console.log(`  FAIL ${sec.id} question ${i + 1}: ${row.error}`); break; }
    results.push(row);
  }
  await ctx.close();
  console.log(`  played ${sec.title}: ${n} questions`);
}
await browser.close(); server.close();

/* ---- the sheet ---- */
const yn = (ok, yes, no) => `<li class="${ok ? 'ok' : 'look'}">${ok ? yes : no}</li>`;
let html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Preview: ${esc(unit.title)}</title><style>
body{font:16px/1.45 system-ui,sans-serif;margin:0;padding:16px;color:#1b1b1b;background:#f4f4f1}
h1{font-size:24px;margin:0 0 4px} h2{font-size:20px;margin:32px 0 8px;padding-top:12px;border-top:2px solid #999}
h3{font-size:17px;margin:20px 0 6px} .lead{max-width:760px} .game{background:#fff;border:1px solid #ccc;border-radius:8px;padding:12px 14px;max-width:760px}
.game p{margin:4px 0} .q{background:#fff;border:1px solid #ccc;border-radius:8px;padding:12px;margin:10px 0;display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}
.shots{display:flex;gap:8px;flex-wrap:wrap} figure{margin:0} figure img{width:200px;border:1px solid #888;border-radius:6px;display:block}
figcaption{font-size:13px;color:#555;text-align:center} .facts{flex:1 1 220px;min-width:220px} .facts ul{margin:6px 0;padding-left:18px}
.ok{color:#1d6b2f} .look{color:#a13a00;font-weight:600} .ask{color:#7a4b00} .src{font-size:13px;color:#555} table{border-collapse:collapse} td,th{border:1px solid #bbb;padding:4px 8px;text-align:left}
</style></head><body><h1>Preview: ${esc(unit.title)}</h1>
<p class="lead">A robot played all ${results.length} questions at phone size (${W} x ${H}). Each question shows three pictures: as the learner first sees it, after one wrong answer, and after the right answer. Orange lines are things to look at.</p>
<p class="lead">In every game: ${esc(design.every_game)}</p>`;
const look = results.filter((r) => r.error || !r.fits || (r.afterWrong && (r.afterWrong.shift > 1 || r.afterWrong.scrolled > 1)) || (r.afterRight && (r.afterRight.shift > 1 || r.afterRight.scrolled > 1)));
html += `<h2>Summary</h2><table><tr><th>Questions played</th><td>${results.length}</td></tr><tr><th>Could not be played</th><td>${failed}</td></tr><tr><th>Questions with something to look at</th><td>${look.length}</td></tr></table>`;
if (design.notes.length) html += '<p><b>Notes from the checks</b></p><ul>' + design.notes.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>';
let lastSec = null, lastAct = null;
for (const r of results) {
  if (r.section.id !== lastSec) { html += `<h2>${esc(r.section.title)}</h2>`; lastSec = r.section.id; lastAct = null; }
  if (r.q.act !== lastAct) {
    lastAct = r.q.act;
    const g = design.games.find((x) => x.section === r.section.id && x.activity === r.q.act);
    html += `<h3>${esc(r.q.title)}</h3>`;
    if (g) html += `<div class="game"><p><b>${esc(g.game)}</b> (${esc(g.status)})</p><p><b>What the learner does:</b> ${esc(g.does)}</p><p><b>How they work it out:</b> ${esc(g.works)}</p><p><b>Supports:</b> ${g.supports.length ? esc(g.supports.join(', ')) : 'none (text only)'}</p>${g.why ? `<p><b>Why:</b> ${esc(g.why)}</p>` : ''}${g.questions.map((x) => `<p class="ask"><b>Question for you:</b> ${esc(x)}</p>`).join('')}<p class="src">${esc(g.source)}</p></div>`;
  }
  html += `<div class="q"><div class="shots">` + [['start', 'First look'], ['wrong', 'After a wrong answer'], ['right', 'After the right answer']].map(([k, c]) => r[k] ? `<figure><img src="${r[k]}" alt=""><figcaption>${c}</figcaption></figure>` : '').join('') + `</div><div class="facts"><b>Question ${r.n} of ${r.of}</b><br>Right answer: <b>${esc(rightAnswerText(r.q))}</b><ul>`;
  if (r.error) html += `<li class="look">The robot could not play this question: ${esc(r.error)}</li>`;
  else {
    html += yn(r.fits, 'Fits the screen without scrolling', 'Does not fit the screen: the learner must scroll');
    html += yn(r.afterWrong.shift <= 1 && r.afterWrong.scrolled <= 1, 'Nothing moved after a wrong answer', `After a wrong answer the screen moved: "${esc(r.afterWrong.what)}" shifted ${r.afterWrong.shift}px, scroll ${r.afterWrong.scrolled}px`);
    html += yn(r.afterRight.shift <= 1 && r.afterRight.scrolled <= 1, 'Nothing moved after the right answer', `After the right answer the screen moved: "${esc(r.afterRight.what)}" shifted ${r.afterRight.shift}px, scroll ${r.afterRight.scrolled}px`);
    html += yn(r.score === 3, 'Scored 3 points after one wrong answer, as expected', `Scored ${r.score} after one wrong answer (expected 3)`);
  }
  html += '</ul></div></div>';
}
if (design.dropped.length) html += '<h2>Not made into games</h2><ul>' + design.dropped.map((d) => `<li><b>${esc(d.name)}:</b> ${esc(d.why)}</li>`).join('') + '</ul>';
html += '</body></html>';
fs.writeFileSync(path.join(outDir, 'preview.html'), html);
console.log(`Preview sheet: pipeline/out/${unitId}/preview.html (${results.length} questions, ${failed} could not be played, ${look.length} to look at)`);
process.exit(failed ? 1 : 0);
