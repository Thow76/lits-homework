/* Literacies Plus homework — engine.
   Loads units/index.json and the current unit, shows the home screen, runs sections,
   scores questions (5 / 3 / 1 / 0), keeps best scores in localStorage, locks sections by date,
   and sends three anonymous GoatCounter events. Activity renderers live in activities.js. */
(function () {
  'use strict';

  const $app = document.getElementById('app');
  const $title = document.getElementById('title');
  const $homeBtn = document.getElementById('homeBtn');
  const $topRight = document.getElementById('topbarRight');

  const SCORES = [5, 3, 1]; // right first time, second, third
  const MAX_PER_Q = 5;
  const MAX_WRONG = 3;

  const state = {
    strings: null, lang: 'en', lang2: null,
    own: null, // the learner's own language for help text (chosen once, or the phone's language)
    index: null, unit: null, unitBase: '',
    single: false, // opened with ?unit=<id>: that unit only, no onboarding and no unit list
    onb: null, // onboarding/onboarding.json
    units: {}, // unit.json files already fetched, by id
    view: null
  };

  /* ---------- helpers ---------- */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(name) {
    const s = el('span');
    s.innerHTML = (window.ICONS && window.ICONS[name]) || '';
    return s.firstElementChild || s;
  }
  function shuffle(a) {
    const r = a.slice();
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
    return r;
  }
  function t(key) { return (state.strings && state.strings.en && state.strings.en[key]) || key; }
  function t2(key) {
    if (!state.lang2) return null;
    const v = state.strings[state.lang2] && state.strings[state.lang2][key];
    return v && v !== t(key) ? v : null;
  }
  /** Interface button: icon + English word + translated word under it. */
  function mkBtn(key, iconName, cls, onClick) {
    const b = el('button', 'btn' + (cls ? ' ' + cls : ''));
    b.type = 'button';
    if (iconName) b.appendChild(svg(iconName));
    b.appendChild(el('span', 'l1', t(key)));
    const l2 = t2(key);
    if (l2) { const s = el('span', 'l2', l2); s.lang = state.lang2; b.appendChild(s); }
    if (onClick) b.addEventListener('click', onClick);
    b.dataset.key = key;
    return b;
  }
  function contentBox(tag, cls) {
    // Learning content: always English, LTR, never auto-translated.
    const c = el(tag || 'div', 'content' + (cls ? ' ' + cls : ''));
    c.setAttribute('lang', 'en'); c.setAttribute('translate', 'no'); c.dir = 'ltr';
    return c;
  }
  function todayLondon() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
    catch (_) { return new Date().toISOString().slice(0, 10); }
  }
  function isOpen(section) { return !section.release || todayLondon() >= String(section.release).slice(0, 10); }
  function assetUrl(name) { return /^(https?:)?\//.test(name) ? name : state.unitBase + name; }

  /* ---------- storage (localStorage only; nothing leaves the phone) ---------- */
  const store = {
    key(sectionId) { return 'lits.' + state.unit.id + '.' + sectionId; },
    get(sectionId) { try { return JSON.parse(localStorage.getItem(this.key(sectionId))) || {}; } catch (_) { return {}; } },
    set(sectionId, data) { try { localStorage.setItem(this.key(sectionId), JSON.stringify(data)); } catch (_) { /* storage full or disabled */ } },
    flag(name) { try { return localStorage.getItem('lits.' + state.unit.id + '.' + name) === '1'; } catch (_) { return false; } },
    setFlag(name) { try { localStorage.setItem('lits.' + state.unit.id + '.' + name, '1'); } catch (_) { /* ignore */ } }
  };

  /* ---------- the learner's own language ----------
     Used only where a game asks for it: the instruction before a game, help after a wrong answer and
     the summary at the end (Andrew, 2026-12-03). It never replaces the English. */
  function setOwn(code) {
    state.own = code;
    try { localStorage.setItem('lits.lang', code); } catch (_) { /* ignore */ }
  }
  function ownSpan(tag, cls, text) {
    const e = el(tag, 'own' + (cls ? ' ' + cls : ''), text);
    e.lang = state.own; e.dir = (state.strings[state.own] && state.strings[state.own].dir) || 'ltr';
    return e;
  }
  function ownText(key) { return (state.own && state.strings[state.own] && state.strings[state.own][key]) || null; }

  /* ---------- anonymous counting (GoatCounter) ---------- */
  function count(name) {
    let tries = 0;
    (function attempt() {
      if (window.goatcounter && typeof window.goatcounter.count === 'function') {
        try { window.goatcounter.count({ path: name, title: name, event: true }); } catch (_) { /* ignore */ }
      } else if (tries++ < 20) setTimeout(attempt, 500);
    })();
  }

  /* ---------- audio ---------- */
  const player = new Audio();
  let playingBtn = null;
  let queue = [];
  player.addEventListener('ended', () => {
    if (queue.length) { const n = queue.shift(); try { player.src = assetUrl(n); const p = player.play(); if (p && p.catch) p.catch(() => stopAudio()); } catch (_) { stopAudio(); } return; }
    if (playingBtn) playingBtn.classList.remove('playing'); playingBtn = null;
  });
  function stopAudio() {
    queue = [];
    try { player.pause(); } catch (_) { /* no audio */ }
    if (playingBtn) playingBtn.classList.remove('playing'); playingBtn = null;
  }
  /* Play several recordings one after another (the whole story). */
  function playAll(names, btn) {
    if (!names.length) return;
    playAudio(names[0], btn);
    queue = names.slice(1);
  }
  function playAudio(name, btn) { playUrl(assetUrl(name), btn); }
  /* Play a file that is not inside a unit folder (the onboarding recordings). */
  function playUrl(url, btn) {
    try {
      queue = [];
      player.pause();
      player.src = url;
      if (playingBtn) playingBtn.classList.remove('playing');
      playingBtn = btn || null;
      if (btn) btn.classList.add('playing');
      const p = player.play();
      if (p && p.catch) p.catch(() => { if (btn) btn.classList.remove('playing'); });
    } catch (_) { /* no audio */ }
  }
  function listenButton(name, small) {
    if (small) {
      const b = el('button', 'minilisten'); b.type = 'button'; b.setAttribute('aria-label', t('listen'));
      b.appendChild(svg('listen'));
      b.addEventListener('click', (e) => { e.stopPropagation(); playAudio(name, b); });
      return b;
    }
    return mkBtn('listen', 'listen', 'listen', function () { playAudio(name, this); });
  }

  /* ---------- questions of a section ---------- */
  function questionsOf(section) {
    const qs = [];
    (section.activities || []).forEach((act) => {
      const items = Array.isArray(act.items) ? act.items : [act];
      items.forEach((item) => qs.push({ type: act.type, activity: act, item: item }));
    });
    return qs;
  }
  function sectionMax(section) { return questionsOf(section).length * MAX_PER_Q; }
  function sectionBest(section) { const d = store.get(section.id); return d.best || 0; }
  function sectionFinished(section) { return !!store.get(section.id).finished; }

  /* ---------- top bar ---------- */
  function setTop(title, showHome, rightEl) {
    $title.textContent = title;
    $homeBtn.hidden = !showHome;
    $topRight.innerHTML = '';
    if (rightEl) $topRight.appendChild(rightEl);
  }
  $homeBtn.innerHTML = '';
  $homeBtn.appendChild(svg('home'));
  // From inside a unit, Home is the unit page. From the unit page, it is the list of units.
  $homeBtn.addEventListener('click', () => { if (state.view === 'home' && !state.single) showUnits(); else showHome(); });

  /* ---------- home screen ---------- */
  function showHome() {
    state.view = 'home';
    stopAudio();
    const unit = state.unit;
    setTop(unit.title || 'Homework', !state.single, null);
    $app.innerHTML = '';

    const open = unit.sections.filter(isOpen);
    const total = open.reduce((s, sec) => s + sectionBest(sec), 0);
    const max = open.reduce((s, sec) => s + sectionMax(sec), 0);

    const head = el('div', 'card');
    const h = contentBox('h2', 'unit-title'); h.textContent = unit.title || '';
    head.appendChild(h);
    const tot = el('p', 'total', total + ' / ' + max); tot.id = 'unitTotal';
    head.appendChild(tot);
    const bar = el('div', 'bar'); const fill = el('span'); fill.style.width = (max ? Math.round(100 * total / max) : 0) + '%'; bar.appendChild(fill);
    head.appendChild(bar);
    $app.appendChild(head);

    /* Two labels split the page: the story and the sections revise the class; My words and Sounds
       are extra practice (Andrew, 2026-12-09). English first, the phone's language after it. */
    const groupLabel = (key) => {
      const p = el('p', 'group-label'); p.dataset.group = key;
      const en = el('span', 'en', t(key)); en.lang = 'en'; p.appendChild(en);
      const l2 = t2(key);
      if (l2) { const s = el('span', 'l2', l2); s.lang = state.lang2; p.appendChild(s); }
      return p;
    };
    $app.appendChild(groupLabel('classReview'));

    if (unit.story && Array.isArray(unit.story.pages) && unit.story.pages.length) {
      // The story is freestanding: always open, no number, no score (Andrew, 2026-12-03).
      const row = el('button', 'story-row'); row.type = 'button'; row.dataset.section = 'story';
      row.appendChild(svg('listen'));
      const name = contentBox('span', 'name'); name.textContent = unit.story.title || 'The story'; row.appendChild(name);
      row.addEventListener('click', () => showStory('pictures', 0));
      $app.appendChild(row);
    }

    const list = el('ul', 'sections');
    unit.sections.forEach((sec, i) => {
      const li = el('li');
      const row = el('button', 'section-row'); row.type = 'button'; row.dataset.section = sec.id;
      row.appendChild(el('span', 'num', String(i + 1) + '.'));
      const name = contentBox('span', 'name'); name.textContent = sec.title; row.appendChild(name);
      const status = el('span', 'status');
      if (isOpen(sec)) {
        if (sectionFinished(sec)) { const tk = svg('tick'); tk.classList.add('tick'); status.appendChild(tk); }
        status.appendChild(el('span', 'score', sectionBest(sec) + ' / ' + sectionMax(sec)));
        row.addEventListener('click', () => openSection(sec));
      } else {
        row.classList.add('locked'); row.disabled = true;
        status.appendChild(svg('lock'));
        row.setAttribute('aria-label', sec.title + ' (' + t('locked') + ')');
      }
      row.appendChild(status);
      li.appendChild(row); list.appendChild(li);
    });
    $app.appendChild(list);

    const hasWords = window.WORDS && unit.words && Array.isArray(unit.words.sets) && unit.words.sets.length;
    const hasSounds = window.SOUNDS && unit.sounds && Array.isArray(unit.sounds.contrasts) && unit.sounds.contrasts.length;
    if (hasWords || hasSounds) $app.appendChild(groupLabel('practice'));

    if (window.WORDS && unit.words && Array.isArray(unit.words.sets) && unit.words.sets.length) {
      // My words is freestanding like the story: always open, no number, no score (Andrew, 2026-12-08).
      const row = el('button', 'words-row'); row.type = 'button'; row.dataset.section = 'words';
      row.appendChild(svg('cards'));
      const name = contentBox('span', 'name'); name.textContent = unit.words.title || 'My words'; row.appendChild(name);
      row.addEventListener('click', () => showWords());
      $app.appendChild(row);
    }

    if (window.SOUNDS && unit.sounds && Array.isArray(unit.sounds.contrasts) && unit.sounds.contrasts.length) {
      // Sounds is freestanding like My words: always open, no number, no score (Andrew, 2026-12-08).
      const row = el('button', 'sounds-row'); row.type = 'button'; row.dataset.section = 'sounds';
      row.appendChild(svg('ear'));
      const name = contentBox('span', 'name'); name.textContent = unit.sounds.title || 'Sounds'; row.appendChild(name);
      row.addEventListener('click', () => showSounds());
      $app.appendChild(row);
    }

    const note = el('p', 'note'); note.id = 'countingNote';
    const en = el('span', 'en', t('countingNote')); en.lang = 'en'; note.appendChild(en);
    const n2 = t2('countingNote');
    if (n2) { note.appendChild(el('br')); const s = el('span', null, n2); s.lang = state.lang2; note.appendChild(s); }
    $app.appendChild(note);
    window.scrollTo(0, 0);
  }

  /* ---------- My words (freestanding, no score): js/words.js draws it ---------- */
  function showWords() {
    state.view = 'words';
    stopAudio();
    window.WORDS.open({
      root: $app, words: state.unit.words, strings: state.strings, own: state.own,
      t, shuffle, setTop, asset: assetUrl, play: playAudio, stop: stopAudio,
      load: () => store.get('words'), save: (d) => store.set('words', d)
    });
  }

  /* ---------- Sounds (freestanding, no score): js/sounds.js draws it ---------- */
  function showSounds() {
    state.view = 'sounds';
    stopAudio();
    window.SOUNDS.open({
      root: $app, sounds: state.unit.sounds,
      t, shuffle, setTop, asset: assetUrl, stop: stopAudio,
      load: () => store.get('sounds'), save: (d) => store.set('sounds', d)
    });
  }

  /* ---------- the story (freestanding, no score) ----------
     Two views. Pictures: one sentence at a time with its picture, Listen, Back and Next.
     Text: every sentence with its own small listen button, and one button for the whole story. */
  function showStory(view, page) {
    const story = state.unit.story; const pages = story.pages;
    state.view = 'story';
    stopAudio();
    setTop(story.title || 'The story', true, null);
    $app.innerHTML = '';
    const card = el('div', 'card story-card');
    const tabs = el('div', 'tabs');
    [['pictures', 'pictures'], ['text', 'text']].forEach(([v, key]) => {
      const b = mkBtn(key, null, 'tab' + (v === view ? ' on' : ''), () => { if (v !== view) showStory(v, page); });
      b.setAttribute('aria-pressed', v === view ? 'true' : 'false'); b.dataset.view = v;
      tabs.appendChild(b);
    });
    card.appendChild(tabs);
    const content = contentBox('div', 'story-content');
    card.appendChild(content);
    if (view === 'text') {
      pages.forEach((pg) => {
        const r = el('div', 'story-line');
        if (pg.audio) r.appendChild(listenButton(pg.audio, true));
        r.appendChild(el('span', 'story-text', pg.text));
        content.appendChild(r);
      });
      const all = pages.map((pg) => pg.audio).filter(Boolean);
      if (all.length) { const b = mkBtn('listen', 'listen', 'listen', function () { playAll(all, this); }); b.id = 'storyAll'; card.appendChild(b); }
    } else {
      const pg = pages[page];
      content.appendChild(el('p', 'progress-text', (page + 1) + ' / ' + pages.length));
      if (pg.image) { const img = el('img', 'qimg story-img'); img.src = assetUrl(pg.image); img.alt = ''; content.appendChild(img); }
      content.appendChild(el('p', 'q sentence story-sentence', pg.text));
      if (pg.audio) content.appendChild(listenButton(pg.audio));
      const row = el('div', 'row2 story-nav');
      const back = mkBtn('back', null, 'secondary', () => showStory('pictures', page - 1)); back.disabled = page === 0;
      const last = page === pages.length - 1;
      const next = last ? mkBtn('home', 'home', '', () => showHome()) : mkBtn('next', 'next', '', () => showStory('pictures', page + 1));
      row.appendChild(back); row.appendChild(next);
      card.appendChild(row);
    }
    $app.appendChild(card);
    window.scrollTo(0, 0);
  }

  /* ---------- section runner ---------- */
  let run = null; // { section, qs, idx, scores[], wrong, qstate }

  /* "Are you sure?" box for Start again. Yes clears the saved answers (best score is kept) and
     reopens the section at question 1. Shown inside `host`; only one box at a time. */
  function askStartAgain(section, host) {
    if (host.querySelector('.confirm')) return;
    const c = el('div', 'confirm');
    const p = el('p', null, t('areYouSure')); const a2 = t2('areYouSure');
    if (a2) { p.appendChild(el('br')); const s = el('span', null, a2); s.lang = state.lang2; p.appendChild(s); }
    c.appendChild(p);
    const row = el('div', 'row2');
    row.appendChild(mkBtn('yes', null, 'bad', () => {
      const dd = store.get(section.id); dd.cur = null; store.set(section.id, dd); // clears answers, keeps best
      openSection(section);
    }));
    row.appendChild(mkBtn('no', null, 'secondary', () => c.remove()));
    c.appendChild(row);
    host.appendChild(c);
    c.scrollIntoView({ block: 'nearest' });
  }

  /* Top-bar Start again button (question screens): restart the section without finishing it. */
  function restartButton(section, hostFn) {
    const b = el('button', 'iconbtn'); b.type = 'button'; b.id = 'restartBtn';
    b.appendChild(svg('startAgain'));
    b.appendChild(el('span', null, t('startAgain')));
    b.setAttribute('aria-label', t('startAgain'));
    b.addEventListener('click', () => askStartAgain(section, hostFn()));
    return b;
  }

  function openSection(section) {
    const qs = questionsOf(section);
    const saved = store.get(section.id);
    const cur = saved.cur && Array.isArray(saved.cur.scores) && saved.cur.scores.length === qs.length ? saved.cur : null;
    run = { section, qs, idx: 0, scores: cur ? cur.scores.slice() : qs.map(() => null), wrong: 0, qstate: 'answering' };
    const firstUnanswered = run.scores.findIndex((s) => s === null);
    if (qs.length === 0 || firstUnanswered === -1) { showFinished(); return; }
    run.idx = firstUnanswered;
    showQuestion();
  }

  function saveRun() {
    const d = store.get(run.section.id);
    d.cur = { scores: run.scores };
    store.set(run.section.id, d);
  }

  /* A game may carry an `intro`: one instruction screen before its first question, and a summary
     after its last. intro: { title, text, rows: [{ word, meaning, image }], l2: { ar: { text, rows: [..] } } } */
  function introCard(title) {
    setTop(run.section.title, true, restartButton(run.section, () => $app.firstElementChild || $app));
    $app.innerHTML = '';
    const card = el('div', 'card');
    const head = contentBox('div', 'act-head'); head.appendChild(el('span', null, title)); card.appendChild(head);
    const content = contentBox('div', 'qcontent intro'); card.appendChild(content);
    const actions = el('div', 'actions'); actions.id = 'actions'; card.appendChild(actions);
    $app.appendChild(card);
    window.scrollTo(0, 0);
    return { content, actions };
  }
  /* A conversation game's intro may be the comic: one frame at a time, its lines under it, each with its
     own small listen button, Listen for the frame, Back and Next; Start after the last frame (Andrew, 2026-12-05).
     intro: { title, comic: [{ image, lines: [{ speaker, text, audio }] }] } */
  function showComic(activity, then, page) {
    state.view = 'intro';
    stopAudio();
    const frames = activity.intro.comic; const fr = frames[page];
    const { content, actions } = introCard(activity.intro.title || 'Listen and read.');
    content.appendChild(el('p', 'progress-text comic-count', (page + 1) + ' / ' + frames.length));
    if (fr.image) { const img = el('img', 'comic-img'); img.src = assetUrl(fr.image); img.alt = ''; content.appendChild(img); }
    const box = el('div', 'comic-lines');
    fr.lines.forEach((l) => {
      const r = el('div', 'story-line');
      if (l.audio) r.appendChild(listenButton(l.audio, true));
      const tx = el('span', 'story-text');
      if (l.speaker) tx.appendChild(el('span', 'speaker', l.speaker + ': '));
      tx.appendChild(document.createTextNode(l.text));
      r.appendChild(tx); box.appendChild(r);
    });
    content.appendChild(box);
    const all = fr.lines.map((l) => l.audio).filter(Boolean);
    if (all.length) actions.appendChild(mkBtn('listen', 'listen', 'listen', function () { playAll(all, this); }));
    const row = el('div', 'row2 story-nav');
    const back = mkBtn('back', null, 'secondary', () => showComic(activity, then, page - 1)); back.disabled = page === 0;
    const last = page === frames.length - 1;
    const next = last ? mkBtn('start', 'next', '', () => { stopAudio(); then(); }) : mkBtn('next', 'next', '', () => showComic(activity, then, page + 1));
    row.appendChild(back); row.appendChild(next);
    actions.appendChild(row);
  }
  /* A game whose type can play itself (def.demo) and that has demo: true shows a Watch screen before its
     first question: that question plays on a loop, a hand making the right move, then Start. A round hand
     button on each question plays it again (Andrew, 2026-12-06: learners could not tell they should drag). */
  function showDemo(q, then) {
    state.view = 'demo';
    stopAudio();
    const def = window.ACTIVITIES[q.type];
    const { content, actions } = introCard(q.activity.title || def.label);
    const tag = el('p', 'progress-text demo-tag'); tag.appendChild(svg('watch')); tag.appendChild(el('span', null, t('watch')));
    content.parentNode.insertBefore(tag, content.parentNode.firstChild);
    let stopped = false;
    actions.appendChild(mkBtn('start', 'next', '', () => { stopped = true; then(); }));
    const stage = el('div', 'demo-stage'); content.appendChild(stage);
    // the right answer goes second, so the hand has somewhere to travel to
    const order = (a) => (a.length > 1 ? [a[1], a[0]].concat(a.slice(2)) : a.slice());
    const makeCtx = () => ({
      item: q.item, activity: q.activity, section: run.section, root: stage,
      story: state.unit.story || null, head: null, actions: el('div'),
      own: () => null, ownText, ownSpan,
      el, svg, shuffle: order, t, t2, mkBtn, asset: assetUrl, contentBox,
      listenButton, autoplay: () => {}, canAnswer: () => false, answer: () => {}, next: () => {}
    });
    def.demo(makeCtx, () => stopped || !stage.isConnected);
  }
  function showIntro(activity, then) {
    if (activity.intro.comic) { showComic(activity, then, 0); return; }
    state.view = 'intro';
    const intro = activity.intro;
    const l2 = state.own && intro.l2 && intro.l2[state.own];
    const { content, actions } = introCard(intro.title || activity.title || '');
    content.appendChild(el('p', 'q intro-text', intro.text));
    if (l2 && l2.text) content.appendChild(ownSpan('p', 'q', l2.text));
    (intro.rows || []).forEach((r, i) => {
      const row = el('div', 'intro-row');
      if (r.image) { const img = el('img'); img.src = assetUrl(r.image); img.alt = ''; row.appendChild(img); }
      const box = el('div', 'intro-words');
      box.appendChild(el('div', 'qword intro-word', r.word));
      box.appendChild(el('div', 'intro-meaning', r.meaning));
      if (l2 && l2.rows && l2.rows[i]) box.appendChild(ownSpan('div', null, l2.rows[i]));
      row.appendChild(box); content.appendChild(row);
    });
    actions.appendChild(mkBtn('start', 'next', '', then));
    if (!state.own && intro.l2) {
      // One button for each language the game has, written in that language (Andrew, 2026-12-03).
      const langs = Object.keys(intro.l2).filter((c) => state.strings[c]);
      if (langs.length) {
        const row = el('div', 'row2 lang-row');
        langs.forEach((c) => {
          const b = el('button', 'btn secondary lang-btn', state.strings[c].name || c); b.type = 'button';
          b.lang = c; b.dir = state.strings[c].dir || 'ltr'; b.dataset.lang = c;
          b.addEventListener('click', () => { setOwn(c); showIntro(activity, then); });
          row.appendChild(b);
        });
        actions.appendChild(row);
      }
    }
  }
  function showSummary(activity, then) {
    state.view = 'summary';
    const intro = activity.intro;
    const l2 = state.own && intro.l2 && intro.l2[state.own];
    const { content, actions } = introCard(intro.summaryTitle || 'Well done');
    (intro.rows || []).forEach((r, i) => {
      const key = String(r.word).replace(/\?$/, '');
      const it = (activity.items || []).find((x) => x.highlight === key);
      if (!it) return;
      const ans = (it.options || []).find((o) => o.text === it.answer) || {};
      const row = el('div', 'intro-row');
      if (ans.image) { const img = el('img'); img.src = assetUrl(ans.image); img.alt = ''; row.appendChild(img); }
      const box = el('div', 'intro-words');
      const q = el('div', 'sum-q'); q.appendChild(el('span', 'qword', key)); q.appendChild(document.createTextNode(String(it.question).slice(key.length)));
      box.appendChild(q);
      box.appendChild(el('div', 'sum-a', it.answer));
      box.appendChild(el('div', 'intro-meaning', r.word + ' = ' + r.meaning));
      if (l2 && l2.rows && l2.rows[i]) box.appendChild(ownSpan('div', null, l2.rows[i]));
      row.appendChild(box); content.appendChild(row);
    });
    actions.appendChild(mkBtn('next', 'next', '', then));
  }

  function showQuestion(keepWrong) {
    const q = run.qs[run.idx];
    const firstOfGame = run.qs.findIndex((x) => x.activity === q.activity) === run.idx;
    if (q.activity.intro && run.introDone !== q.activity && firstOfGame) {
      showIntro(q.activity, () => { run.introDone = q.activity; showQuestion(); });
      return;
    }
    const def = window.ACTIVITIES && window.ACTIVITIES[q.type];
    const hasDemo = !!(def && def.demo && q.activity.demo);
    if (hasDemo && run.demoDone !== q.activity && firstOfGame) {
      showDemo(q, () => { run.demoDone = q.activity; showQuestion(); });
      return;
    }
    state.view = 'question';
    run.wrong = keepWrong || 0; run.qstate = 'answering';

    const lives = el('div', 'lives'); lives.id = 'lives';
    for (let i = 0; i < MAX_WRONG; i++) { const c = svg('cross'); if (i < run.wrong) c.classList.add('lit'); lives.appendChild(c); }
    setTop(run.section.title, true, restartButton(run.section, () => $app.firstElementChild || $app));
    $app.innerHTML = '';

    const card = el('div', 'card');
    const qbar = el('div', 'qbar');
    qbar.appendChild(el('span', 'progress-text', (run.idx + 1) + ' / ' + run.qs.length));
    qbar.appendChild(lives);
    card.appendChild(qbar);

    if (!def) {
      card.appendChild(el('p', 'muted', 'Unknown activity type: ' + q.type));
      const skip = mkBtn('next', 'next', '', () => finishQuestion(0));
      card.appendChild(skip); $app.appendChild(card); return;
    }

    const head = contentBox('div', 'act-head');
    head.appendChild(el('span', null, q.activity.title || def.label));
    if (hasDemo) {
      // Show me (top bar, beside the crosses): the demo again, then back to this question; wrong answers so far still count
      const db = el('button', 'demo-btn'); db.type = 'button'; db.id = 'demoBtn';
      db.setAttribute('aria-label', t('showMe')); db.title = t('showMe'); db.appendChild(svg('hand'));
      db.addEventListener('click', () => {
        if ((run.qstate !== 'answering' && run.qstate !== 'wrong') || run.wrong >= MAX_WRONG) return;
        const keep = run.wrong; showDemo(q, () => showQuestion(keep));
      });
      qbar.insertBefore(db, lives); // in the top bar, so the title never wraps for it and nothing moves
    }
    card.appendChild(head);

    const content = contentBox('div', 'qcontent');
    card.appendChild(content);
    const actions = el('div', 'actions'); actions.id = 'actions';
    card.appendChild(actions);
    $app.appendChild(card);

    const ctx = {
      item: q.item, activity: q.activity, section: run.section, root: content,
      story: state.unit.story || null, head: head.firstChild, actions,
      own: () => state.own, ownText, ownSpan,
      el, svg, shuffle, t, t2, mkBtn, asset: assetUrl, contentBox,
      listenButton, autoplay: (name) => playAudio(name),
      canAnswer: () => run.qstate === 'answering',
      answer: (ok) => onAnswer(ok),
      next: () => { if (run.qstate === 'right' || run.qstate === 'revealed') nextQuestion(); }
    };
    let handlers = {};
    try { handlers = def.render(ctx) || {}; }
    catch (err) { console.error(err); content.appendChild(el('p', 'muted', 'This question could not be shown.')); }
    // A game may mark where the Next / Try again buttons go (e.g. Which word puts them under Listen,
    // above the reserved clue space) with an empty .actions-here element; otherwise they follow the content.
    const slot = content.querySelector('.actions-here');
    if (slot) slot.replaceWith(actions);
    run.handlers = handlers;
    run.actions = actions;
    run.lives = lives;
    window.scrollTo(0, 0);
  }

  function feedback(ok) {
    const f = el('div', 'feedback ' + (ok ? 'right' : 'wrong')); f.id = 'feedback';
    f.appendChild(svg(ok ? 'tick' : 'cross'));
    return f;
  }

  function onAnswer(ok) {
    if (run.qstate !== 'answering') return;
    const actions = run.actions; actions.innerHTML = '';
    const db = document.getElementById('demoBtn');
    if (db && (ok || run.wrong + 1 >= MAX_WRONG)) db.style.visibility = 'hidden'; // hidden, not removed, so the title does not re-wrap
    if (ok) {
      run.qstate = 'right';
      const score = SCORES[Math.min(run.wrong, SCORES.length - 1)];
      run.pending = score;
      const mk = document.querySelector('.qcontent .opt.right .opt-mark');
      if (mk) { // choice games: show the points inside the green answer, next to its tick
        mk.parentNode.insertBefore(el('span', 'opt-score', '+' + score), mk);
      } else if (document.getElementById('confirmBtn') && document.getElementById('undoBtn')) {
        // Spell it: the Check button turns into the tick and points, and Next takes the place of Undo
        const cb = document.getElementById('confirmBtn');
        cb.innerHTML = ''; cb.classList.add('score'); cb.disabled = true;
        cb.appendChild(svg('tick')); cb.appendChild(el('span', null, '+' + score));
        const nb = mkBtn('next', 'next', '', () => nextQuestion());
        document.getElementById('undoBtn').replaceWith(nb);
        run.qstate = 'right'; actions.scrollIntoView({ block: 'nearest' });
        return;
      } else {
        const f = feedback(true); f.appendChild(el('span', null, '+' + score)); actions.appendChild(f);
      }
      actions.appendChild(mkBtn('next', 'next', '', () => nextQuestion()));
    } else {
      run.wrong++;
      run.qstate = 'wrong';
      const lit = run.lives.querySelectorAll('svg');
      for (let i = 0; i < run.wrong && i < lit.length; i++) lit[i].classList.add('lit');
      if (run.wrong < MAX_WRONG) {
        actions.appendChild(mkBtn('tryAgain', 'tryAgain', 'secondary', () => {
          run.qstate = 'answering'; actions.innerHTML = '';
          if (run.handlers.retry) run.handlers.retry();
        }));
      } else {
        actions.appendChild(mkBtn('showAnswer', 'showAnswer', 'secondary', () => {
          run.qstate = 'revealed'; run.pending = 0; actions.innerHTML = '';
          if (run.handlers.reveal) run.handlers.reveal();
          actions.appendChild(mkBtn('next', 'next', '', () => nextQuestion()));
        }));
      }
    }
    actions.scrollIntoView({ block: 'nearest' });
  }

  function nextQuestion() {
    if (run.qstate !== 'right' && run.qstate !== 'revealed') return;
    finishQuestion(run.pending || 0);
  }

  function finishQuestion(score) {
    run.scores[run.idx] = score;
    saveRun();
    const act = run.qs[run.idx].activity;
    const lastOfGame = !run.qs.some((x, i) => i > run.idx && x.activity === act);
    if (act.intro && !act.intro.comic && lastOfGame) { showSummary(act, afterQuestion); return; }
    afterQuestion();
  }
  function afterQuestion() {
    const nextIdx = run.scores.findIndex((s) => s === null);
    if (nextIdx === -1) { showFinished(); return; }
    run.idx = nextIdx;
    showQuestion();
  }

  /* ---------- finished screen ---------- */
  function showFinished() {
    state.view = 'finished';
    const section = run.section;
    const total = run.scores.reduce((s, v) => s + (v || 0), 0);
    const max = sectionMax(section);
    const d = store.get(section.id);
    const firstTime = !d.finished;
    d.finished = true;
    if (!(d.best >= total)) d.best = total; // a replay only changes the stored score if it beats it
    d.cur = { scores: run.scores };
    store.set(section.id, d);
    if (firstTime && !store.flag(section.id + '.counted')) { store.setFlag(section.id + '.counted'); count('section finished'); }
    const open = state.unit.sections.filter(isOpen);
    if (open.length && open.every(sectionFinished) && !store.flag('unit.counted')) { store.setFlag('unit.counted'); count('unit finished'); }

    setTop(section.title, true, null);
    $app.innerHTML = '';
    const card = el('div', 'card finished');
    const tk = svg('tick'); tk.classList.add('bigtick'); card.appendChild(tk);
    const fin = el('p', null, t('finished')); const f2 = t2('finished');
    if (f2) { fin.appendChild(el('br')); const s = el('span', null, f2); s.lang = state.lang2; fin.appendChild(s); }
    card.appendChild(fin);
    const sc = el('p', 'score', total + ' / ' + max); sc.id = 'sectionScore'; card.appendChild(sc);
    if (d.best > total) card.appendChild(el('p', 'best', '★ ' + d.best + ' / ' + max));

    const actions = el('div', 'actions');
    const idx = state.unit.sections.indexOf(section);
    const nextSec = state.unit.sections.slice(idx + 1).find(isOpen);
    if (nextSec) actions.appendChild(mkBtn('next', 'next', '', () => openSection(nextSec)));
    else actions.appendChild(mkBtn('home', 'home', '', () => showHome()));
    const again = mkBtn('startAgain', 'startAgain', 'secondary small', () => askStartAgain(section, card));
    actions.appendChild(again);
    card.appendChild(actions);
    $app.appendChild(card);
    window.scrollTo(0, 0);
  }

  /* ---------- language ---------- */
  function pickLanguage() {
    const langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
    for (const l of langs) {
      const p = String(l).toLowerCase().split('-')[0];
      if (p !== 'en' && state.strings[p]) return p;
    }
    return null;
  }

  /* The learner's language, chosen on the first screen: it sets the second line on buttons and the
     language of help. null means English only. Kept in localStorage as lits.lang ('en' for none). */
  function setLanguage(code) {
    state.lang2 = code && state.strings[code] ? code : null;
    state.own = state.lang2;
    try { localStorage.setItem('lits.lang', state.lang2 || 'en'); } catch (_) { /* ignore */ }
    document.documentElement.dir = state.lang2 ? (state.strings[state.lang2].dir || 'ltr') : 'ltr';
    if (state.lang2 && 'serviceWorker' in navigator && (state.onb.audio || []).indexOf(state.lang2) !== -1) {
      const urls = []; for (let i = 1; i <= window.ONBOARD.steps; i++) urls.push(new URL('onboarding/' + state.lang2 + '-' + i + '.mp3', location.href).href);
      navigator.serviceWorker.ready.then((reg) => { if (reg.active) reg.active.postMessage({ type: 'precache', urls }); }).catch(() => {});
    }
  }
  function onboarded() { try { return localStorage.getItem('lits.onboarded') === '1'; } catch (_) { return true; } }

  /* ---------- onboarding and the list of units: js/onboarding.js draws them ---------- */
  function obApi() {
    return {
      root: $app, strings: state.strings, data: state.onb, index: state.index, unit: state.unit,
      lang: () => state.lang2, t, mkBtn, setTop, play: playUrl, asset: assetUrl,
      choose: setLanguage,
      next: () => showWalk(0), step: (i) => showWalk(i), back: () => showLanguage(),
      done: () => { try { localStorage.setItem('lits.onboarded', '1'); } catch (_) { /* ignore */ } showUnits(); },
      open: (id) => openUnit(id), totals: unitTotals
    };
  }
  function showLanguage() { state.view = 'language'; stopAudio(); window.ONBOARD.language(obApi()); }
  function showWalk(i) { state.view = 'walk'; stopAudio(); window.ONBOARD.walk(obApi(), i); }
  function showUnits() { state.view = 'units'; stopAudio(); window.ONBOARD.units(obApi()); }
  /* Best score and maximum for a unit that may not be the open one. */
  function unitTotals(id) {
    const u = state.units[id]; if (!u) return null;
    const best = (sec) => { try { return (JSON.parse(localStorage.getItem('lits.' + id + '.' + sec.id)) || {}).best || 0; } catch (_) { return 0; } };
    const open = (u.sections || []).filter(isOpen);
    return { total: open.reduce((s, sec) => s + best(sec), 0), max: open.reduce((s, sec) => s + sectionMax(sec), 0) };
  }
  async function loadUnit(id) {
    if (!state.units[id]) {
      const u = await fetchJson('units/' + id + '/unit.json');
      u.id = u.id || id; u.sections = u.sections || [];
      state.units[id] = u;
    }
    return state.units[id];
  }
  async function openUnit(id) {
    try {
      state.unit = await loadUnit(id);
      state.unitBase = 'units/' + id + '/';
      showHome();
      precacheUnit(state.unit);
    } catch (err) { console.error(err); }
  }

  /* ---------- offline precache of unit assets ---------- */
  function precacheUnit(unit) {
    if (!('serviceWorker' in navigator)) return;
    const urls = new Set();
    const walk = (o) => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) { o.forEach(walk); return; }
      Object.keys(o).forEach((k) => {
        const v = o[k];
        if ((k === 'image' || k === 'audio') && typeof v === 'string') urls.add(assetUrl(v));
        else walk(v);
      });
    };
    unit.sections.filter(isOpen).forEach(walk);
    walk(unit.story);
    walk(unit.words);
    walk(unit.sounds);
    if (!urls.size) return;
    navigator.serviceWorker.ready.then((reg) => {
      if (reg.active) reg.active.postMessage({ type: 'precache', urls: Array.from(urls) });
    }).catch(() => {});
  }

  /* ---------- boot ---------- */
  async function fetchJson(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return r.json();
  }

  async function boot() {
    try {
      state.strings = await fetchJson('strings.json');
      const params = new URLSearchParams(location.search);
      state.single = params.has('unit');
      // The language the learner chose; before they have chosen, the phone's language.
      let chosen = null; try { chosen = localStorage.getItem('lits.lang'); } catch (_) { /* ignore */ }
      state.lang2 = chosen === 'en' ? null : (chosen && state.strings[chosen] ? chosen : pickLanguage());
      state.own = state.lang2;
      const dir = state.lang2 ? (state.strings[state.lang2].dir || 'ltr') : 'ltr';
      document.documentElement.dir = dir;
      document.documentElement.lang = 'en';
      state.index = await fetchJson('units/index.json');
      const unitId = params.get('unit') || state.index.current || (state.index.units[0] && state.index.units[0].id);
      state.unitBase = 'units/' + unitId + '/';
      state.unit = await loadUnit(unitId);
      if (state.single || !window.ONBOARD) {
        // A link to one unit (?unit=<id>) opens it directly, as the page always did.
        state.single = true;
        showHome();
      } else {
        state.onb = await fetchJson('onboarding/onboarding.json');
        await Promise.all(state.index.units.map((u) => loadUnit(u.id).catch(() => null)));
        if (onboarded()) showUnits(); else showLanguage();
      }
      count('opened');
      precacheUnit(state.unit);
    } catch (err) {
      console.error(err);
      $app.innerHTML = '';
      const p = el('p', 'center', t('loadError'));
      const e2 = t2('loadError'); if (e2) { p.appendChild(el('br')); const s = el('span', null, e2); s.lang = state.lang2; p.appendChild(s); }
      $app.appendChild(p);
      $app.appendChild(mkBtn('tryAgain', 'tryAgain', '', () => location.reload()));
    }
  }

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
  // Exposed for tests and for Andrew to inspect; no learner data here.
  window.LITS = { state, store, todayLondon, isOpen, questionsOf, sectionMax, showHome, showStory, showWords, showSounds, openSection, showLanguage, showWalk, showUnits, get run() { return run; } };
  boot();
})();
