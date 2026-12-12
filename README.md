# Story Quest

A reading-comprehension game for 8 to 9 year olds, made for the iPad. It also works on phones (portrait and landscape) and small tablets.

**Play it: https://brendonlow.github.io/story-quest/**

On an iPad, open the link in Safari, then Share > Add to Home Screen to play it full screen. Works best in landscape. Progress is saved on the device.

![Home screen](docs/home.jpg)

## How it plays

Pip the fox travels across three islands (Backyard Bay, Pirate Cove, Rocket Rock). Each island has five stepping stones and a treasure chest. Every stone is a short story with one of five mini-games, each practising a different comprehension skill. Opening an island's chest unlocks the next island. There are 15 stories and 45 stars to collect.

There are no timers and no fails. A miss gets a friendly nudge and a hint, and every story has a "Read it to me" button.

| Mini-game | What you do | Skill |
| --- | --- | --- |
| Story Detective | Tap the sentence that proves the answer | Inference, finding evidence |
| Treasure Trail | Answer a who / what / where / why / what-next question on each page | Question types, prediction |
| Whoops! Robot | Spot and fix the three mix-ups in the robot's retelling | Recalling details, self-checking |
| Story Train | Drag the jumbled story cards onto the train in order | Sequencing, retelling |
| Picture It! | Drag stickers into the scene so it matches the description | Visualising, position words |

![Island map](docs/map.jpg)

| | |
| --- | --- |
| ![Story Detective](docs/story-detective.jpg) | ![Treasure Trail](docs/treasure-trail.jpg) |
| ![Whoops! Robot](docs/whoops-robot.jpg) | ![Story Train](docs/story-train.jpg) |
| ![Picture It!](docs/picture-it.jpg) | |

## How it is built

Plain HTML, CSS and classic scripts on a global `window.SQ`. No build, no npm, no modules, no CDN, no web fonts, and no image files apart from the home-screen icons in `icons/` (iPhones and iPads need a PNG for Add to Home Screen; `icons/icon.svg` is the original vector master, drawn for this game with no emoji or third-party art): the in-game art is emoji and CSS. Progress is kept in `localStorage` (`storyquest.v1`). Needs iPadOS 14.5 or later.

## Run it locally

```
python3 -m http.server 8000
```

Then open http://localhost:8000/.

## Debug URL flags

| Flag | Effect |
| --- | --- |
| `?unlock=1` | Every island and stone is open. Nothing is saved to storage. |
| `?play=<type>:<island>` | Jump straight into a round, e.g. `?play=train:2`. Types: `detective`, `pages`, `whoops`, `train`, `picture`. Island is 0, 1 or 2. |
| `?widefont=1` | Adds `letter-spacing:.035em; word-spacing:.08em` to everything, to stand in for the wider SF Rounded on a real iPad. Every fit check also passes with it on. |
| `?safearea=<px>` | Pretends the screen has a notch / home indicator (the phone layout leaves that room). The bottom inset is `<px>` in portrait and 60% of it in landscape (a real home indicator is slimmer sideways); the left and right insets are `<px>` in landscape only, like a real phone. Without the flag the real `env(safe-area-inset-*)` values are used. |
| `?oc=hub` / `?oc=<setIndex>:practice` / `?oc=<setIndex>:test` | Opens the OC Trainer hub, or jumps straight into a set, e.g. `?oc=1:test`. |
| `?placeholders=1` | The shell ignores the registered games and mounts the "still being built" placeholder on every stone (used by the shell test). |

Flags combine: `?play=picture:1&unlock=1`.

## Where things live

- `js/core.js` shared API: store, speech, sound, `SQ.ui.el`, `SQ.ui.readButton`
- `js/app.js` shell: home, island maps, round chrome, result overlay, island order (`ISLANDS`)
- `js/drag.js` Pointer Events drag helper used by Train and Picture
- `js/games/<type>.js` one file per mini-game. **The story content for each game is at the top of its file**, as `SQ.rounds.<type>.push({...})`. Each game has 3 rounds: index 0 is used on Backyard Bay, 1 on Pirate Cove, 2 on Rocket Rock.
- `js/oc/sets.js` the OC Trainer practice texts, `js/oc/oc.js` its screens, `css/oc.css` its styles (see **OC Trainer** below)
- `css/base.css` design system and shell, `css/<type>.css` per game

Every round needs a unique `id` (it is the progress key) and a `title`.

## Round data shapes

**detective** (Story Detective, find the evidence sentence)
```
{ id, title,
  sentences: [string x 5-7],
  questions: [ { q, answer: [sentence index, ...], explain, hint } x 3 ],   // any index in answer counts as right
  solved: string }
```

**pages** (Treasure Trail, one question per page)
```
{ id, title,
  pages: [ { text, qType: 'WHO'|'WHAT'|'WHERE'|'WHY'|'WHAT NEXT', q, answer, wrong: [string, string], explain } x 4 ] }
```
Include at least one `WHY` and one `WHAT NEXT`.

**whoops** (Whoops! Robot, spot the 3 mix-ups)
```
{ id, title, story,
  retell: [ string, { wrong, right, others: [string, string] }, string, ... ] }   // exactly 3 mix-up objects
```
Joining the strings with each mix-up's `right` word must give `story` exactly. Punctuation after a mix-up starts the next string with no space.

**train** (Story Train, put events in order)
```
{ id, title, story,
  cards: [ { emoji, text } x 4-6 ] }   // listed in the CORRECT order; the game shuffles them. Text 9 words or fewer.
```

**picture** (Picture It!, drag stickers to build the scene)
```
{ id, title,
  sentences: [string x 3-5],             // 7-14 words each
  scene: {
    bg: 'day'|'night'|'sea'|'space',
    anchors:  [ { emoji, x, y, size } ],              // fixed scenery; x,y = centre in % of the 4:3 scene, size = % of scene width
    slots:    [ { id, x, y } x 7-9 ],                 // faint drop spots
    stickers: [ { id, emoji, label } ],               // at least 2 more than the solution (decoys)
    solution: [ { sticker, slot, sentence } x 3-4 ] } }   // sentence = index into sentences
```

## Fitting the real iPad screen

Safari's tab and address bars make the visible area much shorter than the device (about 1024x650 on a 10.2" iPad), so nothing is sized to 100vh or a fixed 1024x768. `core.js` writes the visible height (`visualViewport.height`, else `innerHeight`) to `--app-h` (and 1% of it to `--uh`) on load, resize and rotation; the body height uses it, with `100dvh` then `100vh` as fallbacks, and the screens respect the safe-area insets for Home Screen launches.

In a round the layout is a top bar plus the game area. The story/text panel is the flexible part: it shrinks and scrolls inside itself (`SQ.ui.scroller`: momentum scrolling and a soft fade while more is below) while the question, options, trays and buttons keep their size. Only as a last resort (tiny windows) does the whole game area scroll. The global touchmove blocker in `core.js` lets `.sq-scroll` panels scroll, but blocks rubber-banding at their ends and anything started on a card or sticker.

Story Train and Whoops! Robot have a "Story" / "Real story" toggle in the round top bar (`SQ.ui.storyToggle`, `api.topAction`). It opens a panel that shares the screen (`SQ.ui.storyPanel`: a column beside the game in landscape, a block above it in portrait), with Read it to me inside. It is free, unlimited, closed by default and stays open until closed. Story Train sizes its train and tray by measuring (`layout()` in `js/games/train.js`), so the panel, a wide font or a short screen make the carriages reflow into two or three rows and the cards shrink, with the emoji and spacing giving way before the text drops under 16px.

## Phones and small tablets

`sizeApp()` in `js/core.js` marks the page `html.ph` when the visible area is narrower than 600px or shorter than 480px (and `ph-port` / `ph-land` for the orientation). Everything phone-specific is scoped under those classes, so tablets never see it: the iPad layouts are unchanged. Phone minimums: story and question text 17px, buttons 16px, Train cards 14px, labels 13px, tap targets 44px; the page never scrolls sideways, and `touch-action`, a generic touchmove guard (a real scroller may scroll, a dragged card or sticker may not), no text selection or callout and `--app-h` following the collapsing address bar keep it feeling like an app.

- **Portrait** is a single column with a compact top bar (close, ellipsised title, "2/4" plus pips, an icon story toggle). The game area scrolls and the main action sits pinned above the bottom inset.
- **Reviewing the text**: in Detective, Treasure Trail, Picture It!, Story Train, Whoops! and all four OC part types the text sits in its own pane above the task (about 35-45% of the height) and scrolls inside itself; a 44px "More text" / "Less text" button grows it. At least one answer stays on screen beside it.
- **Landscape** (phone on its side) is a two-column or scrolling layout and may scroll. A small dismissible hint "Turn your phone upright for more room" shows once per session (`sessionStorage['sq-rotate-hint']`), under the game, never over a control, and never on a tablet.
- Story Train on a phone with the story open in landscape is three columns, story | carriages | cards (the engine steps aside; More text goes back to one column). Story Train on a phone is a 2-column grid (3 in landscape, or when the screen is wide enough) with a pinned, sideways-scrolling card shelf in portrait; tap a card and tap a carriage, or drag it (a sideways swipe on the shelf scrolls it instead). Picture It! shows the scene at full width with 44px+ drop spots and scrolls the area under the sentences.
- Small tablets (600x850, 800x1130, 960x540, 1280x720) use the tablet layouts; below 560px tall (960x540, 700x500) the app's existing "last resort" rule lets the screen scroll as a whole.

## Tests

Each test starts its own static server and headless Chrome over CDP (plain Node, no Playwright), and kills only those. Run them one at a time:

```
node tests/shell.test.mjs
node tests/tap-games.test.mjs
node tests/drag-games.test.mjs
node tests/full.test.mjs
node tests/voice.test.mjs
node tests/oc.test.mjs
node tests/fit.test.mjs
node tests/phone.test.mjs
```

`full.test.mjs` plays all 15 stones from cleared storage with no debug flags (about two minutes). `fit.test.mjs` visits every screen and game state (the OC Trainer hub, every runner part type in Practice and Mini test, the dialogs, results and review included) at 26 visible sizes (6 landscape, 5 portrait, a 700x500 emergency size, 4 small tablets, 6 phone portrait and 4 phone landscape), with and without `?widefont=1` (the phone sizes also with `?safearea=34`), and asserts with code that nothing is clipped, overlapping, under the font or tap minimums, or off screen, and that the story text and the question are on screen together; then it finishes Story Train and Picture It! with real touch drags and takes screenshots (`SQ_FIT_ONLY=1024x650,390x664` runs some sizes, `SQ_FIT_SHOTS` sets the screenshot folder; for development `SQ_FIT_QUICK=1` runs the plain variant only, `SQ_FIT_STATE=<regex>` only the matching states, `SQ_FIT_MATRIX_ONLY=1` stops after the matrix). The phone sizes use a second checker with phone rules: no sideways page scroll, every control reachable by scrolling and never under the pinned bar or inside the simulated inset, the main action on screen, a text pane in which at least 3 real text lines are visible (counted from the rendered line boxes, portrait) beside an answer, and the phone font and tap minimums. It also scrolls every control into view the way a thumb does (`scrollIntoView` to the nearest edge) and requires that nothing pinned (Go bar, results buttons, chip strip, map header) covers it; counts two whole carriages and a whole card with the Story Train story open (portrait and landscape); checks a locked island's "Open the chest on ... first" line wraps inside its card clear of the lock badge; waits for the layout to settle (identical geometry on 3 animation frames) before measuring a state instead of sleeping a fixed time (and that the carriages are no smaller than with it closed); needs two whole voice rows above Done in Settings; and checks word tokens are 40px wide with no overlaps. Every CDP call in every suite has a 30 second timeout that fails with the state name and the last check, so a stalled browser can no longer hang a run silently. `phone.test.mjs` finishes one round of each of the 5 games with real touch events at 390x664 and 360x560 (Train and Picture also by touch drags, the OC Trainer in both modes, Detective and an OC part at 844x340, the text pane More text / Less text, the rotate hint); `SQ_PHONE_SHOTS=<folder>` saves `phone-<state>-<WxH>.png` screenshots, `SQ_PHONE_PORT` / `SQ_PHONE_CDP` set the ports. `oc.test.mjs` validates the OC Trainer data, plays both sets through real clicks (Practice and Mini test, gaps, dots, dialogs, results, review, best scores, the timer) and saves `oc-<state>-<WxH>.png` screenshots (`SQ_OC_SHOTS`). **Ports and process hygiene.** Every suite has its own pair, in one block: http 8340-8347 and Chrome DevTools 9440-9447 (shell 8340/9440, tap-games 8341/9441, drag-games 8342/9442, voice 8343/9443, full 8344/9444, oc 8345/9445, phone 8346/9446, fit 8347/9447). Override with `SQ_PORT`/`SQ_CDP` (shell), `SQ_TAP_PORT`/`SQ_TAP_CDP`, `SQ_DRAG_PORT`/`SQ_DRAG_CDP`, `SQ_VOICE_PORT`/`SQ_VOICE_CDP`, `SQ_FULL_PORT`/`SQ_FULL_CDP`, `SQ_OC_PORT`/`SQ_OC_CDP`, `SQ_PHONE_PORT`/`SQ_PHONE_CDP`, `SQ_FIT_PORT`/`SQ_FIT_CDP`. A suite refuses to start (clear error, exit code 2) when either of its ports is already in use. The shared start-up, shutdown and final-line code is `tests/lib/harness.mjs`: the server and Chrome a suite started are stopped on every exit path (pass, fail, timeout, Ctrl-C / SIGTERM, uncaught error), and every run ends with `ALL PASSED` (exit 0) or `<n> FAILED` (exit 1). Chrome is started with the flags that stop it treating an occluded window (display asleep, another app on top) as hidden, which would freeze `requestAnimationFrame`; the tab is also brought to the front before any touch or mouse input (a background tab is throttled and can leave input unacknowledged), and every input event has its own 15 second timeout that names the event and the state. `SQ_CPU_THROTTLE=<rate>` (for example 4 or 6) slows the page with `Emulation.setCPUThrottlingRate` in any suite, to reproduce problems that only show on a loaded machine. `SQ_USER_DATA` overrides the Chrome profile folder. Screenshots go to `.shots/` (git-ignored). Needs Google Chrome at `/Applications/Google Chrome.app`.

## OC Trainer

A separate destination from the islands (a full-width banner under the island cards on Home): exam-style reading practice for the NSW Opportunity Class Placement Test. It is always unlocked and its scores never touch the 45 stars. The texts are original and not official test questions.

- **Hub**: one card per set with **Practice** (hints and an explanation after every answer, a "Look again at the text" nudge on a miss, read-aloud, no clock) and **Mini test** (no help until the end, no read-aloud). Each shows the best score. A grown-ups setting turns the Mini test timer On (75 seconds per answer, 25 minutes for 20, a quiet clock that can be hidden; at zero the test ends and unanswered items show "Not answered"). Off by default.
- **Runner**: the text pane and the question pane side by side (stacked in portrait). The text scrolls inside itself; the question, options and Back / dots / Next never scroll off. Four part types: story and poem (one multiple-choice question at a time), missing sentences (tap a gap, then a sentence, or the other way round; a filled gap can be changed, cleared or swapped), and which-text (four texts A-D with jump chips, one "Which text...?" question at a time). The numbered dots jump within the current part. A Practice answer counts only if the first try was right.
- **Results**: "16 out of 20", a warm line, a skill report (lowest first, with one "Practise next" sentence) and a review of all 20 items. Tapping an item reopens it read-only with the right answer, the child's answer and the explanation. Best score per set and mode, plus the last result's per-skill counts, live in `storyquest.v1` under a new `oc` key (`best`, `last`, `timer`). Settings > Start again clears the scores (the timer choice stays).

**Adding a set.** Edit `js/oc/sets.js` and add an object to `SQ.oc.sets`; the hub, runner and tests pick it up (the fit test visits sets 0 and 1, `oc.test.mjs` validates and plays every set listed in `SQ.oc.sets`). Every set has four parts in this order and 20 answers:

```
{ id: 'oc-3', title, emoji, parts: [ FICTION, POEM, GAPS, MATCH ] }

FICTION = { type: 'mc', kind: 'fiction', title, intro, text: [paragraph, ...], questions: [ Q x 5 ] }
POEM    = { type: 'mc', kind: 'poem', title, intro, stanzas: [ [line, ...], ... ], questions: [ Q x 4 ] }
Q       = { q, options: [string x 4], answer: 0-3, skill: 'detail'|'inference'|'vocab'|'language'|'purpose', explain }
GAPS    = { type: 'gaps', title, intro, text: [paragraph containing [[1]] .. [[5]]], options: [ { id: 'A'..'F', text } x 6 ],
            answers: { '1': 'C', ... '5': 'A' }, explain: { '1': '...', ... } }   // 5 gaps, 6 sentences, one is a decoy
MATCH   = { type: 'match', title, theme, intro, texts: [ { label: 'A'..'D', title, text } x 4 ], questions: [ { q, answer: 'A'..'D', explain } x 6 ] }
```

The skill report uses the five Q skills plus `cohesion` (every gap) and `compare` (every match question), shown as "Finding facts", "Reading between the lines", "Word meanings", "Poetry and word pictures", "Why the author wrote it", "How a text fits together" and "Comparing texts". Set `id`s are the score keys, so never reuse or rename one.

**Debug and test helpers** (`SQ.debug.oc`): `hub()`, `start(setIndex, 'practice'|'test')` (returns the run controller: `go(i)`, `goPart(p)`, `choose(i, letter)`, `tapGap(i)`, `finishPressed()`, `finish()`, `advance(seconds)`), `run()`, `items(setIndex)`, `results(setIndex, mode, 'perfect'|'mixed')`, `advance(seconds)` (moves the Mini test clock on without waiting) and `boot(flag)`.

## Voice

Read-aloud lives in `SQ.speech` (js/core.js). `SQ.speech.rank(voices)` is a pure function that returns the English voices best-first: it drops novelty, old robotic and Eloquence voices, then scores Premium/Enhanced/Natural/Siri/Google tags, a list of known natural names and the locale (en-AU first), with a penalty for "compact" voices. On a stock iPad that picks Karen (en-AU); an installed Enhanced or Premium voice wins. A saved choice (`voice` in `storyquest.v1`, matched by `voiceURI` then name) overrides the ranking. Text is spoken one sentence per utterance (Normal rate 0.92, Slower 0.78). Settings shows the top 6 voices with "Try it" buttons plus the speed choice. `node tests/voice.test.mjs` covers it with a stubbed `speechSynthesis` (ports `SQ_VOICE_PORT`/`SQ_VOICE_CDP`, screenshots to `SQ_VOICE_SHOTS`).
