# Unit JSON format

This file describes every JSON shape the homework page understands, so that unit files can be
produced automatically. Everything here is read by `js/app.js` (sections, release dates, scoring)
and `js/activities.js` (activity types). Nothing else configures the page.

## Folder layout

```
units/
  index.json              lists the units and which one is current
  README.md               this file
  <unit-id>/
    unit.json             the unit
    *.jpg *.png *.svg     images, referenced by file name
    *.mp3                 audio, one small mono MP3 per sentence (~48 kbps), referenced by file name
```

Image and audio file names in a unit are relative to that unit's folder (`"image": "bread.jpg"`
means `units/<unit-id>/bread.jpg`). Keep files small: the page is for phones on poor signal.

## units/index.json

```json
{
  "current": "shopping",
  "units": [ { "id": "shopping", "title": "Shopping" } ]
}
```

- `current` — the id of the unit the walkthrough uses for its small demos.
- `units` — the units a learner can choose from, in order: `{ "id", "title", "image", "l2" }`.
  `id` is the folder name under `units/`. `image` is a picture in that folder, shown beside the
  name in the list. `l2` is the name in each language, for example `{ "ar": "التسوّق" }`.
- A first visit opens on the language screen, then the walkthrough, then this list
  (`js/onboarding.js`, text and recordings in `onboarding/`). Later visits open on the list.
- A unit that is not listed can still be opened for testing with `?unit=<id>` in the URL
  (for example `index.html?unit=dummy`). That opens the unit directly, with no onboarding and
  no list. Never list the dummy unit.

## units/<unit-id>/unit.json

```json
{
  "id": "shopping",
  "title": "Shopping",
  "sections": [ ...section objects in the order they appear on the home screen... ]
}
```

### Section

```json
{
  "id": "vocabulary",
  "title": "Vocabulary and first practice",
  "release": "2026-11-03",
  "activities": [ ...activity objects, in order... ]
}
```

| field        | required | meaning |
|--------------|----------|---------|
| `id`         | yes      | short stable id, letters/digits/hyphens. Best scores are stored against `unitId.sectionId`, so do not rename a section once learners have used it. |
| `title`      | yes      | the class worksheet heading, shown on the home screen and in the top bar. |
| `release`    | no       | ISO date `YYYY-MM-DD`, interpreted in Europe/London. The section is **locked** (greyed, padlock, no score, cannot be opened) before that date and **open** from 00:00 on that date. Omit it for a section that is open straight away. This is the only release mechanism. |
| `activities` | yes      | list of activities (may be empty while a section is still being written). |

Locked sections do not count towards the unit total on the home screen. Open sections count
`5 × number of questions` each.

### Activity

An activity is a group of questions of one type:

```json
{ "type": "which-word", "title": "Which word?", "items": [ {...question...}, {...question...} ] }
```

| field     | required | meaning |
|-----------|----------|---------|
| `type`    | yes      | one of the types below. |
| `items`   | yes      | list of questions. Each item is one scored question worth 5 / 3 / 1 / 0. |
| `title`   | no       | header shown above each question (defaults to the type's English label). |
| `story`   | no       | a short text shown in a box above every question of this activity (used by `understanding` and `yes-no`). |
| `shuffle` | no       | set `false` to show options in the order written (default: options are shuffled). |
| `bank`    | no       | `missing-word` only: a word bank shared by all items that do not give their own `options`. |
| `categories` | no    | `sort` only: the category names, default `["Person", "Place", "Thing"]`. |
| `imageSize` | no     | `"large"` shows this activity's question pictures at 80% of the width instead of 50% (for pictures whose detail matters, e.g. a scene matched to a sentence). |

Any question may carry `"audio": "file.mp3"` (adds a Listen button) and most may carry
`"image": "file.jpg"` (shown above the question). Options are shown one per row, full width.

Scoring is the same for every type: right first time 5, second try 3, third try 1. Every wrong
answer lights one of three X marks. After the third wrong answer only "Show answer" is offered;
using it scores 0 and reveals the answer so the learner can move on. With two- or three-option
questions a wrong option is greyed out after "Try again", so the third wrong answer cannot happen
there — the learner always reaches the right answer.

## Activity types

### `match` — picture to word or sentence
```json
{ "image": "bread.jpg", "options": ["bread", "milk", "eggs"], "answer": "bread", "audio": "bread.mp3" }
```
`options` are words or whole sentences; `answer` must be one of them exactly. `prompt` (optional) is a line of text above the options.

### `which-word` — the right word for a picture or a gap
```json
{ "prompt": "I buy ___ at the shop.", "options": ["milk", "bus", "car"], "answer": "milk", "image": "milk.jpg" }
```
Two or more underscores in `prompt` are shown as a gap. `image` and `prompt` are both optional but give at least one.

### `understanding` — multiple choice about the story
```json
{ "question": "What does Amina buy?", "options": ["Bread and milk", "Fish", "A ticket"], "answer": "Bread and milk" }
```
Put the story text in the activity's `story` field to show it above each question.

### `yes-no` — a statement about the story, Yes and No buttons
```json
{ "statement": "Amina buys bread.", "answer": true }
```
`answer` is `true` (Yes) or `false` (No). The Yes/No buttons share one row.

### `audio-true-false` — hear a sentence, True (green) or False (red)
```json
{ "audio": "s1.mp3", "text": "The bread costs one pound.", "answer": true, "image": "price.jpg" }
```
`audio` is required and plays automatically where the phone allows it; there is always a Listen button.
`text` is the sentence (shown only when the answer is revealed). `image` (optional) gives the context the statement is true or false about.

### `listen-choose` — hear a sentence, pick it from three
```json
{ "audio": "s2.mp3", "answer": "I want two apples.", "distractors": ["I want two oranges.", "I want ten apples."] }
```
Each distractor must differ from `answer` by exactly one word. The three appear in random order.

### `missing-word` — word-bank gap fill
```json
{ "sentence": "I ___ bread every day.", "options": ["buy", "buys", "bought"], "answer": "buy" }
```
Tapping a word drops it into the gap. Use the activity-level `bank` instead of per-item `options` to share one bank.

### `find-and-fix` — the wrong part is shown in red; choose the right words
```json
{ "sentence": "She buy bread every day.", "wrong": "buy", "options": ["buys", "buying", "bought"], "answer": "buys", "image": "x.jpg" }
```
The whole sentence is shown with `wrong` (one or more words, any part of `sentence`) in red and underlined, like the worksheet. The learner looks at the picture and taps the right words from `options` (include the answer; it is added if missing). The chosen words are written over the red part (green if right, red if wrong). A wrong tap costs a life. Optional `prompt` overrides the instruction.

### `word-order` — tap word tiles to build the sentence
```json
{ "sentence": "I go to the shop.", "audio": "s3.mp3" }
```
Tiles come from splitting `sentence` on spaces, so the first tile keeps its capital and the last keeps its full stop. Keep sentences to about eight words. The thumbs-up button checks the sentence; only a wrong confirm costs a life. Optional `distractors`: extra word tiles that do not belong.

### `spell-it` — build a word from letter tiles
```json
{ "word": "milk", "image": "milk.jpg", "audio": "milk.mp3", "extra": "ae" }
```
Checked automatically when every slot is filled. `extra` (optional) adds distractor letters.

### `sort` — person, place or thing
```json
{ "word": "baker", "answer": "Person" }
```
One question per word; the three category buttons come from the activity's `categories` (default Person / Place / Thing). `answer` must match one category exactly.

### `conversation-order` — put the lines of a dialogue in order
```json
{ "lines": [
  { "speaker": "A", "text": "Hello, can I help you?", "audio": "c1.mp3" },
  { "speaker": "B", "text": "How much is the bread?", "audio": "c2.mp3" },
  { "speaker": "A", "text": "One pound." }
] }
```
Lines are written in the correct order and shown mixed up beside the numbers 1, 2, 3 ..., which stay still. The learner drags a line to any number (the others make room), or taps one line and then another to swap them, then presses Check. Lines in the right place turn green and stay put; the others turn red and cost a life. Try again lets only the red ones move (Andrew, 2026-12-06). Each line with `audio` has its own small Listen button. `speaker` is optional. The question itself may carry `"audio"`, a recording of the whole group of lines: it adds one Listen button under the lines.

### `speech-bubble` — put the right words in the empty speech bubble of a comic frame
```json
{ "image": "bubble-6.jpg", "slot": { "x": 50, "y": 1, "tail": "left" },
  "given": [ { "text": "Anything else?", "x": 50, "y": 2, "w": 46, "tail": "right" } ],
  "options": [ { "text": "Here it is.", "audio": "c6.mp3" }, { "text": "Thank you.", "audio": "c7.mp3" } ],
  "answer": "Here it is.", "audio": "c6.mp3" }
```
`slot` is the empty bubble: `x`, `y` and `w` are % of the picture (left, top, width, default 48) and `tail` (`left` or `right`) is the end of the bubble that points at the speaker. When filled, the bubble widens to 62% so the words and score fit; `fw` (optional) sets that width instead, to keep it beside its speaker. `given` (optional) are bubbles already filled in. The learner drags one of the `options` into the empty bubble, or taps it. Each option with `audio` has its own small listen button; the question's `audio` adds a Listen button under the bubbles.

### Watch screen and Show me (`speech-bubble`, `conversation-order`)
An activity with `"demo": true` shows a Watch screen before its first question, after any comic: that question plays on a loop, with Start under it. In `speech-bubble` a hand drags the right bubble into the empty one; in `conversation-order` it taps the lines in order and they turn green. Each question then has a round hand button (Show me) in its top bar, beside the crosses, that plays the demo again and comes back to the same question; wrong answers so far still count. The button is hidden once the question is answered or out of tries. Only types with a `demo` function in `js/activities.js` can do this.

### Comic intro (`conversation-order` and `speech-bubble`)
An activity may carry `"intro": { "title": "Listen and read.", "comic": [ { "image": "comic-1.jpg", "lines": [ { "speaker": "Anita", "text": "...", "audio": "..." } ] } ] }`. Before its first question the game shows the comic one frame at a time (picture, lines with their own listen buttons, Listen, Back and Next) and Start after the last frame. There is no summary after a comic game.

### `capital-letters` — where do the capitals and full stops go?
```json
{ "sentence": "Amina lives in Aberdeen." }
```
Write the sentence correctly. The page shows it in lower case without full stops. First the learner taps every word that needs a capital (judged from the capitals in `sentence`), then the word each full stop follows. Wrong taps cost a life. Several sentences may be given in one string.

## Writing audio

One sentence per file, mono MP3 at about 48 kbps, for example:

```
ffmpeg -i in.wav -ac 1 -b:a 48k -ar 22050 out.mp3
```

## Checklist for a generated unit

- every `answer` appears in its `options` exactly (same spelling, case and punctuation)
- every `image`/`audio` file exists in the unit folder
- section `id`s are unique and never change
- `release` dates are `YYYY-MM-DD`
- run `node test/e2e.mjs` after editing the dummy unit; for a real unit, open
  `index.html?unit=<id>` and play every section once

## The story (freestanding)

A unit may carry its story at the top level of `unit.json`, beside `sections`:

```json
"story": {
  "title": "The story",
  "pages": [ { "text": "Anita is at the supermarket.", "image": "story-1.jpg", "audio": "Anita-is-at-the-supermarket.mp3" } ]
}
```

When it is there, the home screen shows one extra row above the sections. It is always open and has
no number, no score and no saved progress. Inside are two views: **Pictures** (one sentence at a
time with its picture, Listen, Back and Next) and **Text** (every sentence with its own small listen
button, and one Listen button that plays the whole story in order). `image` and `audio` are optional
on each page.

### story-question

A question about the story with picture answers. Needs the unit's `story`.

```json
{ "type": "story-question", "title": "Listen. Choose the answer.", "items": [
  { "question": "Who helps Anita?", "highlight": "Who",
    "options": [ { "text": "a shop assistant", "image": "shop-assistant.jpg" }, { "text": "rice", "image": "rice.jpg" } ],
    "answer": "a shop assistant", "look": 7, "audio": "who-helps-anita.mp3" } ] }
```

- `highlight` — the question word at the start of `question`; it is shown in colour.
- `options` — each has `text` and `image`. `answer` is the `text` of the right one.
- `look` — the story page (1 = first) that holds the answer. A wrong tap leaves the question on
  screen: the answer turns red with a short shake and the only button is Listen and read. It opens
  that page under the heading "Listen and read." with its picture, sentence and Listen. Try again
  appears only after the learner taps Listen (at once if the page has no audio), and brings the
  question back with the tried answer switched off. Lives and points are the same as every game.
- `audio` — optional recording of the question; Listen sits below the answers.

### intro (instruction screen, own-language help and summary)

A `story-question` game may carry an `intro`:

```json
"intro": {
  "title": "Question words",
  "text": "This game is about people, places and things.",
  "rows": [ { "word": "Who?", "meaning": "a person", "image": "shop-assistant.jpg" } ],
  "l2": { "ar": { "text": "…", "rows": ["مَن؟ = شخص"] } }
}
```

- Before the game's first question the learner sees one instruction screen: `text`, then one row for
  each question word. Start begins the game.
- `l2` holds the same text in the learner's own language, keyed by a language code that
  `strings.json` knows. Until a language is chosen, the screen shows one button for each language,
  written in that language. The choice is remembered for every unit (`lits.lang`). A phone set to
  one of those languages counts as having chosen it.
- A story page may also carry `"l2": { "ar": "…" }`. When a language is chosen, the Listen and read page shows a
  help button written in that language; tapping it shows the story sentence in that language and
  what the question word means. It is offered only after a wrong answer and lasts for that
  question only. The English always stays on screen.
- After the game's last question a summary shows each question word with one question and its
  answer, and the own-language meaning when a language is chosen.

## My words (freestanding)

A unit may carry its word lists at the top level of `unit.json`, beside `story` and `sections`:

```json
"words": {
  "title": "My words",
  "sets": [ { "id": "verbs", "title": "Verbs", "items": [
    { "word": "pays", "audio": "word-pays.mp3", "image": "story-8.jpg",
      "sentence": { "text": "She pays at the self-checkout.", "audio": "She-pays-at-the-self-checkout.mp3" },
      "l2": { "ar": { "word": "تدفع", "sentence": "تدفع عند صندوق الدفع الذاتي.", "mark": "تدفع" } } } ] } ]
}
```

When it is there, the home screen shows one extra row below the sections (Andrew, 2026-12-08; it took
the place of the Personalisation section). It is always open and has no number and no score. Drawn by
`js/words.js`. Inside:

- one row for each set, which opens its **word list**: picture, word, the sentence with the word
  picked out, a listen button for the word and one for the sentence, and a button written in the
  learner's language that shows the meaning and the sentence in that language;
- **Practise** (flashcards): the sentence and the word first, Turn over adds the meaning, then
  Again or I know it. Again cards come first next time and fill the Again pile;
- **Match** (one for each set): every word and every meaning as face-down cards; turn over two.
  A set with a multiple of four cards uses four columns, otherwise three. Keep a set to about
  nine words so the grid fits a phone screen;
- a switch that shows the learner's language first on the flashcards.

Rules: `word` must appear in `sentence.text` exactly; a word is never shown without its sentence.
`audio` is the word alone; `image` is optional. `l2` is keyed by a language code that `strings.json`
knows; `mark` is the part of the own-language sentence to pick out. Progress is kept on the phone
under `lits.<unit>.words`.

## Sounds (freestanding)

A unit may carry one vowel sound at the top level of `unit.json`, beside `story`, `words` and `sections`:

```json
"sounds": {
  "title": "Sounds", "letter": "e", "audio": "sound-e.mp3",
  "intro": [ { "word": "helps", "audio": "sounds-helps.mp3" } ],
  "contrasts": [ { "letter": "a", "audio": "sound-a.mp3", "pairs": [
    [ { "word": "pen", "image": "sounds-pen.jpg", "audio": "sounds-pen.mp3" },
      { "word": "pan", "image": "sounds-pan.jpg", "audio": "sounds-pan.mp3" } ] ] } ]
}
```

When it is there, the home screen shows one more row below My words (Andrew, 2026-12-08). It is always
open and has no number and no score. Drawn by `js/sounds.js`. Inside:

- **Listen**: each `intro` word with the letter picked out. The round button plays sound, word,
  sound, word, and the four labels light up in turn. Sound only and Word only play one recording.
- one row for each contrast. It runs in three steps, counted together (2 pairs make 14 steps):
  1. **Meet the words**: each pair side by side with picture, word and recording.
  2. **Which letter?**: picture and recording with the vowel missing. Tapping a letter plays its
     sound and puts it in the gap; Check confirms. A wrong letter turns red and the learner tries again.
  3. **Which word?**: no picture. The recording plays and the learner taps one of the two words.
     Every word is asked twice in mixed order. After a wrong tap: Listen to both, then Try again.

Rules: `letter` and each contrast `letter` are one letter. The two words of a pair are the same length
and differ in that one letter only; the first word has the unit's sound. Every word needs `image` and
`audio`; `audio` at the top and on a contrast is the sound alone. Progress (which rows are finished)
is kept on the phone under `lits.<unit>.sounds`.
