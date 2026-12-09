#!/usr/bin/env python3
"""Build a unit's games file from its unit file.

    python3 pipeline/build.py <unit>            write units/<unit>/unit.json, copy media, write the design note
    python3 pipeline/build.py <unit> --check    change nothing; fail if the result differs from the live unit.json

Reads   content/<unit>/unit.yaml
Writes  units/<unit>/unit.json      the file the homework page reads (format: units/README.md)
        content/<unit>/design.md    the design note Andrew reviews

Rules this script holds to (see pipeline/README.md):
  * A game is built only when its status is `live` or `approved`. `proposed` games appear in the
    design note and nowhere else.
  * A recipe only rearranges what the unit file says. It never invents words, answers or sentences.
  * No app file (js/, css/, sw.js, strings.json) is touched.
Needs PyYAML (pip install pyyaml).
"""
import json
import re
import shutil
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
BUILT = ('live', 'approved')
SUPPORTS = ('picture', 'audio', 'clue')


class BuildError(Exception):
    pass


def need(cond, msg):
    if not cond:
        raise BuildError(msg)


# --------------------------------------------------------------------------- recipes
# Each recipe returns one activity in the exact shape and key order the page already uses.
# MECHANIC says how the game plays. It is read from js/activities.js, not assumed; if the app
# code changes, change it here too.

def _word(unit, w, where):
    need(w in unit['words'], f'{where}: "{w}" is not in the unit file\'s words')
    return unit['words'][w]


def _sentence(unit, key, where):
    need(key in unit['sentences'], f'{where}: sentence "{key}" is not in the unit file\'s sentences')
    return unit['sentences'][key]


def match_words(unit, g, where):
    items = []
    for w in g['words']:
        items.append({'image': _word(unit, w, where)['image'], 'options': list(g['options']), 'answer': w})
    return {'type': 'match', 'title': g['title'], 'items': items}


def match_sentences(unit, g, where):
    options = [_sentence(unit, it['sentence'], where)['text'] for it in g['items']]
    items = [{'image': it['image'], 'options': list(options),
              'answer': _sentence(unit, it['sentence'], where)['text']} for it in g['items']]
    return {'type': 'match', 'title': g['title'], 'items': items}


def which_word(unit, g, where):
    items = []
    for it in g['items']:
        s = _sentence(unit, it['sentence'], where)
        gap = it['gap']
        need(s['text'].count(gap) == 1,
             f'{where}: "{gap}" must appear exactly once in "{s["text"]}" to make the gap')
        item = {'prompt': s['text'].replace(gap, '___'), 'options': list(g['options']), 'answer': gap}
        if 'clue' in g.get('supports', []):
            need(s.get('picture'), f'{where}: sentence "{it["sentence"]}" needs a picture for the Clue')
            item['clue'] = s['picture']
        if 'audio' in g.get('supports', []):
            need(s.get('audio'), f'{where}: sentence "{it["sentence"]}" has no audio')
            item['audio'] = s['audio']
        items.append(item)
    return {'type': 'which-word', 'title': g['title'], 'items': items}


def spell_it(unit, g, where):
    items = []
    for w in g['words']:
        need(' ' not in w, f'{where}: "{w}" has a space; Spell it cannot show two-word items')
        d = _word(unit, w, where)
        item = {'word': w}
        if 'picture' in g.get('supports', []):
            item['image'] = d['image']
        if 'audio' in g.get('supports', []):
            item['audio'] = d['audio']
        items.append(item)
    return {'type': 'spell-it', 'title': g['title'], 'items': items}


def word_order(unit, g, where):
    items = []
    for key in g['sentences']:
        s = _sentence(unit, key, where)
        item = {'sentence': s['text']}
        if 'audio' in g.get('supports', []):
            need(s.get('audio'), f'{where}: sentence "{key}" has no audio')
            item['audio'] = s['audio']
        items.append(item)
    return {'type': 'word-order', 'title': g['title'], 'items': items}


def missing_word(unit, g, where):
    items = []
    for it in g['items']:
        item = {'sentence': it['sentence'], 'answer': it['answer']}
        for k in ('image', 'audio'):
            if k in it:
                item[k] = it[k]
        items.append(item)
    return {'type': 'missing-word', 'title': g['title'], 'bank': list(g['bank']), 'items': items}


def find_and_fix(unit, g, where):
    items = []
    for it in g['items']:
        item = {'sentence': it['sentence'], 'wrong': it['wrong'], 'options': list(g['options']), 'answer': it['answer']}
        for k in ('image', 'audio'):
            if k in it:
                item[k] = it[k]
        items.append(item)
    return {'type': 'find-and-fix', 'title': g['title'], 'items': items}


def choose_answer(unit, g, where):
    items = []
    for it in g['items']:
        item = {'question': it['question'], 'options': [it['answer']] + list(it['wrong']), 'answer': it['answer']}
        for k in ('image', 'audio'):
            if k in it:
                item[k] = it[k]
        items.append(item)
    return {'type': 'understanding', 'title': g['title'], 'items': items}


def story_questions(unit, g, where):
    pages = (unit.get('story') or {}).get('pages') or []
    items = []
    for it in g['items']:
        need(1 <= it['look'] <= len(pages), f'{where}: "{it["question"]}" looks at story page {it["look"]}, which does not exist')
        need(it['question'].startswith(it['highlight']), f'{where}: "{it["question"]}" does not start with "{it["highlight"]}"')
        item = {'question': it['question'], 'highlight': it['highlight'],
                'options': [{'text': o['text'], 'image': o['image']} for o in it['options']],
                'answer': it['answer'], 'look': it['look']}
        if 'audio' in it:
            item['audio'] = it['audio']
        items.append(item)
    act = {'type': 'story-question', 'title': g['title']}
    if g.get('intro'):
        intro = g['intro']
        need(intro.get('text') and intro.get('rows'), f'{where}: intro needs text and rows')
        for code, tr in (intro.get('l2') or {}).items():
            need(len(tr.get('rows', [])) == len(intro['rows']), f'{where}: intro l2 "{code}" needs one line for each row')
        act['intro'] = intro
    act['items'] = items
    return act


def comic_intro(conv, g, where):
    """The comic, one frame at a time with its lines, before a conversation game (Andrew, 2026-12-05)."""
    frames = []
    for f in g['comic']:
        need(f.get('image') and f.get('lines'), f'{where}: each comic frame needs image and lines')
        lines = []
        for n in f['lines']:
            need(1 <= n <= len(conv), f'{where}: comic frame {f["image"]}: there is no conversation line {n}')
            c = conv[n - 1]
            lines.append({k: c[k] for k in ('speaker', 'text', 'audio') if k in c})
        frames.append({'image': f['image'], 'lines': lines})
    return {'title': g.get('comic_title', 'Listen and read.'), 'comic': frames}


def conversation_order(unit, g, where):
    conv = unit.get('conversation') or []
    items = []
    for group in g['groups']:
        # a group is a list of line numbers, or {lines: [...], audio: file} when the part has its own recording
        part = group if isinstance(group, dict) else {'lines': group}
        lines = []
        for n in part['lines']:
            need(1 <= n <= len(conv), f'{where}: there is no conversation line {n}')
            c = conv[n - 1]
            line = {'speaker': c['speaker'], 'text': c['text']}
            if 'audio' in g.get('supports', []):
                need(c.get('audio'), f'{where}: conversation line {n} has no audio')
                line['audio'] = c['audio']
            lines.append(line)
        item = {'lines': lines}
        if part.get('audio'):
            item['audio'] = part['audio']
        items.append(item)
    act = {'type': 'conversation-order', 'title': g['title']}
    if g.get('demo', True):  # the Watch screen before part 1 and the Show me button (Andrew, 2026-12-06)
        act['demo'] = True
    if g.get('comic'):
        act['intro'] = comic_intro(conv, g, where)
    act['items'] = items
    return act


def speech_bubbles(unit, g, where):
    conv = unit.get('conversation') or []
    def line(n):
        need(1 <= n <= len(conv), f'{where}: there is no conversation line {n}')
        return conv[n - 1]
    def spot(d, what):
        need(all(k in d for k in ('x', 'y')) and d.get('tail', 'left') in ('left', 'right'),
             f'{where}: {what} needs x and y (and tail left or right)')
        return {k: d[k] for k in ('x', 'y', 'w', 'fw', 'tail') if k in d}
    items = []
    for f in g['frames']:
        ans = line(f['line'])
        item = {'image': f['image'], 'slot': spot(f['slot'], f'frame {f["image"]} slot')}
        if f.get('given'):
            item['given'] = [dict(text=line(gv['line'])['text'], **spot(gv, f'frame {f["image"]} given bubble')) for gv in f['given']]
        item['options'] = [{k: c[k] for k in ('text', 'audio') if k in c} for c in [ans] + [line(n) for n in f['others']]]
        item['answer'] = ans['text']
        if 'audio' in g.get('supports', []):
            need(ans.get('audio'), f'{where}: conversation line {f["line"]} has no audio')
            item['audio'] = ans['audio']
        items.append(item)
    act = {'type': 'speech-bubble', 'title': g['title']}
    if g.get('demo', True):  # the Watch screen before question 1 and the Show me button (Andrew, 2026-12-06)
        act['demo'] = True
    if g.get('comic'):
        act['intro'] = comic_intro(conv, g, where)
    act['items'] = items
    return act


RECIPES = {
    'match-words': (match_words, 'Match, picture to word',
                    'Sees a picture and taps one of the words.',
                    'One picture at the top and a list of word buttons. Tapping a word answers.'),
    'match-sentences': (match_sentences, 'Match, picture to sentence',
                        'Sees a picture and taps the sentence that goes with it.',
                        'One picture at the top and a list of sentence buttons. Tapping a sentence answers.'),
    'which-word': (which_word, 'Which word',
                   'Sees a sentence with a gap and taps the word that fills it.',
                   'The gap is a line in the sentence. The tapped word is written on the line, green if right and red if wrong.'),
    'spell-it': (spell_it, 'Spell it',
                 'Taps letter tiles to build the word, then taps Check.',
                 'Empty boxes for the word and a grid of letter tiles. A tapped letter fills the next box and its tile goes grey.'),
    'word-order': (word_order, 'Word order',
                   'Taps word tiles to build the sentence, then taps Check.',
                   'An empty line and a pool of word tiles. A tapped word joins the line and its tile goes grey. The first word keeps its capital and the last keeps its full stop.'),
    'missing-word': (missing_word, 'Missing word',
                     'Sees a sentence with a gap and taps a word from the word bank.',
                     'The gap is a line in the sentence. The tapped word is written on the line, green if right and red if wrong.'),
    'find-and-fix': (find_and_fix, 'Find and fix',
                     'Sees a sentence with the wrong part in red and taps the right words.',
                     'The wrong part is red and underlined. The tapped words are written over it, green if right and red if wrong.'),
    'choose-answer': (choose_answer, 'Choose the answer',
                      'Reads a question and taps one of the answers.',
                      'A question at the top and a list of answer buttons. Tapping one answers.'),
    'story-questions': (story_questions, 'Story question',
                        'Sees a question about the story and taps one of three pictures.',
                        'The question word is coloured. Each answer is a picture with its words. After a wrong tap the game shows the story page that holds the answer, with its picture, sentence and Listen; Try again brings the question back.'),
    'speech-bubbles': (speech_bubbles, 'Speech bubble',
                       'Sees a comic frame with an empty speech bubble and puts the right words in it.',
                       'The empty bubble is next to the person who speaks. The learner drags one of the bubbles under the picture into it, or taps it. A wrong bubble turns red. A right one stays in the picture, green. Each bubble has its own small listen button, and Listen plays the line of this frame.'),
    'conversation-order': (conversation_order, 'Conversation order',
                           'Sees the lines of a conversation mixed up beside the numbers 1, 2, 3 ... and puts them in order.',
                           'The learner drags a line to any number (the others make room), or taps two lines to swap them, then presses Check. Lines in the right place turn green and stay put; the others turn red, and only they move on Try again. A Watch screen first shows a hand dragging a line into place, then Check. Each line shows who says it and has its own small listen button. When the part has a recording, a Listen button under the lines plays the whole part. When the game has a comic, it opens with the comic one frame at a time (picture, lines, Listen, Back and Next), then Start.'),
}
EVERY_GAME = ('A wrong tap turns red and Try again switches that choice off. After three wrong answers, '
              'Show answer appears. Spell it and Word order have Undo, and only a wrong Check counts.')


# --------------------------------------------------------------------------- build

def supports_of(activity):
    """What the built game really carries, read from its questions."""
    out = []
    items = activity['items']
    for name, key in (('picture', 'image'), ('audio', 'audio'), ('clue', 'clue')):
        n = sum(1 for it in items if (key in it and 'lines' not in it) or (key == 'audio' and 'lines' in it and all('audio' in l for l in it['lines']))
                or (key == 'image' and it.get('options') and all(isinstance(o, dict) and 'image' in o for o in it['options'])))
        need(n in (0, len(items)), f'"{activity["title"]}": only {n} of {len(items)} questions have {name}')
        if n:
            out.append(name)
    return out


def build(unit):
    need(re.fullmatch(r'[a-z0-9-]+', str(unit.get('id', ''))), 'unit id must be lower-case letters, digits and hyphens')
    sections, seen = [], set()
    for sec in unit['sections']:
        need(sec['id'] not in seen, f'section id "{sec["id"]}" is used twice')
        seen.add(sec['id'])
        out = {'id': sec['id'], 'title': sec['title']}
        if sec.get('release') is not None:
            rel = str(sec['release'])
            need(re.fullmatch(r'\d{4}-\d{2}-\d{2}', rel), f'section "{sec["id"]}": release must be YYYY-MM-DD')
            out['release'] = rel
        acts = []
        for n, g in enumerate(sec.get('games') or [], 1):
            where = f'section "{sec["id"]}", game {n} ("{g.get("title", "")}")'
            need(g.get('status') in BUILT + ('proposed',), f'{where}: status must be live, approved or proposed')
            need(g.get('recipe') in RECIPES, f'{where}: unknown recipe "{g.get("recipe")}"')
            need('supports' in g, f'{where}: say which supports the game has (supports: [...], may be empty)')
            need(all(s in SUPPORTS for s in g['supports']), f'{where}: supports can only be {", ".join(SUPPORTS)}')
            act = RECIPES[g['recipe']][0](unit, g, where)
            if g.get('imageSize'):
                items = act.pop('items')
                act['imageSize'] = g['imageSize']
                act['items'] = items
            got = supports_of(act)
            need(sorted(got) == sorted(g['supports']),
                 f'{where}: the design note lists supports {sorted(g["supports"])} but the built game has {sorted(got)}')
            g['_activity'] = act
            if g['status'] in BUILT:
                acts.append(act)
        out['activities'] = acts
        sections.append(out)
    out = {'id': unit['id'], 'title': unit['title']}
    story = unit.get('story')
    if story:
        need(story.get('pages'), 'story: there are no pages')
        out['story'] = {'title': story.get('title', 'The story'),
                        'pages': [{k: pg[k] for k in ('text', 'image', 'audio', 'l2') if k in pg} for pg in story['pages']]}
        need(all('text' in pg for pg in out['story']['pages']), 'story: every page needs its sentence (text)')
    words = unit.get('my_words')
    if words:
        need(words.get('sets'), 'my_words: there are no sets')
        sets = []
        for st in words['sets']:
            need(st.get('id') and st.get('title') and st.get('items'), 'my_words: every set needs id, title and items')
            items = []
            for it in st['items']:
                w = f'my_words / {st["id"]} / "{it.get("word", "")}"'
                need(it.get('word') and (it.get('sentence') or {}).get('text'), f'{w}: needs the word and its sentence')
                need(it['word'] in it['sentence']['text'], f'{w}: the word is not in its sentence')
                need(it.get('l2'), f'{w}: needs its meaning in at least one language (l2)')
                for code, tr in it['l2'].items():
                    need(tr.get('word') and tr.get('sentence'), f'{w}: l2 "{code}" needs word and sentence')
                    need(not tr.get('mark') or tr['mark'] in tr['sentence'], f'{w}: l2 "{code}" mark is not in its sentence')
                items.append({k: it[k] for k in ('word', 'audio', 'image', 'sentence', 'l2') if k in it})
            sets.append({'id': st['id'], 'title': st['title'], 'items': items})
        out['words'] = {'title': words.get('title', 'My words'), 'sets': sets}
    sounds = unit.get('sounds')
    if sounds:
        L = sounds.get('letter')
        need(L and len(L) == 1 and sounds.get('audio'), 'sounds: needs its letter (one letter) and the recording of the sound alone (audio)')
        need(sounds.get('contrasts'), 'sounds: there are no contrasts')
        intro = []
        for it in sounds.get('intro') or []:
            need(it.get('word') and it.get('audio'), 'sounds / intro: every word needs word and audio')
            need(L in it['word'], f'sounds / intro / "{it["word"]}": the letter "{L}" is not in the word')
            intro.append({k: it[k] for k in ('word', 'audio')})
        contrasts = []
        for c in sounds['contrasts']:
            M = c.get('letter')
            need(M and len(M) == 1 and M != L and c.get('audio'), 'sounds: every contrast needs another letter and the recording of its sound (audio)')
            need(c.get('pairs'), f'sounds / {L}-{M}: there are no pairs')
            pairs = []
            for pr in c['pairs']:
                need(len(pr) == 2, f'sounds / {L}-{M}: a pair needs exactly two words')
                a, b = pr
                w = f'sounds / {L}-{M} / "{a.get("word", "")}" and "{b.get("word", "")}"'
                for x in (a, b):
                    need(x.get('word') and x.get('image') and x.get('audio'), f'{w}: each word needs word, image and audio')
                need(len(a['word']) == len(b['word']), f'{w}: the two words must be the same length')
                diff = [i for i in range(len(a['word'])) if a['word'][i] != b['word'][i]]
                need(len(diff) == 1 and a['word'][diff[0]] == L and b['word'][diff[0]] == M,
                     f'{w}: the words must differ in one letter only, "{L}" in the first and "{M}" in the second')
                pairs.append([{k: x[k] for k in ('word', 'image', 'audio')} for x in (a, b)])
            contrasts.append({'letter': M, 'audio': c['audio'], 'pairs': pairs})
        out['sounds'] = {'title': sounds.get('title', 'Sounds'), 'letter': L, 'audio': sounds['audio'], 'intro': intro, 'contrasts': contrasts}
    out['sections'] = sections
    return out


def sound_files(built):
    s = built.get('sounds')
    if not s:
        return []
    names = [s['audio']] + [it['audio'] for it in s['intro']]
    for c in s['contrasts']:
        names.append(c['audio'])
        names += [x[k] for pr in c['pairs'] for x in pr for k in ('image', 'audio')]
    return names


def word_files(built):
    names = []
    for st in (built.get('words') or {}).get('sets', []):
        for it in st['items']:
            names += [it[k] for k in ('image', 'audio') if k in it]
            if 'audio' in it['sentence']:
                names.append(it['sentence']['audio'])
    return names


def check(unit, built, src):
    """Faults stop the build. Notes are shown to Andrew and do not stop it."""
    notes = []
    for n, pg in enumerate((built.get('story') or {}).get('pages', []), 1):
        for k in ('image', 'audio'):
            if k in pg:
                need((src / pg[k]).is_file(), f'story page {n}: file {pg[k]} is not in {src.relative_to(ROOT)}/')
    for name in word_files(built):
        need((src / name).is_file(), f'my_words: file {name} is not in {src.relative_to(ROOT)}/')
    for name in sound_files(built):
        need((src / name).is_file(), f'sounds: file {name} is not in {src.relative_to(ROOT)}/')
    for sec in built['sections']:
        for act in sec['activities']:
            t = act['title']
            for r in (act.get('intro') or {}).get('rows', []):
                if 'image' in r:
                    need((src / r['image']).is_file(), f'{sec["id"]} / {t} / intro: file {r["image"]} is not in {src.relative_to(ROOT)}/')
            for f in (act.get('intro') or {}).get('comic', []):
                for name in [f['image']] + [l['audio'] for l in f['lines'] if 'audio' in l]:
                    need((src / name).is_file(), f'{sec["id"]} / {t} / comic: file {name} is not in {src.relative_to(ROOT)}/')
            for i, it in enumerate(act['items'], 1):
                q = f'{sec["id"]} / {t} / question {i}'
                opts = it.get('options') or act.get('bank')
                if opts and isinstance(opts[0], dict):
                    for o in opts:
                        for k in ('image', 'audio'):
                            if k in o:
                                need((src / o[k]).is_file(), f'{q}: file {o[k]} is not in {src.relative_to(ROOT)}/')
                    opts = [o['text'] for o in opts]
                if 'answer' in it and opts is not None:
                    need(it['answer'] in opts, f'{q}: the answer "{it["answer"]}" is not one of its choices')
                    need(len(set(opts)) == len(opts), f'{q}: a choice appears twice')
                if act['type'] in ('missing-word',):
                    need(len(re.findall(r'_{2,}', it['sentence'])) == 1, f'{q}: the sentence needs exactly one gap (___)')
                if act['type'] == 'find-and-fix':
                    need(it['wrong'] in it['sentence'], f'{q}: the wrong part "{it["wrong"]}" is not in the sentence')
                for k in ('image', 'audio', 'clue'):
                    if k in it:
                        need((src / it[k]).is_file(), f'{q}: file {it[k]} is not in {src.relative_to(ROOT)}/')
                for l in it.get('lines') or []:
                    if 'audio' in l:
                        need((src / l['audio']).is_file(), f'{q}: file {l["audio"]} is not in {src.relative_to(ROOT)}/')
                if act['type'] == 'word-order' and len(it['sentence'].split()) > 8:
                    notes.append(f'{q}: the sentence has {len(it["sentence"].split())} words (the page suggests about eight).')
    return notes


def dump(built):
    return json.dumps(built, indent=1, ensure_ascii=False) + '\n'


def copy_media(built, src, dst):
    """Copy pictures and audio the games use into units/<unit>/. A file that is already there is
    never overwritten: learners' phones have it, and it may have been resized for the page."""
    copied, differ = [], []
    names = [pg[k] for pg in (built.get('story') or {}).get('pages', []) for k in ('image', 'audio') if k in pg]
    names += word_files(built)
    names += sound_files(built)
    names += [r['image'] for sec in built['sections'] for act in sec['activities'] for r in (act.get('intro') or {}).get('rows', []) if 'image' in r]
    for sec in built['sections']:
        for act in sec['activities']:
            for f in (act.get('intro') or {}).get('comic', []):
                names += [f['image']] + [l['audio'] for l in f['lines'] if 'audio' in l]
    for sec in built['sections']:
        for act in sec['activities']:
            for it in act['items']:
                names += [it[k] for k in ('image', 'audio', 'clue') if k in it]
                names += [o[k] for o in it.get('options') or [] if isinstance(o, dict) for k in ('image', 'audio') if k in o]
                names += [l['audio'] for l in it.get('lines') or [] if 'audio' in l]
    for name in names:
        a, b = src / name, dst / name
        if not b.is_file():
            shutil.copyfile(a, b)
            copied.append(name)
        elif a.read_bytes() != b.read_bytes():
            differ.append(name)
    return sorted(set(copied)), sorted(set(differ))


# --------------------------------------------------------------------------- design note

def design_note(unit, notes):
    L = [f'# Design note: {unit["title"]}', '',
         'Made by `pipeline/build.py` from `unit.yaml`. Do not edit this file; change `unit.yaml` and rebuild.', '',
         'For each game: what the learner does, how they work it out from the game itself, which supports it',
         'has and why, and anything that is a question for Andrew. "Supports" are read from the built game, so',
         'they say what is really there.', '',
         f'In every game: {EVERY_GAME}', '']
    waiting = [(s, g) for s in unit['sections'] for g in (s.get('games') or []) if g['status'] == 'proposed']
    if waiting:
        L += ['## Waiting for your approval', '', 'These games are NOT built yet.', '']
        L += [f'- {s["title"]}: {g["title"]}' for s, g in waiting] + ['']
    for sec in unit['sections']:
        L += [f'## {sec["title"]}', '']
        games = sec.get('games') or []
        if not games:
            L += ['No games yet.', '']
        for g in games:
            _, name, does, works = RECIPES[g['recipe']]
            L += [f'### {g["title"]}', '',
                  f'- **Game:** {name}. **Status:** {g["status"]}' + ('' if g['status'] in BUILT else ' (not built)') + '.']
            act = g.get('_activity')
            if act:
                counts = sorted({len(it.get('options') or act.get('bank') or []) for it in act['items']})
                n = f'{len(act["items"])} questions'
                if counts != [0]:
                    n += f', {" or ".join(str(c) for c in counts)} choices each'
                if 'lines' in act['items'][0]:
                    n += f', {" or ".join(str(c) for c in sorted({len(it["lines"]) for it in act["items"]}))} lines each'
                L.append(f'- **Size:** {n}.')
            L += [f'- **What the learner does:** {does}',
                  f'- **How they work it out:** {works}',
                  f'- **Supports:** {", ".join(g["supports"]) if g["supports"] else "none (text only)"}.']
            if g.get('why'):
                L.append(f'- **Why:** {" ".join(str(g["why"]).split())}')
            for q in g.get('questions') or []:
                L.append(f'- **Question for you:** {q}')
            L.append('')
    if unit.get('dropped'):
        L += ['## Not made into games', '']
        L += [f'- **{d["name"]}:** {d["why"]}' for d in unit['dropped']] + ['']
    if notes:
        L += ['## Notes from the checks', ''] + [f'- {n}' for n in notes] + ['']
    return '\n'.join(L)


def design_data(unit, notes):
    """The same facts as the design note, for the preview sheet (pipeline/preview.mjs)."""
    games = []
    for sec in unit['sections']:
        built_n = 0
        for n, g in enumerate(sec.get('games') or [], 1):
            _, name, does, works = RECIPES[g['recipe']]
            d = {'section': sec['id'], 'title': g['title'], 'game': name, 'status': g['status'], 'does': does,
                 'works': works, 'supports': g['supports'], 'why': ' '.join(str(g.get('why', '')).split()),
                 'questions': g.get('questions') or [],
                 'source': f'content/{unit["id"]}/unit.yaml, section "{sec["id"]}", game {n}'}
            if g['status'] in BUILT:
                d['activity'] = built_n
                built_n += 1
            games.append(d)
    return {'unit': unit['id'], 'title': unit['title'], 'every_game': EVERY_GAME, 'games': games,
            'dropped': unit.get('dropped') or [], 'notes': notes}


# --------------------------------------------------------------------------- main

def main(argv):
    args = [a for a in argv if not a.startswith('--')]
    checking = '--check' in argv
    if len(args) != 1:
        print(__doc__)
        return 2
    uid = args[0]
    src, dst = ROOT / 'content' / uid, ROOT / 'units' / uid
    try:
        need((src / 'unit.yaml').is_file(), f'content/{uid}/unit.yaml not found')
        try:
            unit = yaml.safe_load((src / 'unit.yaml').read_text(encoding='utf-8'))
        except yaml.YAMLError as e:
            raise BuildError(f'content/{uid}/unit.yaml cannot be read: {" ".join(str(e).split())}')
        need(unit['id'] == uid, f'unit.yaml says id "{unit["id"]}" but its folder is "{uid}"')
        built = build(unit)
        notes = check(unit, built, src)
        text = dump(built)
        live_file = dst / 'unit.json'
        if live_file.is_file():
            live = json.loads(live_file.read_text(encoding='utf-8'))
            # a section that never had a game has no saved scores, so it may go
            gone = [s['id'] for s in live['sections'] if s.get('activities') and s['id'] not in {x['id'] for x in built['sections']}]
            need(not gone, f'section id(s) {gone} are live and would disappear; saved scores depend on them')
        if checking:
            need(live_file.is_file(), f'units/{uid}/unit.json does not exist, nothing to check against')
            old = live_file.read_text(encoding='utf-8')
            if old != text:
                a, b = old.splitlines(), text.splitlines()
                at = next((i for i, (x, y) in enumerate(zip(a, b)) if x != y), min(len(a), len(b)))
                raise BuildError(f'the build differs from the live units/{uid}/unit.json at line {at + 1}:\n'
                                 f'   live : {a[at] if at < len(a) else "(end of file)"}\n'
                                 f'   built: {b[at] if at < len(b) else "(end of file)"}')
            print(f'OK  {uid}: the build is identical to the live unit.json '
                  f'({sum(len(a["items"]) for s in built["sections"] for a in s["activities"])} questions).')
        else:
            nothing = not any(s['activities'] for s in built['sections']) and not live_file.is_file()
            if nothing:
                (src / 'design.md').write_text(design_note(unit, notes), encoding='utf-8')
                print(f'OK  {uid}: no game is approved yet, so nothing was built. '
                      f'Design note written to content/{uid}/design.md.')
                return 0
            dst.mkdir(parents=True, exist_ok=True)
            changed = (not live_file.is_file()) or live_file.read_text(encoding='utf-8') != text
            live_file.write_text(text, encoding='utf-8')
            copied, differ = copy_media(built, src, dst)
            notes += [f'{f}: the copy in units/{uid}/ differs from content/{uid}/. The live copy was kept.' for f in differ]
            (src / 'design.md').write_text(design_note(unit, notes), encoding='utf-8')
            out = ROOT / 'pipeline' / 'out' / uid
            out.mkdir(parents=True, exist_ok=True)
            (out / 'design.json').write_text(json.dumps(design_data(unit, notes), indent=1, ensure_ascii=False), encoding='utf-8')
            print(f'OK  {uid}: unit.json {"written" if changed else "unchanged"}, '
                  f'{len(copied)} media file(s) copied, design note written to content/{uid}/design.md.')
        for n in notes:
            print('note: ' + n)
        return 0
    except BuildError as e:
        print(f'STOPPED  {uid}: {e}')
        return 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
