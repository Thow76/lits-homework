/* Onboarding (Andrew, 2026-12-09): what a learner sees before a unit.
     1. language: choose the language for help and button labels. No flags: each language shows its own
        name in its own script, the first letter of that name and a speaker. English is the default, so
        it is not in the list; "English only" carries on without a second language.
     2. walk: a show-and-tell walkthrough. Each step is a small moving demo with a pointing hand, one
        sentence in the learner's language (English under it) and a recording of that sentence.
     3. units: the list of units to choose from.
   Text and recordings: onboarding/onboarding.json and onboarding/<lang>-name.mp3, <lang>-1.mp3 ...
   The three game pictures (onboarding/shot-*.jpg) are screenshots of the Shopping Vocabulary game.
   app.js calls ONBOARD.language / walk / units; everything this file needs comes in through api. */
(function () {
  'use strict';
  const BASE = 'onboarding/';
  const esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const ic = (name) => (window.ICONS && window.ICONS[name]) || '';
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  const dirOf = (api, code) => (api.strings[code] && api.strings[code].dir) || 'ltr';
  const hasAudio = (api, code) => !!code && (api.data.audio || []).indexOf(code) !== -1;

  /* ---------- 1. language ---------- */
  function language(api) {
    api.setTop('Literacies Plus', false, null);
    api.root.innerHTML = '';
    const wrap = el('div', 'ob');
    wrap.appendChild(el('div', 'ob-lang-head', ic('conversation') + '<p lang="en">' + esc(api.t('chooseLanguage')) + '</p>'));
    const langs = (api.data.languages || []).filter((c) => api.strings[c]);
    const list = el('div', 'ob-langs' + (langs.length > 6 ? ' many' : ''));
    const nextWrap = el('div');
    function drawNext() {
      nextWrap.innerHTML = '';
      const n = api.mkBtn('next', 'next', 'good', () => api.next());
      n.id = 'obNext'; n.disabled = !api.lang();
      nextWrap.appendChild(n);
    }
    langs.forEach((c) => {
      const s = api.strings[c];
      const b = el('button', 'ob-lang' + (api.lang() === c ? ' on' : '')); b.type = 'button'; b.lang = c; b.dir = s.dir || 'ltr'; b.dataset.lang = c;
      b.innerHTML = '<span class="ob-tick">' + ic('tick') + '</span><span class="ob-spk">' + ic('listen') + '</span>' +
        '<span class="ob-letter">' + esc(s.letter || s.name.charAt(0)) + '</span><span class="ob-name">' + esc(s.name) + '</span>';
      b.addEventListener('click', () => {
        api.choose(c);
        Array.prototype.forEach.call(list.children, (x) => x.classList.toggle('on', x === b));
        if (hasAudio(api, c)) api.play(BASE + c + '-name.mp3', b.querySelector('.ob-spk'));
        drawNext();
      });
      list.appendChild(b);
    });
    wrap.appendChild(list);
    drawNext();
    wrap.appendChild(nextWrap);
    const only = el('button', 'btn ghost ob-only', esc(api.t('englishOnly'))); only.type = 'button'; only.id = 'obEnglish'; only.lang = 'en';
    only.addEventListener('click', () => { api.choose(null); api.next(); });
    wrap.appendChild(only);
    api.root.appendChild(wrap);
    window.scrollTo(0, 0);
  }

  /* ---------- 2. walkthrough ---------- */
  const HAND = '<span class="ob-hand">' + ic('handPoint') + '</span>';
  /* The unit page in miniature, built from the real unit. Steps 2, 3 and 7 all show it. */
  function menu(api) {
    const u = api.unit; const secs = (u.sections || []);
    const pick = secs.length <= 4 ? secs.map((_, i) => i) : [0, 1, 2, 3].map((k) => Math.round(k * (secs.length - 1) / 3));
    let h = '<div class="ob-mm"><div class="ob-mm-head"><b>' + esc(u.title || '') + '</b></div><p class="ob-mm-lab">' + esc(api.t('classReview')) + '</p>';
    if (u.story) h += '<div class="ob-mm-row free" data-ob="story">' + ic('listen') + '<span class="g">' + esc(u.story.title || 'The story') + '</span></div>';
    secs.forEach((s, i) => {
      const k = pick.indexOf(i);
      h += '<div class="ob-mm-row"' + (k >= 0 ? ' data-ob="s' + (k + 1) + '"' : '') + '><span class="num">' + (i + 1) + '.</span><span class="g">' + esc(s.title) + '</span>' +
        (k >= 0 ? '<span class="ob-m-tick t' + (k + 1) + '">' + ic('tick') + '</span>' : '') + '</div>';
    });
    if (u.words || u.sounds) h += '<p class="ob-mm-lab">' + esc(api.t('practice')) + '</p>';
    if (u.words) h += '<div class="ob-mm-row free" data-ob="words">' + ic('cards') + '<span class="g">' + esc(u.words.title || 'My words') + '</span></div>';
    if (u.sounds) h += '<div class="ob-mm-row free" data-ob="sounds">' + ic('ear') + '<span class="g">' + esc(u.sounds.title || 'Sounds') + '</span></div>';
    return h + '</div>';
  }
  const shot = (name, extra) => '<div class="ob-shot"><img src="' + BASE + name + '" alt="">' + (extra || '') + HAND + '</div>';
  const STEPS = [
    { cls: 'd-unit', html: (api) => HAND + api.index.units.map((u, i) => '<div class="ob-m-row' + (i === 0 ? ' r1' : '') + '"' + (i === 0 ? ' data-ob="unit"' : '') + '>' +
        (u.image ? '<img src="units/' + esc(u.id) + '/' + esc(u.image) + '" alt="">' : '') + '<span class="g">' + esc(u.title) + '</span></div>').join('') },
    { cls: 'd-story', html: (api) => {
      const pg = api.unit.story && api.unit.story.pages && api.unit.story.pages[0];
      return HAND + menu(api) + (pg ? '<div class="ob-mstory">' + (pg.image ? '<img class="ob-m-pic" src="' + esc(api.asset(pg.image)) + '" alt="">' : '') +
        '<p class="ob-m-sent">' + esc(pg.text) + '</p><div class="ob-m-listen" data-ob="listen">' + ic('listen') + esc(api.t('listen')) + '</div></div>' : '');
    } },
    { cls: 'd-sections', html: (api) => HAND + menu(api) },
    { cls: 'd-answer shot', html: () => shot('shot-answer.jpg') },
    { cls: 'd-right shot', html: () => shot('shot-right.jpg', '<span class="ob-ring"></span>') },
    { cls: 'd-wrong shot', html: () => shot('shot-wrong.jpg') },
    { cls: 'd-practice', html: (api) => HAND + menu(api) },
    { cls: 'd-points', html: (api) => '<div class="ob-m-card"><p class="ob-m-sent left">' + esc(api.unit.title || '') + '</p><div class="ob-m-bar"><span></span></div></div>' +
        (api.unit.sections || []).slice(0, 2).map((s, i) => '<div class="ob-m-row small"><span class="num">' + (i + 1) + '.</span><span class="g">' + esc(s.title) + '</span><span class="ob-m-tick t' + (i + 1) + '">' + ic('tick') + '</span></div>').join('') }
  ];
  /* Where the hand goes: the middle of each marked row, as CSS variables the keyframes read. */
  function aim(demo) {
    const box = demo.getBoundingClientRect();
    Array.prototype.forEach.call(demo.querySelectorAll('[data-ob]'), (e) => {
      const r = e.getBoundingClientRect();
      if (!r.height) return;
      demo.style.setProperty('--y-' + e.dataset.ob, Math.round(r.top - box.top + r.height / 2 - 6) + 'px');
      demo.style.setProperty('--x-' + e.dataset.ob, Math.round(r.left - box.left + r.width * 0.62 - 24) + 'px');
    });
  }
  function walk(api, i) {
    const code = api.lang(); const steps = api.data.steps; const en = steps.en; const own = code && steps[code];
    const n = Math.min(STEPS.length, en.length); const last = i === n - 1;
    const skip = el('button', 'iconbtn ob-skip'); skip.type = 'button'; skip.id = 'obSkip';
    skip.appendChild(el('span', null, esc(api.t('skip'))));
    const sk2 = code && api.strings[code] && api.strings[code].skip; if (sk2) { const s = el('span', null, esc(sk2)); s.lang = code; skip.appendChild(s); }
    skip.addEventListener('click', () => api.done());
    api.setTop(api.t('howItWorks'), false, skip);
    api.root.innerHTML = '';
    const wrap = el('div', 'ob');
    const card = el('div', 'card ob-walk'); card.dataset.step = String(i + 1);
    const dots = el('div', 'ob-dots'); for (let k = 0; k < n; k++) dots.appendChild(el('i', k === i ? 'on' : '')); card.appendChild(dots);
    const demo = el('div', 'ob-demo ' + STEPS[i].cls, STEPS[i].html(api)); demo.setAttribute('aria-hidden', 'true');
    card.appendChild(demo);
    const cap = el('p', 'ob-cap', esc(own ? own[i] : en[i])); cap.id = 'obCap';
    if (own) { cap.lang = code; cap.dir = dirOf(api, code); } else { cap.lang = 'en'; cap.dir = 'ltr'; }
    card.appendChild(cap);
    if (own) { const e2 = el('p', 'ob-cap-en', esc(en[i])); e2.lang = 'en'; e2.dir = 'ltr'; card.appendChild(e2); }
    let listen = null;
    if (hasAudio(api, code)) {
      const src = BASE + code + '-' + (i + 1) + '.mp3';
      listen = api.mkBtn('listen', 'listen', 'listen', function () { api.play(src, this); });
      listen.id = 'obListen';
      card.appendChild(listen);
    }
    wrap.appendChild(card);
    const row = el('div', 'row2 ob-nav');
    const back = api.mkBtn('back', null, 'secondary', () => (i === 0 ? api.back() : api.step(i - 1))); back.id = 'obBack';
    const next = last ? api.mkBtn('start', 'next', 'good', () => api.done()) : api.mkBtn('next', 'next', '', () => api.step(i + 1));
    next.id = 'obNext';
    row.appendChild(back); row.appendChild(next);
    wrap.appendChild(row);
    api.root.appendChild(wrap);
    aim(demo);
    Array.prototype.forEach.call(demo.querySelectorAll('img'), (im) => { if (!im.complete) im.addEventListener('load', () => aim(demo)); });
    window.scrollTo(0, 0);
    if (listen) api.play(BASE + code + '-' + (i + 1) + '.mp3', listen); // each step reads its sentence as it opens
  }

  /* ---------- 3. choose a unit ---------- */
  function units(api) {
    const code = api.lang();
    const right = el('div', 'ob-top');
    const show = el('button', 'iconbtn'); show.type = 'button'; show.id = 'obShowMe';
    show.innerHTML = ic('hand') + '<span>' + esc(api.t('showMe')) + '</span>';
    show.addEventListener('click', () => api.step(0));
    const lang = el('button', 'iconbtn'); lang.type = 'button'; lang.id = 'obLang'; lang.setAttribute('aria-label', api.t('chooseLanguage'));
    lang.innerHTML = code && api.strings[code] ? '<span class="ob-badge" lang="' + code + '">' + esc(api.strings[code].letter || '') + '</span>' : ic('conversation');
    lang.addEventListener('click', () => api.back());
    right.appendChild(show); right.appendChild(lang);
    api.setTop('Literacies Plus', false, right);
    api.root.innerHTML = '';
    const wrap = el('div', 'ob');
    const head = el('p', 'group-label'); head.id = 'obChoose';
    head.appendChild(el('span', 'en', esc(api.t('chooseUnit'))));
    const h2 = code && api.strings[code] && api.strings[code].chooseUnit; if (h2) { const s = el('span', 'l2', esc(h2)); s.lang = code; head.appendChild(s); }
    wrap.appendChild(head);
    api.index.units.forEach((u) => {
      const b = el('button', 'ob-unit'); b.type = 'button'; b.dataset.unit = u.id;
      const tot = api.totals(u.id);
      const name2 = code && u.l2 && u.l2[code];
      b.innerHTML = (u.image ? '<img src="units/' + esc(u.id) + '/' + esc(u.image) + '" alt="">' : '') +
        '<span class="ob-info"><span class="ob-ut" lang="en">' + esc(u.title) + '</span>' +
        (name2 ? '<span class="ob-ua" lang="' + code + '">' + esc(name2) + '</span>' : '') +
        (tot ? '<span class="ob-sc">' + tot.total + ' / ' + tot.max + '</span><span class="bar"><span style="width:' + (tot.max ? Math.round(100 * tot.total / tot.max) : 0) + '%"></span></span>' : '') + '</span>';
      b.addEventListener('click', () => api.open(u.id));
      wrap.appendChild(b);
    });
    api.root.appendChild(wrap);
    window.scrollTo(0, 0);
  }

  window.ONBOARD = { language, walk, units, steps: STEPS.length };
})();
