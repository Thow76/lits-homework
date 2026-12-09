/* Sounds (Andrew, 2026-12-08): one vowel sound for the unit, set against the other short vowels.
   A freestanding row on the home screen, always open, no score. Inside:
     - Listen: the sound alone, then inside a word from the unit (sound, word, sound, word);
     - one row for each contrast (e and a, e and i ...). A contrast runs in three steps:
         1. meet the words: each pair side by side with picture, word and recording;
         2. which letter: picture and recording, the vowel is missing, choose one of the two letters.
            Tapping a letter plays its sound and puts it in the gap; Check confirms;
         3. which word: no picture, only the recording; choose one of the two words. Every word comes
            up twice in mixed order. After a wrong tap the learner can hear both words, then try again.
   Data: unit.json "sounds" (see units/README.md). Progress: localStorage lits.<unit>.sounds.
   app.js calls SOUNDS.open(api); everything this file needs from the engine comes in through api. */
(function () {
  'use strict';
  let api, $app, S;

  const esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const ic = (name) => (window.ICONS && window.ICONS[name]) || '';
  const PLAY = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';

  function load() { const d = api.load(); return { done: d.done || {} }; }
  function finish(id) { const d = load(); d.done[id] = true; api.save(d); }

  /* ---------- audio: several short recordings in a row, with a callback as each one starts ---------- */
  const player = new Audio();
  let token = 0;
  function stop() { token++; try { player.pause(); } catch (_) { /* no audio */ } }
  function seq(files, onStep) {
    api.stop(); stop();
    const my = token, root = $app.firstElementChild;
    let i = 0;
    const next = () => {
      if (my !== token || !root || !root.isConnected) { stop(); return; }
      if (onStep) onStep(i < files.length ? i : -1);
      if (i >= files.length) return;
      player.src = api.asset(files[i]);
      player.onended = () => { i++; setTimeout(next, 350); };
      player.onerror = () => { if (onStep) onStep(-1); };
      const p = player.play(); if (p && p.catch) p.catch(() => { if (onStep) onStep(-1); });
    };
    next();
  }
  /* A button that plays recordings and looks pressed while they play. */
  function plays(btn, files) {
    btn.addEventListener('click', () => seq(files(), (i) => btn.classList.toggle('playing', i >= 0)));
  }

  /* The word with its vowel picked out. `at` is the list of letter positions to mark. */
  function marked(word, at) {
    return word.split('').map((ch, i) => (at.indexOf(i) !== -1 ? '<b>' + esc(ch) + '</b>' : esc(ch))).join('');
  }
  const allOf = (word, letter) => word.split('').map((ch, i) => (ch === letter ? i : -1)).filter((i) => i >= 0);
  const diffAt = (a, b) => a.split('').findIndex((ch, i) => ch !== b[i]);

  function top(back) {
    let right = null;
    if (back) {
      right = document.createElement('button'); right.type = 'button'; right.className = 'iconbtn'; right.id = 'soundsBack';
      right.innerHTML = ic('startAgain') + '<span>' + esc(api.t('back')) + '</span>';
      right.setAttribute('aria-label', api.t('back'));
      right.addEventListener('click', back);
    }
    api.setTop(S.title || 'Sounds', true, right);
  }
  function screen(html) {
    api.stop(); stop();
    $app.innerHTML = '<div class="mw sd content" lang="en" translate="no" dir="ltr">' + html + '</div>';
    window.scrollTo(0, 0);
    return $app.firstElementChild;
  }
  const btn = (id, cls, icon, label) => '<button type="button" class="btn ' + cls + '" id="' + id + '">' + ic(icon) + '<span>' + esc(label) + '</span></button>';

  /* ---------- Sounds: Listen, then one row for each contrast ---------- */
  function showHome() {
    top(null);
    const d = load();
    const root = screen('<div class="card"><h2 class="unit-title">' + esc(S.title || 'Sounds') + '</h2>' +
      '<p class="sd-big"><b>' + esc(S.letter) + '</b></p></div><ul class="sections" id="soundRows"></ul>');
    const ul = root.querySelector('#soundRows');
    const row = (id, icon, html, go) => {
      const li = document.createElement('li'); const b = document.createElement('button'); b.type = 'button';
      b.className = 'section-row mw-row'; b.dataset.sound = id;
      b.innerHTML = '<span class="ico">' + ic(icon) + '</span><span class="name">' + html + '</span><span class="status">' + (d.done[id] ? ic('tick') : '') + '</span>';
      b.addEventListener('click', go); li.appendChild(b); ul.appendChild(li);
    };
    if (S.intro && S.intro.length) row('intro', 'ear', 'Listen', showIntro);
    S.contrasts.forEach((c) => row(c.letter, 'match', '<span class="sd-pairname"><b>' + esc(S.letter) + '</b> <span>' + esc(c.letter) + '</span></span>', () => startContrast(c)));
  }

  /* ---------- Listen: the sound alone and inside a unit word ---------- */
  function showIntro() {
    top(showHome);
    const root = screen('<p class="sd-instr">Listen to the sound.</p><div class="sd-stack" id="soundIntro"></div>' +
      '<div class="mw-actions">' + btn('sdNext', '', 'next', api.t('next')) + '</div>');
    const host = root.querySelector('#soundIntro');
    S.intro.forEach((it) => {
      const c = document.createElement('div'); c.className = 'sd-card'; c.dataset.word = it.word;
      c.innerHTML = '<div class="sd-head"><button type="button" class="sd-play" aria-label="Listen: sound, word, sound, word">' + PLAY + '</button>' +
        '<span class="sd-word">' + marked(it.word, allOf(it.word, S.letter)) + '</span></div>' +
        '<div class="sd-chips"><span class="sd-chip">sound</span><span class="sd-chip">word</span><span class="sd-chip">sound</span><span class="sd-chip">word</span></div>' +
        '<div class="sd-two"><button type="button" class="btn secondary sd-one" data-one="sound">' + ic('listen') + '<span>Sound only</span></button>' +
        '<button type="button" class="btn secondary sd-one" data-one="word">' + ic('listen') + '<span>Word only</span></button></div>';
      const chips = Array.from(c.querySelectorAll('.sd-chip')), pb = c.querySelector('.sd-play');
      pb.addEventListener('click', () => seq([S.audio, it.audio, S.audio, it.audio], (i) => {
        pb.classList.toggle('playing', i >= 0);
        chips.forEach((ch, k) => ch.classList.toggle('on', k === i));
      }));
      plays(c.querySelector('[data-one="sound"]'), () => [S.audio]);
      plays(c.querySelector('[data-one="word"]'), () => [it.audio]);
      host.appendChild(c);
    });
    root.querySelector('#sdNext').addEventListener('click', () => { finish('intro'); showHome(); });
  }

  /* ---------- one contrast: meet the words, which letter, which word ---------- */
  function startContrast(c) {
    const words = c.pairs.reduce((a, p) => a.concat(p.map((w, k) => ({ w, pair: p, letter: k === 0 ? S.letter : c.letter }))), []);
    const steps = c.pairs.map((p) => ({ kind: 'meet', pair: p }))
      .concat(api.shuffle(words.slice()).map((x) => Object.assign({ kind: 'letter' }, x)))
      .concat(noRepeat(api.shuffle(words.concat(words))).map((x) => Object.assign({ kind: 'word' }, x)));
    const back = showHome;
    let pos = 0;
    const bar = () => '<div class="qbar"><span class="progress-text"><b>' + esc(S.letter) + '</b> ' + esc(c.letter) + '</span><span class="progress-text" id="sdCount">' + (pos + 1) + ' / ' + steps.length + '</span></div>';
    const go = () => { pos++; if (pos < steps.length) show(); else end(); };
    function show() {
      top(back);
      const st = steps[pos];
      if (st.kind === 'meet') meet(st); else if (st.kind === 'letter') letter(st); else word(st);
    }

    function meet(st) {
      const at = diffAt(st.pair[0].word, st.pair[1].word);
      const root = screen(bar() + '<p class="sd-instr">Listen and look.</p><div class="sd-two" id="sdPair"></div>' +
        '<div class="sd-stack"><button type="button" class="btn secondary" id="sdBoth">' + ic('listen') + '<span>Listen to both</span></button>' +
        btn('sdNext', '', 'next', api.t('next')) + '</div>');
      root.dataset.step = 'meet';
      const host = root.querySelector('#sdPair'); const pbs = [];
      st.pair.forEach((w) => {
        const d = document.createElement('div'); d.className = 'sd-card'; d.dataset.word = w.word;
        d.innerHTML = '<img class="sd-img" alt="" src="' + esc(api.asset(w.image)) + '">' +
          '<div class="sd-head"><button type="button" class="sd-play" aria-label="Listen to the word">' + PLAY + '</button><span class="sd-word">' + marked(w.word, [at]) + '</span></div>';
        const pb = d.querySelector('.sd-play'); plays(pb, () => [w.audio]); pbs.push(pb); host.appendChild(d);
      });
      const both = () => seq(st.pair.map((w) => w.audio), (i) => pbs.forEach((b, k) => b.classList.toggle('playing', k === i)));
      root.querySelector('#sdBoth').addEventListener('click', both);
      root.querySelector('#sdNext').addEventListener('click', go);
      both();
    }

    function letter(st) {
      const at = diffAt(st.pair[0].word, st.pair[1].word), w = st.w;
      const gap = (ch) => esc(w.word.slice(0, at)) + '<span class="sd-slot">' + (ch ? esc(ch) : '&nbsp;') + '</span>' + esc(w.word.slice(at + 1));
      const opts = api.shuffle([{ l: S.letter, audio: S.audio }, { l: c.letter, audio: c.audio }]);
      const root = screen(bar() + '<p class="sd-instr">Which letter?</p>' +
        '<div class="sd-card"><img class="sd-img one" alt="" src="' + esc(api.asset(w.image)) + '">' +
        '<div class="sd-head mid"><button type="button" class="sd-play" id="sdPlay" aria-label="Listen to the word">' + PLAY + '</button><span class="sd-gap" id="sdGap">' + gap('') + '</span></div></div>' +
        '<div class="sd-two" id="sdLetters"></div><div id="sdFeedback"></div>' +
        '<div class="mw-actions" id="sdActions">' + btn('sdCheck', '', 'confirm', api.t('check')) + '</div>');
      root.dataset.step = 'letter'; root.dataset.answer = st.letter;
      const pb = root.querySelector('#sdPlay'), fb = root.querySelector('#sdFeedback'), act = root.querySelector('#sdActions');
      const check = root.querySelector('#sdCheck'); check.disabled = true;
      plays(pb, () => [w.audio]);
      let sel = null, done = false;
      const tiles = opts.map((o) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'sd-letter'; b.dataset.letter = o.l;
        b.innerHTML = '<span>' + esc(o.l) + '</span>' + ic('listen');
        b.setAttribute('aria-label', 'Letter ' + o.l + ', listen to its sound');
        b.addEventListener('click', () => {
          seq([o.audio], (i) => b.classList.toggle('playing', i >= 0));
          if (done) return;
          sel = o.l; tiles.forEach((x) => x.classList.remove('sel', 'wrong')); b.classList.add('sel');
          root.querySelector('#sdGap').innerHTML = gap(o.l); fb.innerHTML = ''; check.disabled = false;
        });
        root.querySelector('#sdLetters').appendChild(b); return b;
      });
      check.addEventListener('click', () => {
        const b = tiles.find((x) => x.dataset.letter === sel); if (!b) return;
        if (sel === st.letter) {
          done = true; b.classList.remove('sel'); b.classList.add('right');
          root.querySelector('#sdGap').classList.add('right');
          fb.innerHTML = '<div class="feedback right">' + ic('tick') + '<span>' + esc(w.word) + '</span></div>';
          act.innerHTML = btn('sdNext', 'good', 'next', api.t('next'));
          act.firstElementChild.addEventListener('click', go);
          seq([w.audio], (i) => pb.classList.toggle('playing', i >= 0));
        } else {
          b.classList.remove('sel'); b.classList.add('wrong'); check.disabled = true; sel = null;
          fb.innerHTML = '<div class="feedback wrong">' + ic('cross') + '<span>Listen again.</span></div>';
          root.querySelector('#sdGap').innerHTML = gap('');
          seq([w.audio], (i) => pb.classList.toggle('playing', i >= 0));
        }
      });
      seq([w.audio], (i) => pb.classList.toggle('playing', i >= 0));
    }

    function word(st) {
      const w = st.w;
      const root = screen(bar() + '<p class="sd-instr">Listen. Which word?</p>' +
        '<button type="button" class="sd-play big" id="sdPlay" aria-label="Listen to the word">' + PLAY + '</button>' +
        '<div class="sd-two" id="sdWords"></div><div id="sdFeedback"></div><div class="sd-stack" id="sdActions"></div>');
      root.dataset.step = 'word'; root.dataset.answer = w.word;
      const pb = root.querySelector('#sdPlay'), fb = root.querySelector('#sdFeedback'), act = root.querySelector('#sdActions');
      const hear = () => seq([w.audio], (i) => pb.classList.toggle('playing', i >= 0));
      pb.addEventListener('click', hear);
      let locked = false;
      const choices = st.pair.map((x) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'sd-choice'; b.dataset.word = x.word; b.textContent = x.word;
        b.addEventListener('click', () => {
          if (locked) return; locked = true;
          if (x === w) {
            b.classList.add('right');
            fb.innerHTML = '<div class="feedback right">' + ic('tick') + '<span>' + esc(w.word) + '</span></div>';
            act.innerHTML = btn('sdNext', 'good', 'next', api.t('next'));
            act.firstElementChild.addEventListener('click', go);
          } else {
            b.classList.add('wrong');
            fb.innerHTML = '<div class="feedback wrong">' + ic('cross') + '<span>Listen to both words.</span></div>';
            act.innerHTML = '<button type="button" class="btn secondary" id="sdBoth">' + ic('listen') + '<span>Listen to both</span></button>' + btn('sdAgain', '', 'tryAgain', api.t('tryAgain'));
            act.querySelector('#sdBoth').addEventListener('click', () => seq(st.pair.map((p) => p.audio), (i) => choices.forEach((cb, k) => cb.classList.toggle('playing', k === i))));
            act.querySelector('#sdAgain').addEventListener('click', () => {
              choices.forEach((cb) => cb.classList.remove('wrong', 'playing')); fb.innerHTML = ''; act.innerHTML = ''; locked = false; hear();
            });
          }
        });
        root.querySelector('#sdWords').appendChild(b); return b;
      });
      hear();
    }

    function end() {
      finish(c.letter); top(back);
      const root = screen('<div class="card finished">' + ic('tick').replace('<svg', '<svg class="bigtick"') + '<p>' + esc(api.t('finished')) + '</p>' +
        '<div class="mw-stack">' + btn('sdAgainAll', 'secondary', 'tryAgain', api.t('tryAgain')) + btn('sdHome', '', 'ear', S.title || 'Sounds') + '</div></div>');
      root.querySelector('#sdAgainAll').addEventListener('click', () => startContrast(c));
      root.querySelector('#sdHome').addEventListener('click', showHome);
    }
    show();
  }
  /* Keep the same word from coming up twice in a row where a swap can avoid it. */
  function noRepeat(list) {
    for (let i = 1; i < list.length; i++) {
      if (list[i].w !== list[i - 1].w) continue;
      const j = list.findIndex((x, k) => k > i && x.w !== list[i].w && (k + 1 >= list.length || list[k + 1].w !== list[i].w));
      if (j > 0) { const t = list[i]; list[i] = list[j]; list[j] = t; }
    }
    return list;
  }

  window.SOUNDS = {
    open(a) { api = a; $app = a.root; S = a.sounds; showHome(); }
  };
})();
