# Build pipeline

Turns one unit file into the games file the homework page reads, with a design note and a preview
sheet for Andrew to review. It changes no app file (`js/`, `css/`, `sw.js`, `strings.json`).

```
content/<unit>/unit.yaml   -->  python3 pipeline/build.py <unit>  -->  units/<unit>/unit.json
        (you write this)                                                content/<unit>/design.md
                                node pipeline/preview.mjs <unit>   -->  pipeline/out/<unit>/preview.html
```

## The steps

1. **Unit file.** `content/<unit>/unit.yaml` holds the words, the story sentences, and each section's
   games. See `content/shopping/unit.yaml` for the format.
2. **Design note.** Every game in the unit file carries `status`, `supports`, `why` and any
   `questions` for Andrew. `build.py` writes them out as `content/<unit>/design.md`, together with
   how the game plays. A new game starts as `status: proposed` and is **not built**. It is built only
   after Andrew approves it and its status is changed to `approved`. `live` means it is already on
   learners' phones.
3. **Build.** `python3 pipeline/build.py <unit>` writes `units/<unit>/unit.json` and copies any new
   pictures and audio. A file already in `units/<unit>/` is never overwritten.
4. **Checks**, inside `build.py`. A fault stops the build and names what to fix:
   - an answer that is not one of its choices, or a choice listed twice
   - a picture or audio file that is not in the content folder
   - a gap sentence without exactly one gap; a find-and-fix wrong part that is not in the sentence
   - a section id used twice, or a live section id that would disappear (saved scores depend on it;
     a section that never had a game may be removed)
   - a game whose built supports (picture, audio, clue) differ from the supports its design note lists
   - a two-word item in Spell it
   - in `my_words`: a word that is not in its sentence, a missing meaning, or a missing file
   - in `sounds`: a pair whose words differ in more than the one vowel letter, or a missing file
5. **Preview sheet.** `node pipeline/preview.mjs <unit>` plays every question at phone size
   (390 x 844) and makes one page: three pictures per question (first look, after a wrong answer,
   after the right answer), the right answer, and whether the question fits the screen and whether
   anything moved. `pipeline/out/` is not committed.
6. **Review.** Andrew reads the design note and the preview sheet. Merging the pull request makes it live.

## Rules the pipeline keeps

- **Live games do not change.** `python3 pipeline/build.py shopping --check` must print OK: it proves
  the build is identical, byte for byte, to the live `units/shopping/unit.json`. Run it, and
  `node test/e2e.mjs`, before every pull request.
- **Nothing is invented.** A recipe only rearranges what the unit file says.
- **No blanket rules about supports.** Audio, pictures and clues are chosen game by game, with the
  reason written in `why`. The design note says how each game plays; that text
  (`RECIPES` in `build.py`) is read from `js/activities.js`. If the app code changes, update it.
- **Ask, do not guess.** Anything uncertain goes in the game's `questions` for Andrew.

## Recipes

| recipe | makes | reads from the unit file |
|---|---|---|
| `match-words` | `match`, picture to word | `words`, `options` |
| `match-sentences` | `match`, picture to sentence | `items` (image + sentence key) |
| `which-word` | `which-word` | `items` (sentence key + the word to gap), `options`; Clue and audio come from the sentence |
| `spell-it` | `spell-it` | `words` |
| `word-order` | `word-order` | `sentences` |
| `missing-word` | `missing-word` | `bank`, `items` |
| `find-and-fix` | `find-and-fix` | `options`, `items` |
| `choose-answer` | `understanding` | `items` (question, answer, wrong) |
| `speech-bubbles` | `speech-bubble` | `conversation` (the lines), `frames` (picture, line, other lines, empty bubble place, bubbles already in place), optional `comic`, optional `demo: false` to leave out the Watch screen (on by default) |
| `conversation-order` | `conversation-order` | `conversation` (the lines), `groups` (line numbers, or `{lines, audio}` when the part has its own recording), optional `comic`, optional `demo: false` to leave out the Watch screen (on by default) |

Game types the page has but no unit uses yet (`yes-no`, `audio-true-false`, `listen-choose`, `sort`,
`capital-letters`) get a recipe when a design note first proposes them.

Needs Python 3 with PyYAML, and Node with Playwright (the same one `test/e2e.mjs` uses).
