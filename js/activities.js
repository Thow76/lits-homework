/* Activity renderers. Each type: { icon, label, render(ctx) -> { retry(), reveal() } }.
   ctx gives: item, activity, root, el, svg, shuffle, t, t2, mkBtn, asset, listenButton, autoplay,
   canAnswer(), answer(ok), next(). The engine owns lives, scoring, Try again, Show answer and Next.
   All text rendered here is learning content (ctx.root is lang="en" translate="no" dir="ltr"). */
(function () {
  'use strict';

  function mark(ctx, btn, ok) {
    btn.classList.add(ok ? 'right' : 'wrong');
    let m = btn.querySelector('.opt-mark');
    if (!m) { m = ctx.el('span', 'opt-mark'); btn.appendChild(m); }
    m.innerHTML = ''; m.appendChild(ctx.svg(ok ? 'tick' : 'cross'));
  }
  function unmark(btn) {
    btn.classList.remove('wrong');
    const m = btn.querySelector('.opt-mark'); if (m) m.remove();
  }
  function addImage(ctx, parent, name) {
    if (!name) return;
    const img = ctx.el('img', 'qimg' + (ctx.activity.imageSize === 'large' ? ' large' : '')); img.src = ctx.asset(name); img.alt = ''; parent.appendChild(img);
  }
  function addPrompt(ctx, parent, text, cls) {
    if (!text) return null;
    const p = ctx.el('p', 'q' + (cls ? ' ' + cls : ''), text); parent.appendChild(p); return p;
  }
  function addStory(ctx, parent) {
    if (ctx.activity.story) { const s = ctx.el('div', 'story'); s.textContent = ctx.activity.story; parent.appendChild(s); }
  }
  /* Watch screens (app.js showDemo). A type with a demo renders its question into the stage and sets
     demoHooks; playDemo moves a hand from one element to another, on a loop, until stopped(). */
  let demoHooks = null;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function playDemo(type, makeCtx, stopped, find) {
    while (!stopped()) {
      const ctx = makeCtx(); ctx.root.innerHTML = ''; demoHooks = null;
      A[type].render(ctx);
      const stage = ctx.root; const [from, to] = find(stage, ctx.item);
      if (!from || !to) return;
      const box = (e) => { const a = e.getBoundingClientRect(), s = stage.getBoundingClientRect(); return { x: a.left - s.left, y: a.top - s.top, w: a.width, h: a.height }; };
      const hand = ctx.el('div', 'demo-hand'); hand.appendChild(ctx.svg('handPoint')); stage.appendChild(hand);
      const go = (x, y, ms) => { hand.style.transition = 'left ' + ms + 'ms ease-in-out, top ' + ms + 'ms ease-in-out'; hand.style.left = x + 'px'; hand.style.top = y + 'px'; return wait(ms + 40); };
      const rest = { x: stage.clientWidth - 50, y: stage.clientHeight - 40 };
      hand.style.left = rest.x + 'px'; hand.style.top = rest.y + 'px';
      await wait(700); if (stopped()) return;
      const f = box(from); const fx = f.x + f.w * 0.45, fy = f.y + f.h * 0.4;
      await go(fx, fy, 900); if (stopped()) return;
      hand.classList.add('press'); await wait(250);
      const ghost = from.cloneNode(true); ghost.classList.add('bub-drag', 'demo-ghost');
      ghost.style.width = f.w + 'px'; ghost.style.left = f.x + 'px'; ghost.style.top = f.y + 'px';
      stage.insertBefore(ghost, hand); from.classList.add('lifted');
      const tb = box(to); const dx = tb.x + tb.w * 0.5 - fx, dy = tb.y + tb.h * 0.4 - fy;
      ghost.style.transition = 'left 1100ms ease-in-out, top 1100ms ease-in-out';
      ghost.style.left = (f.x + dx) + 'px'; ghost.style.top = (f.y + dy) + 'px';
      setTimeout(() => to.classList.add('hot'), 800);
      await go(fx + dx, fy + dy, 1100); if (stopped()) return;
      hand.classList.remove('press'); ghost.remove(); if (demoHooks) demoHooks.fill();
      await go(rest.x, rest.y, 800); await wait(1800);
    }
  }

  /* The ordering game's demo: from its first question (the demo order puts the first two lines the wrong
     way round), a hand drags line 1 up to number 1, then taps Check and all the lines turn green. */
  async function playOrderDemo(makeCtx, stopped) {
    while (!stopped()) {
      const ctx = makeCtx(); ctx.root.innerHTML = ''; demoHooks = null;
      A['conversation-order'].render(ctx);
      const stage = ctx.root; const hooks = demoHooks; if (!hooks) return;
      stage.appendChild(ctx.actions); // the Check button, so the hand can tap it
      const box = (e) => { const a = e.getBoundingClientRect(), s = stage.getBoundingClientRect(); return { x: a.left - s.left, y: a.top - s.top, w: a.width, h: a.height }; };
      const hand = ctx.el('div', 'demo-hand'); hand.appendChild(ctx.svg('handPoint')); stage.appendChild(hand);
      const go = (x, y, ms) => { hand.style.transition = 'left ' + ms + 'ms ease-in-out, top ' + ms + 'ms ease-in-out'; hand.style.left = x + 'px'; hand.style.top = y + 'px'; return wait(ms + 40); };
      const rest = { x: stage.clientWidth - 50, y: stage.clientHeight - 30 };
      hand.style.left = rest.x + 'px'; hand.style.top = rest.y + 'px';
      await wait(800); if (stopped()) return;
      const line = hooks.line(0); const f = box(line); const fx = f.x + f.w * 0.45, fy = f.y + f.h * 0.5;
      await go(fx, fy, 900); if (stopped()) return;
      hand.classList.add('press'); await wait(250);
      const ghost = line.cloneNode(true); ghost.classList.add('bub-drag', 'demo-ghost');
      ghost.style.width = f.w + 'px'; ghost.style.left = f.x + 'px'; ghost.style.top = f.y + 'px';
      stage.insertBefore(ghost, hand); line.classList.add('lifted');
      const t = box(hooks.row(0)); const dy = t.y - f.y;
      ghost.style.transition = 'top 1000ms ease-in-out'; ghost.style.top = (f.y + dy) + 'px';
      setTimeout(() => { if (!stopped()) hooks.move(0, 0); }, 500); // the other line makes room on the way up
      await go(fx, fy + dy, 1000); if (stopped()) return;
      hand.classList.remove('press'); ghost.remove(); line.classList.remove('lifted');
      await wait(500);
      const cb = hooks.check(); if (!cb) return; const c = box(cb);
      await go(c.x + c.w * 0.5, c.y + c.h * 0.4, 900); if (stopped()) return;
      hand.classList.add('press'); cb.classList.add('demo-press'); await wait(250); hand.classList.remove('press');
      hooks.done();
      await go(rest.x, rest.y, 800); await wait(2000);
    }
  }

  function addListen(ctx, parent, audio) {
    if (audio) parent.appendChild(ctx.listenButton(audio));
  }

  /** Generic one-tap choice. options: [{ text, value, cls, html }]. Returns handlers. */
  function choice(ctx, opts) {
    const box = ctx.el('div', 'options' + (opts.row ? ' row2' : ''));
    const buttons = [];
    let picked = null;
    opts.options.forEach((o) => {
      const b = ctx.el('button', 'opt' + (o.cls ? ' ' + o.cls : '')); b.type = 'button'; b.dataset.value = String(o.value);
      if (o.html) b.appendChild(o.html); else b.appendChild(ctx.el('span', 'opt-text', o.text));
      b.addEventListener('click', () => {
        if (b.classList.contains('reveal')) { ctx.next(); return; }
        if (!ctx.canAnswer() || b.disabled) return;
        const ok = String(o.value) === String(opts.answer);
        picked = b;
        mark(ctx, b, ok);
        if (ok) { buttons.forEach((x) => { x.disabled = true; }); if (opts.onRight) opts.onRight(b, o); }
        else if (opts.onWrong) opts.onWrong(b, o);
        ctx.answer(ok);
      });
      buttons.push(b); box.appendChild(b);
    });
    ctx.root.appendChild(box);
    // The Listen button sits BELOW the answer buttons in every tap-to-choose game (Andrew, 2026-11-18).
    const listen = ctx.root.querySelector('.btn.listen');
    if (listen && listen.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING) ctx.root.insertBefore(listen, box.nextSibling);
    return {
      retry() { if (picked) { unmark(picked); picked.classList.add('tried'); picked.disabled = true; picked = null; } },
      reveal() {
        buttons.forEach((b) => { b.disabled = true; unmark(b); b.classList.remove('tried'); });
        const right = buttons.find((b) => b.dataset.value === String(opts.answer));
        if (right) { right.disabled = false; right.classList.add('reveal'); mark(ctx, right, true); }
        if (opts.onReveal) opts.onReveal(right);
      }
    };
  }

  function wordsOf(sentence) { return String(sentence).trim().split(/\s+/); }

  const A = {};

  /* ---- Match: picture to word or sentence ---- */
  A['match'] = {
    icon: 'match', label: 'Match',
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      addPrompt(ctx, ctx.root, it.prompt);
      addListen(ctx, ctx.root, it.audio);
      const options = (ctx.activity.shuffle === false ? it.options : ctx.shuffle(it.options)).map((o) => ({ text: o, value: o }));
      return choice(ctx, { options, answer: it.answer });
    }
  };

  /* ---- Which word: the right word for a picture or a gap ---- */
  A['which-word'] = {
    icon: 'whichWord', label: 'Which word',
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      // Optional "clue" picture: hidden at first; a Clue button appears after a wrong tap and reveals it.
      // Their space is reserved from the start (below the choices) so nothing on screen jumps.
      const promptText = it.prompt ? it.prompt.replace(/_{2,}/g, '______') : null;
      const promptEl = addPrompt(ctx, ctx.root, null);
      // The sentence sits between two lines, the gap is a line, and the tapped word is written on it.
      let gapEl = null;
      if (promptText) {
        const pe = ctx.el('p', 'q sentence sline'); const [before, after] = promptText.split('______');
        pe.appendChild(document.createTextNode(before));
        if (after !== undefined) { gapEl = ctx.el('span', 'gapline', ''); pe.appendChild(gapEl); pe.appendChild(document.createTextNode(after)); }
        ctx.root.appendChild(pe);
      }
      const fillGap = (word, cls) => { if (!gapEl) return; gapEl.textContent = word || ''; gapEl.className = 'gapline' + (word && cls ? ' ' + cls : ''); };
      addListen(ctx, ctx.root, it.audio);
      const options = (ctx.activity.shuffle === false ? it.options : ctx.shuffle(it.options)).map((o) => ({ text: o, value: o }));
      const h = choice(ctx, { options, answer: it.answer,
        onRight(b, o) { fillGap(o.value, 'right'); },
        onReveal() { fillGap(it.answer, 'right'); },
        onWrong(b, o) { fillGap(o.value, 'wrong'); if (clueBtn && clueBtn.style.visibility === 'hidden' && clueImg.style.visibility === 'hidden') clueBtn.style.visibility = 'visible'; } });
      const retryChoice = h.retry;
      h.retry = () => { retryChoice(); fillGap(null); };
      ctx.root.appendChild(ctx.el('div', 'actions-here')); // Next / Try again go here, under Listen (Andrew, 2026-11-18)
      let clueImg = null, clueBtn = null;
      if (it.clue) {
        clueBtn = ctx.mkBtn('clue', null, '', () => { clueImg.style.visibility = 'visible'; clueBtn.style.visibility = 'hidden'; });
        clueBtn.style.visibility = 'hidden';
        clueImg = ctx.el('img', 'qimg'); clueImg.src = ctx.asset(it.clue); clueImg.alt = ''; clueImg.style.visibility = 'hidden';
        const wrap = ctx.el('div', 'clue-area'); wrap.appendChild(clueBtn); wrap.appendChild(clueImg);
        ctx.root.appendChild(wrap);
      }
      return h;
    }
  };

  /* ---- Understanding: multiple choice about the story ---- */
  A['understanding'] = {
    icon: 'understanding', label: 'Understanding',
    render(ctx) {
      const it = ctx.item;
      addStory(ctx, ctx.root);
      addImage(ctx, ctx.root, it.image);
      addPrompt(ctx, ctx.root, it.question);
      addListen(ctx, ctx.root, it.audio);
      const options = (ctx.activity.shuffle === false ? it.options : ctx.shuffle(it.options)).map((o) => ({ text: o, value: o }));
      return choice(ctx, { options, answer: it.answer });
    }
  };

  /* ---- Story question: a question about the story with picture answers (Andrew, 2026-12-03).
     The question word is coloured. Listen reads the question if it has a recording.
     A wrong tap leaves the question on screen: the tapped answer turns red with a short shake, and
     the only button is "Listen and read". It opens the story page that holds the answer, with its
     picture, sentence and Listen. Try again appears there only after the learner taps Listen, and
     brings the question back with the tried answer switched off (Andrew, 2026-12-04, his choice D2;
     earlier the same day Look again was offered only after a second wrong tap, and before that the
     story page appeared by itself after 0.7 seconds).
     item: { question, highlight, options: [{ text, image }], answer, look: story page number (1 = first), audio } ---- */
  A['story-question'] = {
    icon: 'understanding', label: 'Story question',
    render(ctx) {
      const it = ctx.item;
      const q = ctx.el('p', 'q sentence story-q');
      const hl = it.highlight && String(it.question).indexOf(it.highlight) === 0 ? it.highlight : '';
      if (hl) q.appendChild(ctx.el('span', 'qword', hl));
      q.appendChild(document.createTextNode(String(it.question).slice(hl.length)));
      ctx.root.appendChild(q);
      addListen(ctx, ctx.root, it.audio);
      const opts = ctx.activity.shuffle === false ? it.options : ctx.shuffle(it.options);
      const options = opts.map((o) => {
        const box = document.createDocumentFragment();
        if (o.image) { const img = ctx.el('img'); img.src = ctx.asset(o.image); img.alt = ''; box.appendChild(img); }
        box.appendChild(ctx.el('span', 'opt-text', o.text));
        return { html: box, value: o.text, cls: 'pic' };
      });
      const page = ctx.story && Array.isArray(ctx.story.pages) ? ctx.story.pages[(it.look || 0) - 1] : null;
      const headText = ctx.head ? ctx.head.textContent : '';
      let look = null, held = [];
      // Try again (or Show answer) waits until the learner has tapped Listen on the story page.
      const release = () => { held.forEach((b) => ctx.actions.insertBefore(b, ctx.actions.querySelector('#helpOwn'))); held = []; };
      const showLook = () => {
        if (!page || ctx.canAnswer()) return; // already tapped Try again
        Array.from(ctx.root.children).forEach((c) => { c.hidden = true; });
        look = ctx.el('div', 'look');
        if (page.image) { const img = ctx.el('img', 'qimg story-img'); img.src = ctx.asset(page.image); img.alt = ''; look.appendChild(img); }
        look.appendChild(ctx.el('p', 'q sentence story-sentence', page.text));
        if (page.audio) { const li = ctx.listenButton(page.audio); li.addEventListener('click', release); look.appendChild(li); }
        ctx.root.appendChild(look);
        if (ctx.head) ctx.head.textContent = ctx.activity.lookTitle || 'Listen and read.';
        // Help in the learner's own language: only here, after a wrong answer, and only for this question.
        const own = ctx.own && ctx.own();
        const tr = own && page.l2 && page.l2[own];
        if (tr && ctx.actions) {
          const hb = ctx.ownSpan('button', 'btn secondary help-own', ctx.ownText('helpOwn') || own); hb.type = 'button'; hb.id = 'helpOwn';
          hb.addEventListener('click', () => {
            hb.remove();
            const help = ctx.el('div', 'own-help');
            help.appendChild(ctx.ownSpan('p', 'own-sentence', tr));
            const intro = ctx.activity.intro || {};
            const i = (intro.rows || []).findIndex((r) => String(r.word).replace(/\?$/, '') === it.highlight);
            if (i >= 0) {
              const box = ctx.el('div', 'story own-meaning');
              const line = ctx.el('div'); line.appendChild(ctx.el('span', 'qword', intro.rows[i].word)); line.appendChild(document.createTextNode(' = ' + intro.rows[i].meaning));
              box.appendChild(line);
              const m = intro.l2 && intro.l2[own] && intro.l2[own].rows && intro.l2[own].rows[i];
              if (m) box.appendChild(ctx.ownSpan('div', null, m));
              help.appendChild(box);
            }
            const s = look.querySelector('.story-sentence'); s.classList.add('tight'); s.after(help);
          });
          ctx.actions.appendChild(hb);
        }
        if (!page.audio) release();
        window.scrollTo(0, 0);
      };
      const hideLook = () => {
        if (look) { look.remove(); look = null; }
        held = [];
        Array.from(ctx.root.children).forEach((c) => { c.hidden = false; });
        if (ctx.head) ctx.head.textContent = headText;
      };
      // The engine puts Try again (or Show answer) in the actions when it hears the answer. After a
      // wrong tap they are held back, and Listen and read is the only button.
      const c2 = Object.create(ctx);
      c2.answer = (ok) => {
        ctx.answer(ok);
        if (ok || !page || !ctx.actions) return;
        held = Array.from(ctx.actions.children); held.forEach((b) => b.remove());
        const lb = ctx.mkBtn('listenRead', 'listen', '', () => { lb.remove(); showLook(); }); lb.id = 'lookBtn';
        ctx.actions.appendChild(lb);
      };
      const h = choice(c2, { options, answer: it.answer, onWrong(b) { b.classList.add('shake'); } });
      const retry = h.retry, reveal = h.reveal;
      h.retry = () => { hideLook(); retry(); };
      h.reveal = () => { hideLook(); reveal(); };
      return h;
    }
  };

  /* ---- Yes/No: a statement about the story ---- */
  A['yes-no'] = {
    icon: 'yesNo', label: 'Yes or no',
    render(ctx) {
      const it = ctx.item;
      addStory(ctx, ctx.root);
      addImage(ctx, ctx.root, it.image);
      addPrompt(ctx, ctx.root, it.statement);
      addListen(ctx, ctx.root, it.audio);
      const lab = (k) => { const s = ctx.el('span', 'opt-text', ctx.t(k)); const l2 = ctx.t2(k); if (l2) { s.appendChild(ctx.el('br')); const x = ctx.el('span', 'l2', l2); x.lang = window.LITS ? window.LITS.state.lang2 : ''; s.appendChild(x); } return s; };
      return choice(ctx, { row: true, options: [
        { html: lab('yes'), value: 'yes', cls: 'big' }, { html: lab('no'), value: 'no', cls: 'big' }
      ], answer: it.answer === true || it.answer === 'yes' ? 'yes' : 'no' });
    }
  };

  /* ---- Audio true/false ---- */
  A['audio-true-false'] = {
    icon: 'ear', label: 'True or false',
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      addPrompt(ctx, ctx.root, it.prompt);
      addListen(ctx, ctx.root, it.audio);
      const lab = (k) => { const s = ctx.el('span', 'opt-text', ctx.t(k)); const l2 = ctx.t2(k); if (l2) { s.appendChild(ctx.el('br')); const x = ctx.el('span', 'l2', l2); x.lang = window.LITS ? window.LITS.state.lang2 : ''; s.appendChild(x); } return s; };
      const revealText = ctx.el('p', 'q'); revealText.hidden = true; revealText.textContent = it.text || '';
      ctx.root.appendChild(revealText);
      const h = choice(ctx, { row: true, options: [
        { html: lab('true'), value: 'true', cls: 'big green' }, { html: lab('false'), value: 'false', cls: 'big red' }
      ], answer: (it.answer === true || it.answer === 'true') ? 'true' : 'false',
        onReveal() { if (it.text) revealText.hidden = false; } });
      if (it.audio) ctx.autoplay(it.audio);
      return h;
    }
  };

  /* ---- Listen and choose: hear a sentence, pick it from three ---- */
  A['listen-choose'] = {
    icon: 'ear', label: 'Listen and choose',
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      addPrompt(ctx, ctx.root, it.prompt);
      addListen(ctx, ctx.root, it.audio);
      const all = ctx.shuffle([it.answer].concat(it.distractors || it.options || []).filter((x, i, a) => a.indexOf(x) === i));
      const h = choice(ctx, { options: all.map((o) => ({ text: o, value: o })), answer: it.answer });
      if (it.audio) ctx.autoplay(it.audio);
      return h;
    }
  };

  /* ---- Missing word: word bank gap fill ---- */
  A['missing-word'] = {
    icon: 'missingWord', label: 'Missing word',
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      const words = ctx.el('div', 'words inline sline');
      const parts = String(it.sentence).split(/_{2,}/);
      let gap = null;
      parts.forEach((p, i) => {
        if (p.trim()) { words.appendChild(ctx.el('span', 'word plain', p.trim())); words.appendChild(document.createTextNode(' ')); }
        if (i < parts.length - 1) { gap = ctx.el('span', 'word gap', '    '); words.appendChild(gap); words.appendChild(document.createTextNode(' ')); }
      });
      ctx.root.appendChild(words);
      addListen(ctx, ctx.root, it.audio);
      const bank = it.options || ctx.activity.bank || [];
      const options = (ctx.activity.shuffle === false ? bank : ctx.shuffle(bank)).map((o) => ({ text: o, value: o }));
      const setGap = (text, cls) => { if (!gap) return; gap.textContent = text; gap.className = 'word gap filled' + (cls ? ' ' + cls : ''); };
      const h = choice(ctx, { options, answer: it.answer,
        onRight: (b, o) => setGap(o.value, 'right'),
        onWrong: (b, o) => setGap(o.value, 'wrong'),
        onReveal: () => setGap(it.answer, 'right') });
      const retry = h.retry;
      h.retry = () => { retry(); if (gap) { gap.textContent = '    '; gap.className = 'word gap'; } };
      return h;
    }
  };

  /* ---- Find and fix: the sentence is shown with the wrong part in red (as on the worksheet).
     The learner looks at the picture and taps the right words; they are written over the red part. ---- */
  A['find-and-fix'] = {
    icon: 'missingWord', label: 'Find and fix',
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      addPrompt(ctx, ctx.root, it.prompt || 'Look at the picture. The red part is wrong. Choose the right words.');
      const sentence = String(it.sentence).trim();
      const wrong = String(it.wrong).trim();
      const pos = sentence.indexOf(wrong);
      const before = pos < 0 ? '' : sentence.slice(0, pos);
      const after = pos < 0 ? '' : sentence.slice(pos + wrong.length);
      // The wrong part may carry the full stop ("basket.") - keep punctuation outside the red part.
      const tail = (wrong.match(/[.,!?]+$/) || [''])[0];
      const core = tail ? wrong.slice(0, wrong.length - tail.length) : wrong;
      const pe = ctx.el('p', 'q sentence sline');
      pe.appendChild(document.createTextNode(before));
      const spot = ctx.el('span', 'fixspot', core);
      pe.appendChild(spot);
      pe.appendChild(document.createTextNode(tail + after));
      ctx.root.appendChild(pe);
      const setSpot = (text, cls) => { spot.textContent = text; spot.className = 'fixspot' + (cls ? ' ' + cls : ''); };
      addListen(ctx, ctx.root, it.audio);
      const all = it.options.includes(it.answer) ? it.options.slice() : it.options.concat([it.answer]);
      const bank = ctx.activity.shuffle === false ? all : ctx.shuffle(all);
      const h = choice(ctx, { options: bank.map((o) => ({ text: o, value: o })), answer: it.answer,
        onRight(b, o) { setSpot(o.value, 'right'); },
        onWrong(b, o) { setSpot(o.value, 'wrong'); },
        onReveal() { setSpot(it.answer, 'right'); } });
      const retryChoice = h.retry;
      h.retry = () => { retryChoice(); setSpot(core, ''); };
      return h;
    }
  };

  /* ---- Word order: tap word tiles to build the sentence on ONE line (like Spell it), then Check ---- */
  A['word-order'] = {
    icon: 'wordOrder', label: 'Word order',
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      addPrompt(ctx, ctx.root, it.prompt);
      const target = wordsOf(it.sentence);
      const n = target.length;
      const words = target.map((w, i) => ({ id: i, text: w }));
      const extra = (it.distractors || []).map((w, i) => ({ id: 100 + i, text: w }));
      // Word tiles sit in a fixed pool and never move. A tapped word goes grey and is added to the sentence,
      // which stays on one fixed-height line. Undo takes back the last word; Check marks the sentence.
      const tiles = ctx.shuffle(words.concat(extra));
      let line = [];
      let locked = false;
      const lineBox = ctx.el('div', 'line wo-line'); lineBox.id = 'wordLine';
      const lineText = ctx.el('span', 'wo-text'); lineBox.appendChild(lineText);
      const poolBox = ctx.el('div', 'wo-pool'); poolBox.id = 'wordPool';
      // Small Undo at the top right, just above the sentence line, so a wrong tap can be undone at once (Andrew, 2026-11-18).
      const top = ctx.el('div', 'wo-top');
      const undoTop = ctx.el('button', 'iconbtn wo-undo'); undoTop.type = 'button'; undoTop.id = 'undoTopBtn';
      undoTop.appendChild(ctx.svg('undo')); undoTop.setAttribute('aria-label', ctx.t('undo')); undoTop.title = ctx.t('undo');
      undoTop.addEventListener('click', () => { if (locked || !ctx.canAnswer() || !line.length) return; line.pop(); refresh(); });
      top.appendChild(undoTop);
      ctx.root.appendChild(top); ctx.root.appendChild(lineBox); ctx.root.appendChild(poolBox);
      const tileBtns = tiles.map((tile) => {
        const t = ctx.el('button', 'tile word', tile.text); t.type = 'button';
        t.addEventListener('click', () => {
          if (locked || !ctx.canAnswer() || line.length >= n || line.includes(tile)) return;
          line.push(tile); refresh();
        });
        poolBox.appendChild(t); return t;
      });
      const undo = ctx.mkBtn('undo', null, '', () => { if (locked || !ctx.canAnswer() || !line.length) return; line.pop(); refresh(); });
      undo.id = 'undoBtn';
      const confirm = ctx.mkBtn('check', 'confirm', 'good', () => {
        if (locked || !ctx.canAnswer() || line.length !== n) return;
        const ok = line.map((t) => t.text).join(' ') === target.join(' ');
        locked = true; lineBox.classList.add(ok ? 'right' : 'wrong');
        refresh(); ctx.answer(ok);
      });
      confirm.id = 'confirmBtn';
      addListen(ctx, ctx.root, it.audio); // Listen sits under the word tiles, above Undo / Check (Andrew, 2026-11-18)
      const actions = ctx.el('div', 'spell-actions'); actions.appendChild(undo); actions.appendChild(confirm);
      ctx.root.appendChild(actions);
      // One font size for the whole sentence, so the line never changes height or size while words are added.
      function fit() {
        lineText.style.fontSize = '20px';
        const probe = ctx.el('span', 'wo-text', target.join(' '));
        probe.style.position = 'absolute'; probe.style.visibility = 'hidden'; probe.style.fontSize = '20px';
        lineBox.appendChild(probe);
        const avail = lineBox.clientWidth - 20, w = probe.offsetWidth;
        probe.remove();
        if (w > 0 && avail > 0) lineText.style.fontSize = Math.max(11, Math.min(22, 20 * avail / w)) + 'px';
      }
      function refresh() {
        lineText.textContent = line.map((t) => t.text).join(' ');
        tiles.forEach((tile, i) => { const used = line.includes(tile); tileBtns[i].classList.toggle('used', used); tileBtns[i].disabled = used || locked; });
        undo.disabled = locked || !line.length;
        confirm.disabled = locked || line.length !== n;
      }
      fit(); refresh();
      return {
        retry() { locked = false; line = []; lineBox.classList.remove('wrong'); refresh(); },
        reveal() {
          locked = true; line = words.slice(); refresh();
          tileBtns.forEach((b) => { b.disabled = true; });
          lineBox.classList.remove('wrong'); lineBox.classList.add('right');
        }
      };
    }
  };

  /* ---- Spell it: build a word from letter tiles (checks when complete) ---- */
  A['spell-it'] = {
    icon: 'spell', label: 'Spell it',
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      addPrompt(ctx, ctx.root, it.prompt);
      const word = String(it.word);
      const letters = word.split('').map((c, i) => ({ id: i, text: c }));
      const extra = String(it.extra || '').split('').filter(Boolean).map((c, i) => ({ id: 100 + i, text: c }));
      // Letters sit in a fixed grid (two rows at most) and never move. A tapped letter goes grey and is added
      // to the word, which stays on one row. Undo takes back the last letter; Check marks the word.
      const tiles = ctx.shuffle(letters.concat(extra));
      let line = [];      // tiles chosen so far, in order
      let locked = false; // true once the word has been checked
      const slotsN = Math.max(13, word.length); // same box size for every word
      const lineBox = ctx.el('div', 'line spell-line'); lineBox.id = 'spellLine';
      const poolBox = ctx.el('div', 'spell-pool'); poolBox.id = 'spellPool';
      ctx.root.appendChild(lineBox); ctx.root.appendChild(poolBox);
      const tileBtns = tiles.map((tile) => {
        const t = ctx.el('button', 'tile letter', tile.text); t.type = 'button';
        t.addEventListener('click', () => {
          if (locked || !ctx.canAnswer() || line.length >= word.length || line.includes(tile)) return;
          line.push(tile); refresh();
        });
        poolBox.appendChild(t); return t;
      });
      const undo = ctx.mkBtn('undo', null, '', () => { if (locked || !ctx.canAnswer() || !line.length) return; line.pop(); refresh(); });
      undo.id = 'undoBtn';
      const confirm = ctx.mkBtn('check', 'confirm', 'good', () => {
        if (locked || !ctx.canAnswer() || line.length !== word.length) return;
        const ok = line.map((t) => t.text).join('') === word;
        locked = true; lineBox.classList.add(ok ? 'right' : 'wrong');
        refresh(); ctx.answer(ok);
      });
      confirm.id = 'confirmBtn';
      addListen(ctx, ctx.root, it.audio); // Listen sits under the letter tiles, above Undo / Check (Andrew, 2026-11-18)
      const actions = ctx.el('div', 'spell-actions'); actions.appendChild(undo); actions.appendChild(confirm);
      ctx.root.appendChild(actions);
      function refresh() {
        lineBox.innerHTML = '';
        for (let i = 0; i < word.length; i++) {
          const box = ctx.el('span', 'spell-box' + (line[i] ? ' filled' : ''), line[i] ? line[i].text : '');
          box.style.flex = '0 0 calc((100% - ' + ((slotsN - 1) * 4) + 'px) / ' + slotsN + ')';
          lineBox.appendChild(box);
        }
        tiles.forEach((tile, i) => { const used = line.includes(tile); tileBtns[i].classList.toggle('used', used); tileBtns[i].disabled = used || locked; });
        undo.disabled = locked || !line.length;
        confirm.disabled = locked || line.length !== word.length;
      }
      refresh();
      return {
        retry() { locked = false; line = []; lineBox.classList.remove('wrong'); refresh(); },
        reveal() {
          locked = true; line = letters.slice(); refresh();
          tileBtns.forEach((b) => { b.disabled = true; b.classList.add('used'); });
          lineBox.classList.remove('wrong'); lineBox.classList.add('right');
        }
      };
    }
  };

  /* ---- Person / place / thing: sort each word into a category ---- */
  A['sort'] = {
    icon: 'sort', label: 'Person, place or thing',
    render(ctx) {
      const it = ctx.item;
      const cats = it.categories || ctx.activity.categories || ['Person', 'Place', 'Thing'];
      addImage(ctx, ctx.root, it.image);
      addPrompt(ctx, ctx.root, it.word || it.prompt);
      addListen(ctx, ctx.root, it.audio);
      return choice(ctx, { options: cats.map((c) => ({ text: c, value: c })), answer: it.answer });
    }
  };

  /* ---- Conversation order: drag the lines into order (Andrew, 2026-12-06) ----
     The numbers 1, 2, 3 ... stay still on the left; the lines start mixed up beside them. The learner drags
     a line to any number (the others make room), or taps one line and then another to swap them, then
     presses Check. Lines in the right place turn green and stay put; the others turn red. Try again lets
     only the red ones move. item: { lines: [{ speaker, text, audio }], audio } in the right order. */
  A['conversation-order'] = {
    icon: 'conversation', label: 'Conversation',
    // The Watch screen (app.js showDemo): a hand drags a line up into place, then taps Check.
    demo(makeCtx, stopped) { playOrderDemo(makeCtx, stopped); },
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      if (it.prompt) addPrompt(ctx, ctx.root, it.prompt); // no default: the title says it and the Watch screen shows it, and 5 lines must fit
      const lines = (it.lines || []).map((l, i) => (typeof l === 'string' ? { text: l, id: i } : Object.assign({}, l, { id: i })));
      const n = lines.length;
      const list = ctx.el('div', 'convo olist'); list.id = 'convoList'; ctx.root.appendChild(list);
      addListen(ctx, ctx.root, it.audio); // the whole part, under the lines (optional)
      // start mixed up, never already in order
      let order = lines.map((l) => l.id);
      for (let k = 0; k < 20 && order.every((id, pos) => id === pos); k++) order = ctx.shuffle(order);
      const fixed = new Set(); let sel = null; let checked = false;
      const rows = [];
      const els = lines.map((l) => {
        const b = ctx.el('div', 'opt oline'); b.dataset.id = l.id;
        const grip = ctx.el('span', 'grip'); grip.appendChild(ctx.svg('grip')); b.appendChild(grip);
        const tx = ctx.el('span', 'opt-text');
        if (l.speaker) tx.appendChild(ctx.el('span', 'speaker', l.speaker + ': '));
        tx.appendChild(document.createTextNode(l.text));
        b.appendChild(tx);
        // one fixed-width place at the end: the small listen button, or the cross / tick in its place
        const end = ctx.el('span', 'convo-end');
        if (l.audio) end.appendChild(ctx.listenButton(l.audio, true));
        b.appendChild(end);
        return b;
      });
      for (let pos = 0; pos < n; pos++) {
        const r = ctx.el('div', 'orow'); r.appendChild(ctx.el('span', 'onum', String(pos + 1)));
        list.appendChild(r); rows.push(r);
      }
      function place() {
        order.forEach((id, pos) => { const r = rows[pos]; if (r.children[1] !== els[id]) { if (r.children[1]) r.removeChild(r.children[1]); r.appendChild(els[id]); } });
      }
      place();
      function mark(b, ok) {
        b.classList.add(ok ? 'right' : 'wrong');
        const end = b.querySelector('.convo-end'); end.classList.add('marked');
        const m = ctx.el('span', 'opt-mark'); m.appendChild(ctx.svg(ok ? 'tick' : 'cross')); end.appendChild(m);
      }
      function unmark(b) {
        b.classList.remove('wrong', 'right');
        const end = b.querySelector('.convo-end'); end.classList.remove('marked');
        const m = end.querySelector('.opt-mark'); if (m) m.remove();
      }
      const canMove = (id) => ctx.canAnswer() && !checked && !fixed.has(id);
      function moveTo(id, pos) { // take the line out, put it at pos; lines already green keep their place
        const free = order.filter((x) => x !== id && !fixed.has(x));
        const slots = []; for (let k = 0; k < n; k++) if (!fixed.has(order[k])) slots.push(k);
        const at = slots.indexOf(pos); if (at < 0) return;
        free.splice(at, 0, id);
        slots.forEach((k, idx) => { order[k] = free[idx]; });
        place();
      }
      function swap(a, b) { const pa = order.indexOf(a), pb = order.indexOf(b); order[pa] = b; order[pb] = a; place(); }
      function deselect() { if (sel !== null) { els[sel].classList.remove('sel'); sel = null; } }
      els.forEach((b, id) => {
        // window listeners, not pointer capture: the line itself moves between rows while it is dragged
        b.addEventListener('pointerdown', (e) => {
          if (!canMove(id) || e.target.closest('.minilisten')) return;
          const sx = e.clientX, sy = e.clientY; let ghost = null, top0 = 0;
          const move = (ev) => {
            const dy = ev.clientY - sy;
            if (!ghost && Math.hypot(ev.clientX - sx, dy) > 10) {
              deselect();
              const r = b.getBoundingClientRect();
              ghost = b.cloneNode(true); ghost.classList.add('bub-drag'); ghost.style.width = r.width + 'px';
              ghost.style.left = r.left + 'px'; top0 = r.top; document.body.appendChild(ghost); b.classList.add('lifted');
            }
            if (!ghost) return;
            ev.preventDefault();
            ghost.style.top = (top0 + dy) + 'px';
            // the row under the finger, if its line can move, becomes this line's place
            let best = -1, bd = Infinity;
            rows.forEach((r, pos) => { const rr = r.getBoundingClientRect(); const d = Math.abs(ev.clientY - (rr.top + rr.height / 2)); if (d < bd) { bd = d; best = pos; } });
            if (best >= 0 && !fixed.has(order[best]) && order.indexOf(id) !== best) moveTo(id, best);
          };
          const up = (ev) => {
            window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
            if (ghost) { ghost.remove(); b.classList.remove('lifted'); return; }
            if (ev.type === 'pointercancel') return;
            // a tap: choose this line, then tap another to swap them
            if (sel === null) { sel = id; b.classList.add('sel'); }
            else if (sel === id) deselect();
            else { const a = sel; deselect(); swap(a, id); }
          };
          window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
        });
      });
      function check() {
        if (!ctx.canAnswer() || checked) return;
        deselect();
        const ok = order.every((id, pos) => id === pos);
        order.forEach((id, pos) => { const b = els[id]; unmark(b); if (id === pos) { fixed.add(id); b.classList.add('fixed'); if (!ok) mark(b, true); } else mark(b, false); });
        if (ok) { // all green; the tick and the points go in the last line, as in the other tap-to-choose games
          els.forEach((b) => b.classList.add('right'));
          mark(els[order[n - 1]], true);
        } else checked = true;
        ctx.answer(ok);
      }
      function addCheck() {
        const cb = ctx.mkBtn('check', 'tick', '', check); cb.id = 'orderCheck'; ctx.actions.appendChild(cb);
      }
      addCheck();
      demoHooks = {
        line: (id) => els[id], row: (pos) => rows[pos], check: () => ctx.actions.querySelector('#orderCheck'),
        move: (id, pos) => moveTo(id, pos),
        done: () => { order.forEach((id) => { const b = els[id]; b.classList.add('right'); }); mark(els[order[n - 1]], true); }
      };
      return {
        retry() { // only the red lines can move now
          checked = false;
          order.forEach((id) => { if (!fixed.has(id)) unmark(els[id]); });
          addCheck();
        },
        reveal() {
          order = lines.map((l) => l.id); checked = true; place();
          els.forEach((b) => { unmark(b); b.classList.add('reveal'); });
        }
      };
    }
  };

  /* ---- Speech bubble: put the right words in the empty bubble in a comic frame (Andrew, 2026-12-05) ----
     item: { image, slot: { x, y, w, tail }, given: [{ text, x, y, w, tail }], options: [{ text, audio }], answer, audio }
     x, y, w are % of the picture (left, top, width); tail is 'left' or 'right' (which end of the bubble points
     at the speaker). The learner drags a bubble into the empty one, or just taps it. */
  A['speech-bubble'] = {
    icon: 'conversation', label: 'Speech bubble',
    // The Watch screen (app.js showDemo): a hand drags the right bubble into the empty one, on a loop.
    demo(makeCtx, stopped) {
      playDemo('speech-bubble', makeCtx, stopped, (stage, it) => [Array.from(stage.querySelectorAll('.bub')).find((b) => b.dataset.value === it.answer), stage.querySelector('.bslot.empty')]);
    },
    render(ctx) {
      const it = ctx.item;
      const fr = ctx.el('div', 'bframe');
      const img = ctx.el('img'); img.src = ctx.asset(it.image); img.alt = ''; fr.appendChild(img);
      const place = (b, g) => { b.style.left = g.x + '%'; b.style.top = g.y + '%'; b.style.width = (g.w || 48) + '%'; b.classList.add('tail-' + (g.tail || 'left')); };
      (it.given || []).forEach((g) => { const b = ctx.el('div', 'bslot given'); b.appendChild(ctx.el('span', 'opt-text', g.text)); place(b, g); fr.appendChild(b); });
      const slot = ctx.el('div', 'bslot empty'); place(slot, it.slot || {}); fr.appendChild(slot);
      ctx.root.appendChild(fr);
      const box = ctx.el('div', 'options bubbles'); ctx.root.appendChild(box);
      const opts = it.shuffle === false || ctx.activity.shuffle === false ? it.options.slice() : ctx.shuffle(it.options.slice());
      const buttons = []; let picked = null;
      function fill(text, cls) {
        slot.innerHTML = ''; slot.classList.remove('empty', 'hot'); slot.classList.add('opt', cls);
        // the words and the tick need more room than the empty bubble: widen it, keeping it inside the picture
        const g = it.slot || {}; const w = g.fw || Math.max(g.w || 48, 62); // fw: a set width for the filled bubble, so it stays by its speaker
        slot.style.width = w + '%'; slot.style.left = Math.max(1, Math.min(g.x, 99 - w)) + '%';
        slot.appendChild(ctx.el('span', 'opt-text', text));
        if (cls === 'right' || cls === 'reveal') { const m = ctx.el('span', 'opt-mark'); m.appendChild(ctx.svg('tick')); slot.appendChild(m); }
      }
      demoHooks = { fill: () => { buttons.forEach((x) => x.classList.add('used')); fill(it.answer, 'right'); } };
      function choose(b, o) {
        if (!ctx.canAnswer() || b.disabled) return;
        if (o.text === it.answer) {
          buttons.forEach((x) => { x.disabled = true; x.classList.add('used'); });
          fill(o.text, 'right'); ctx.answer(true);
        } else { picked = b; markBub(b); ctx.answer(false); }
      }
      function markBub(b) {
        b.classList.add('wrong'); const e = b.querySelector('.convo-end'); e.classList.add('marked');
        const m = ctx.el('span', 'opt-mark'); m.appendChild(ctx.svg('cross')); e.appendChild(m);
      }
      function unmarkBub(b) {
        b.classList.remove('wrong'); const e = b.querySelector('.convo-end'); e.classList.remove('marked');
        const m = e.querySelector('.opt-mark'); if (m) m.remove();
      }
      opts.forEach((o) => {
        const b = ctx.el('button', 'opt bub'); b.type = 'button'; b.dataset.value = o.text;
        b.appendChild(ctx.el('span', 'opt-text', o.text));
        const endBox = ctx.el('span', 'convo-end'); // the listen button, or the cross in its place, so the words never re-wrap
        if (o.audio) endBox.appendChild(ctx.listenButton(o.audio, true));
        b.appendChild(endBox);
        let start = null, ghost = null, dragged = false;
        const over = (e) => { const r = slot.getBoundingClientRect(); const m = 24; return e.clientX > r.left - m && e.clientX < r.right + m && e.clientY > r.top - m && e.clientY < r.bottom + m; };
        b.addEventListener('pointerdown', (e) => {
          if (e.target.closest('.minilisten') || !ctx.canAnswer() || b.disabled) return;
          start = { x: e.clientX, y: e.clientY }; dragged = false;
          try { b.setPointerCapture(e.pointerId); } catch (_) { /* old browsers */ }
        });
        b.addEventListener('pointermove', (e) => {
          if (!start) return;
          if (!dragged && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 10) return;
          if (!dragged) {
            dragged = true; const r = b.getBoundingClientRect();
            ghost = b.cloneNode(true); ghost.classList.add('bub-drag'); ghost.style.width = r.width + 'px';
            ghost.dataset.dx = String(start.x - r.left); ghost.dataset.dy = String(start.y - r.top);
            document.body.appendChild(ghost); b.classList.add('lifted');
          }
          ghost.style.left = (e.clientX - Number(ghost.dataset.dx)) + 'px'; ghost.style.top = (e.clientY - Number(ghost.dataset.dy)) + 'px';
          slot.classList.toggle('hot', slot.classList.contains('empty') && over(e));
          e.preventDefault();
        });
        const end = (e, cancel) => {
          if (!start) return;
          start = null; slot.classList.remove('hot');
          if (ghost) { ghost.remove(); ghost = null; b.classList.remove('lifted'); }
          if (dragged && !cancel && over(e)) choose(b, o);
        };
        b.addEventListener('pointerup', (e) => end(e, false));
        b.addEventListener('pointercancel', (e) => end(e, true));
        b.addEventListener('click', (e) => { if (e.target.closest('.minilisten')) return; if (dragged) { dragged = false; return; } choose(b, o); });
        buttons.push(b); box.appendChild(b);
      });
      addListen(ctx, ctx.root, it.audio); // the line of this frame, under the bubbles as in the other tap-to-choose games
      return {
        retry() { if (picked) { unmarkBub(picked); picked.classList.add('tried'); picked.disabled = true; picked = null; } },
        reveal() { buttons.forEach((x) => { x.disabled = true; x.classList.add('used'); unmarkBub(x); }); fill(it.answer, 'reveal'); }
      };
    }
  };

  /* ---- Capital letters: tap the words that need a capital, then where the full stop goes ---- */
  A['capital-letters'] = {
    icon: 'capitals', label: 'Capital letters',
    render(ctx) {
      const it = ctx.item;
      addImage(ctx, ctx.root, it.image);
      const raw = wordsOf(it.sentence);
      const words = raw.map((w, i) => {
        const core = w.replace(/[.!?]+$/, '');
        return { i, show: core.toLowerCase(), cap: /^[A-Z]/.test(core), stop: /[.!?]$/.test(w), punct: (w.match(/[.!?]$/) || ['.'])[0], capDone: false, stopDone: false };
      });
      const needCaps = words.filter((w) => w.cap).length;
      const needStops = words.filter((w) => w.stop).length;
      let stage = needCaps ? 'caps' : 'stops';
      const prompt = ctx.el('p', 'q'); ctx.root.appendChild(prompt);
      const box = ctx.el('div', 'words'); ctx.root.appendChild(box);
      addListen(ctx, ctx.root, it.audio);
      let lastWrong = null;
      const btns = [];
      function text(w) { return (w.capDone ? w.show.charAt(0).toUpperCase() + w.show.slice(1) : w.show) + (w.stopDone ? w.punct : ''); }
      function setPrompt() {
        if (stage === 'caps') {
          const left = needCaps - words.filter((w) => w.capDone).length;
          prompt.textContent = it.prompt || ('Tap the ' + (left === 1 ? 'word that needs' : left + ' words that need') + ' a capital letter.');
        } else {
          prompt.textContent = it.prompt2 || (needStops === 1 ? 'Tap the last word. Where does the full stop go?' : 'Tap the words where the full stops go.');
        }
      }
      function render() {
        box.innerHTML = ''; btns.length = 0;
        words.forEach((w) => {
          const b = ctx.el('button', 'word', text(w)); b.type = 'button';
          if (w.capDone || w.stopDone) b.classList.add('right');
          b.addEventListener('click', () => {
            if (!ctx.canAnswer()) return;
            if (stage === 'caps') {
              if (w.cap && !w.capDone) { w.capDone = true; render(); if (words.every((x) => !x.cap || x.capDone)) { stage = needStops ? 'stops' : 'done'; } setPrompt(); if (stage === 'done') ctx.answer(true); }
              else { lastWrong = b; b.classList.add('wrong'); ctx.answer(false); }
            } else if (stage === 'stops') {
              if (w.stop && !w.stopDone) { w.stopDone = true; render(); if (words.every((x) => !x.stop || x.stopDone)) { stage = 'done'; ctx.answer(true); } }
              else { lastWrong = b; b.classList.add('wrong'); ctx.answer(false); }
            }
          });
          btns.push(b); box.appendChild(b);
        });
      }
      setPrompt(); render();
      return {
        retry() { if (lastWrong) { lastWrong.classList.remove('wrong'); lastWrong = null; } },
        reveal() { words.forEach((w) => { w.capDone = w.cap; w.stopDone = w.stop; }); stage = 'done'; render(); btns.forEach((b) => { b.disabled = true; }); prompt.textContent = it.sentence; }
      };
    }
  };

  window.ACTIVITIES = A;
})();
