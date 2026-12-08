/* My words (Andrew, 2026-12-08): the unit's verbs and things, each inside its story sentence.
   A freestanding row on the home screen, always open, no score. Three things inside:
     - a word list for each set: picture, word, sentence, a listen button for each, and a button
       written in the learner's language that shows the meaning;
     - flashcards (Practise): sentence and word first, turn over for the meaning, then Again or I know it.
       Again cards come back first next time and fill the Again pile;
     - a matching game (Match): turn over two cards, a word and its meaning.
   The English always leads, except when the learner turns on "own language first".
   Data: unit.json "words" (see units/README.md). Progress: localStorage lits.<unit>.words.
   app.js calls WORDS.open(api); everything this file needs from the engine comes in through api. */
(function () {
  'use strict';
  let api, $app, words, lang;

  const esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const ic = (name) => (window.ICONS && window.ICONS[name]) || '';
  function mark(text, part) {
    const i = part ? text.indexOf(part) : -1;
    return i < 0 ? esc(text) : esc(text.slice(0, i)) + '<b>' + esc(part) + '</b>' + esc(text.slice(i + part.length));
  }
  const own = (it) => (it.l2 && it.l2[lang]) || {};
  const ownAttrs = () => 'lang="' + lang + '" dir="' + ((api.strings[lang] && api.strings[lang].dir) || 'ltr') + '"';
  const idOf = (it) => it.word.replace(/\s+/g, '-');
  const all = () => words.sets.reduce((a, s) => a.concat(s.items), []);

  function load() { const d = api.load(); return { status: d.status || {}, reverse: !!d.reverse }; }
  function save(d) { api.save(d); }

  function listenBtn(label, file) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'minilisten'; b.setAttribute('aria-label', label);
    b.innerHTML = ic('listen');
    b.addEventListener('click', (e) => { e.stopPropagation(); api.play(file, b); });
    return b;
  }
  /* Top bar: Home goes to the unit's home screen; Back (top right) goes to the My words screen. */
  function top(back) {
    let right = null;
    if (back) {
      right = document.createElement('button'); right.type = 'button'; right.className = 'iconbtn'; right.id = 'wordsBack';
      right.innerHTML = ic('startAgain') + '<span>' + esc(api.t('back')) + '</span>';
      right.setAttribute('aria-label', api.t('back'));
      right.addEventListener('click', back);
    }
    api.setTop(words.title || 'My words', true, right);
  }
  function screen(html) {
    api.stop();
    $app.innerHTML = '<div class="mw content" lang="en" translate="no" dir="ltr">' + html + '</div>';
    window.scrollTo(0, 0);
    return $app.firstElementChild;
  }

  /* ---------- My words: the sets, the games, the Again pile ---------- */
  function showSets() {
    top(null);
    const d = load(); const items = all();
    const known = items.filter((it) => d.status[idOf(it)] === 'known').length;
    const again = items.filter((it) => d.status[idOf(it)] === 'again');
    const s = api.strings[lang] || {};
    const root = screen(
      '<div class="card"><h2 class="unit-title">' + esc(words.title || 'My words') + '</h2>' +
      '<p class="total mw-known">' + ic('tick') + ' <span id="wordsKnown">' + known + ' / ' + items.length + '</span></p>' +
      '<div class="bar"><span style="width:' + Math.round(100 * known / items.length) + '%"></span></div></div>' +
      '<ul class="sections" id="wordSets"></ul>' +
      '<button type="button" class="mw-switch" id="wordsReverse" role="switch" aria-checked="' + d.reverse + '"><span class="name">' +
        esc((s.nameEn || 'Own language') + ' first') + (s.first ? ' <span class="own" ' + ownAttrs() + '>' + esc(s.first) + '</span>' : '') + '</span><span class="sw"></span></button>' +
      '<div class="mw-reset"><button type="button" class="btn ghost" id="wordsReset">' + ic('startAgain') + '<span>' + esc(api.t('startAgain')) + '</span></button></div>');
    const ul = root.querySelector('#wordSets');
    const row = (cls, icon, name, n, go) => {
      const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button';
      b.className = 'section-row mw-row ' + cls; b.dataset.words = cls;
      b.innerHTML = '<span class="ico">' + ic(icon) + '</span><span class="name">' + esc(name) + '</span><span class="status">' + (n == null ? '' : n) + '</span>';
      if (go) b.addEventListener('click', go); else { b.disabled = true; b.classList.add('locked'); }
      li.appendChild(b); ul.appendChild(li);
    };
    words.sets.forEach((st) => row('list-' + st.id, 'cards', st.title, st.items.length, () => showList(st)));
    words.sets.forEach((st) => row('match-' + st.id, 'grid', 'Match ' + st.title.toLowerCase(), null, () => showMatch(st, showSets)));
    row('again', 'tryAgain', 'Again', again.length, again.length ? () => startCards(again, 'Again', showSets) : null);
    const rev = root.querySelector('#wordsReverse');
    rev.addEventListener('click', () => { const x = load(); x.reverse = !x.reverse; save(x); rev.setAttribute('aria-checked', x.reverse); });
    root.querySelector('#wordsReset').addEventListener('click', () => {
      const host = root.querySelector('.mw-reset'); if (host.querySelector('.confirm')) return;
      const c = document.createElement('div'); c.className = 'confirm';
      c.innerHTML = '<p>' + esc(api.t('areYouSure')) + '</p><div class="row2"><button type="button" class="btn bad" id="wordsYes">' + esc(api.t('yes')) + '</button><button type="button" class="btn secondary" id="wordsNo">' + esc(api.t('no')) + '</button></div>';
      host.appendChild(c);
      c.querySelector('#wordsYes').addEventListener('click', () => { const x = load(); x.status = {}; save(x); showSets(); });
      c.querySelector('#wordsNo').addEventListener('click', () => c.remove());
      c.scrollIntoView({ block: 'nearest' });
    });
  }

  /* ---------- the word list of one set ---------- */
  function showList(st) {
    top(showSets);
    const root = screen('<div class="qbar"><span class="progress-text">' + esc(st.title) + '</span><span class="progress-text">' + st.items.length + '</span></div>' +
      '<div class="mw-list" id="wordList"></div>' +
      '<div class="mw-actions"><button type="button" class="btn" id="wordsPractise">' + ic('cards') + '<span>Practise</span></button>' +
      '<button type="button" class="btn secondary" id="wordsMatch">' + ic('grid') + '<span>Match</span></button></div>');
    const list = root.querySelector('#wordList');
    st.items.forEach((it) => {
      const o = own(it);
      const r = document.createElement('div'); r.className = 'mw-item'; r.dataset.word = it.word;
      r.innerHTML = '<div class="mw-itop">' + (it.image ? '<img class="mw-thumb" alt="" src="' + esc(api.asset(it.image)) + '">' : '') +
        '<div class="mw-itext"><div class="mw-line"><span class="mw-word">' + esc(it.word) + '</span></div>' +
        '<div class="mw-line"><span class="mw-sent">' + mark(it.sentence.text, it.word) + '</span></div></div></div>' +
        (o.word ? '<button type="button" class="mw-own" aria-expanded="false"><span ' + ownAttrs() + '>' + esc((api.strings[lang] && api.strings[lang].name) || lang) + '</span></button>' +
        '<div class="mw-meaning" hidden ' + ownAttrs() + '><div class="mw-mword">' + esc(o.word) + '</div><div class="mw-msent">' + mark(o.sentence || '', o.mark) + '</div></div>' : '');
      const lines = r.querySelectorAll('.mw-line');
      if (it.audio) lines[0].appendChild(listenBtn('Listen to the word', it.audio));
      if (it.sentence.audio) lines[1].appendChild(listenBtn('Listen to the sentence', it.sentence.audio));
      const ob = r.querySelector('.mw-own'), m = r.querySelector('.mw-meaning');
      if (ob) ob.addEventListener('click', () => { m.hidden = !m.hidden; ob.setAttribute('aria-expanded', String(!m.hidden)); });
      list.appendChild(r);
    });
    root.querySelector('#wordsPractise').addEventListener('click', () => startCards(st.items, st.title, () => showList(st)));
    root.querySelector('#wordsMatch').addEventListener('click', () => showMatch(st, () => showList(st)));
  }

  /* ---------- flashcards ---------- */
  function startCards(items, name, back) {
    const d = load();
    const rank = (it) => (d.status[idOf(it)] === 'again' ? 0 : d.status[idOf(it)] === 'known' ? 2 : 1); // Again cards come first
    const deck = items.slice().sort((a, b) => rank(a) - rank(b));
    const tally = { known: 0, again: 0 };
    let pos = 0;
    function card(turned) {
      top(back);
      const it = deck[pos], o = own(it), rev = load().reverse;
      const en = rev ? turned : true, ol = rev ? true : turned, both = en && ol;
      const root = screen('<div class="qbar"><span class="progress-text">' + esc(name) + '</span><span class="progress-text" id="cardCount">' + (pos + 1) + ' / ' + deck.length + '</span></div>' +
        '<div class="mw-card' + (turned ? ' back turn' : '') + '" id="wordCard"></div><div class="mw-actions" id="cardActions"></div>');
      const c = root.querySelector('#wordCard'), act = root.querySelector('#cardActions');
      const add = (html) => { const t = document.createElement('div'); t.innerHTML = html; const e = t.firstElementChild; c.appendChild(e); return e; };
      if (en && it.image) add('<img class="mw-img' + (both ? ' small' : '') + '" alt="" src="' + esc(api.asset(it.image)) + '">');
      if (en) { const l = add('<div class="mw-cline"><span class="mw-csent">' + mark(it.sentence.text, it.word) + '</span></div>'); if (it.sentence.audio) l.appendChild(listenBtn('Listen to the sentence', it.sentence.audio)); }
      if (en) { const l = add('<div class="mw-cline word"><span class="mw-cword">' + esc(it.word) + '</span></div>'); if (it.audio) l.appendChild(listenBtn('Listen to the word', it.audio)); }
      if (ol && !both) add('<div class="mw-osent" ' + ownAttrs() + '>' + mark(o.sentence || '', o.mark) + '</div>');
      if (ol) add('<div class="mw-oword" ' + ownAttrs() + '>' + esc(o.word || '') + '</div>');
      if (ol && both) add('<div class="mw-osent" ' + ownAttrs() + '>' + mark(o.sentence || '', o.mark) + '</div>');
      if (!turned) {
        act.innerHTML = '<button type="button" class="btn" id="cardTurn">' + ic('flip') + '<span>Turn over</span></button>';
        act.firstElementChild.addEventListener('click', () => card(true));
      } else {
        act.innerHTML = '<button type="button" class="btn secondary" id="cardAgain">' + ic('tryAgain') + '<span>Again</span></button>' +
          '<button type="button" class="btn good" id="cardKnow">' + ic('tick') + '<span>I know it</span></button>';
        act.querySelector('#cardAgain').addEventListener('click', () => answer('again'));
        act.querySelector('#cardKnow').addEventListener('click', () => answer('known'));
      }
    }
    function answer(how) {
      const d2 = load(); d2.status[idOf(deck[pos])] = how; save(d2); tally[how]++; pos++;
      if (pos < deck.length) card(false); else end();
    }
    function end() {
      top(back);
      const again = all().filter((it) => load().status[idOf(it)] === 'again');
      const root = screen('<div class="card finished">' + ic('tick').replace('<svg', '<svg class="bigtick"') + '<p>' + esc(api.t('finished')) + '</p>' +
        '<div class="mw-counts"><div class="mw-count k">' + ic('tick') + '<span class="n" id="cardsKnown">' + tally.known + '</span><span>I know it</span></div>' +
        '<div class="mw-count a">' + ic('tryAgain') + '<span class="n" id="cardsAgain">' + tally.again + '</span><span>Again</span></div></div>' +
        '<div class="mw-stack">' + (again.length ? '<button type="button" class="btn" id="endAgain">' + ic('tryAgain') + '<span>Again (' + again.length + ')</span></button>' : '') +
        '<button type="button" class="btn secondary" id="endWords">' + ic('cards') + '<span>' + esc(words.title || 'My words') + '</span></button></div></div>');
      const a = root.querySelector('#endAgain'); if (a) a.addEventListener('click', () => startCards(again, 'Again', showSets));
      root.querySelector('#endWords').addEventListener('click', showSets);
    }
    card(false);
  }

  /* ---------- matching game ---------- */
  function fit(b) {
    const f = b.querySelector('.mface'); let s = 1.15; f.style.fontSize = s + 'rem';
    while ((f.scrollWidth > b.clientWidth || f.scrollHeight > b.clientHeight - 6) && s > 0.7) { s -= 0.05; f.style.fontSize = s + 'rem'; }
  }
  function showMatch(st, back) {
    top(back);
    let tiles = []; st.items.forEach((it) => { tiles.push({ it, side: 'en' }); tiles.push({ it, side: 'own' }); });
    tiles = api.shuffle(tiles);
    const cols = tiles.length % 4 === 0 ? 4 : 3;
    let found = 0, turns = 0, open = [], lock = false;
    const root = screen('<div class="qbar"><span class="progress-text">Match ' + esc(st.title.toLowerCase()) + '</span><span class="progress-text" id="matchCount">0 / ' + st.items.length + '</span></div>' +
      '<div class="mw-grid" id="matchGrid" style="--cols:' + cols + ';--rows:' + (tiles.length / cols) + '"></div>');
    const grid = root.querySelector('#matchGrid');
    const backMark = (api.strings[lang] && api.strings[lang].letter) || '?';
    tiles.forEach((t) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'mw-tile ' + t.side; b.dataset.word = t.it.word;
      b.innerHTML = '<span class="mback">' + (t.side === 'en' ? 'abc' : '<span ' + ownAttrs() + '>' + esc(backMark) + '</span>') + '</span>' +
        '<span class="mface" ' + (t.side === 'own' ? ownAttrs() : '') + '>' + esc(t.side === 'en' ? t.it.word : own(t.it).word || '') + '</span>';
      t.el = b; grid.appendChild(b);
      b.addEventListener('click', () => {
        if (lock || b.classList.contains('up')) return;
        b.classList.add('up'); fit(b);
        if (t.side === 'en' && t.it.audio) api.play(t.it.audio, null);
        open.push(t); if (open.length < 2) return;
        turns++; const x = open[0], y = open[1]; open = [];
        if (x.it === y.it && x.side !== y.side) {
          x.el.classList.add('done'); y.el.classList.add('done'); found++;
          root.querySelector('#matchCount').textContent = found + ' / ' + st.items.length;
          if (found === st.items.length) setTimeout(() => { if (grid.isConnected) end(); }, 900);
        } else {
          lock = true; x.el.classList.add('miss'); y.el.classList.add('miss');
          setTimeout(() => { [x, y].forEach((z) => z.el.classList.remove('up', 'miss')); lock = false; }, 1300);
        }
      });
    });
    function end() {
      top(back);
      const r = screen('<div class="card finished">' + ic('tick').replace('<svg', '<svg class="bigtick"') + '<p>' + esc(api.t('finished')) + '</p>' +
        '<div class="mw-counts"><div class="mw-count k">' + ic('tick') + '<span class="n">' + st.items.length + '</span><span>Pairs</span></div>' +
        '<div class="mw-count a">' + ic('flip') + '<span class="n" id="matchTurns">' + turns + '</span><span>Turns</span></div></div>' +
        '<div class="mw-stack"><button type="button" class="btn" id="matchAgain">' + ic('tryAgain') + '<span>Play again</span></button>' +
        '<button type="button" class="btn secondary" id="endWords">' + ic('cards') + '<span>' + esc(words.title || 'My words') + '</span></button></div></div>');
      r.querySelector('#matchAgain').addEventListener('click', () => showMatch(st, back));
      r.querySelector('#endWords').addEventListener('click', showSets);
    }
  }

  window.WORDS = {
    open(a) {
      api = a; $app = a.root; words = a.words;
      const first = all()[0] || {};
      const codes = Object.keys(first.l2 || {});
      lang = a.own && codes.indexOf(a.own) !== -1 ? a.own : codes[0]; // the learner's language if the unit has it, else the unit's first
      showSets();
    }
  };
})();
