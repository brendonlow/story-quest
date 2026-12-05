# Story Quest

A reading-comprehension game for 8 to 9 year olds, made for the iPad.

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

Plain HTML, CSS and classic scripts on a global `window.SQ`. No build, no npm, no modules, no CDN, no image files or web fonts: the art is emoji and CSS. Progress is kept in `localStorage` (`storyquest.v1`). Needs iPadOS 14.5 or later.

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
| `?placeholders=1` | The shell ignores the registered games and mounts the "still being built" placeholder on every stone (used by the shell test). |

Flags combine: `?play=picture:1&unlock=1`.

## Where things live

- `js/core.js` shared API: store, speech, sound, `SQ.ui.el`, `SQ.ui.readButton`
- `js/app.js` shell: home, island maps, round chrome, result overlay, island order (`ISLANDS`)
- `js/drag.js` Pointer Events drag helper used by Train and Picture
- `js/games/<type>.js` one file per mini-game. **The story content for each game is at the top of its file**, as `SQ.rounds.<type>.push({...})`. Each game has 3 rounds: index 0 is used on Backyard Bay, 1 on Pirate Cove, 2 on Rocket Rock.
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

## Tests

Each test starts its own static server and headless Chrome over CDP (plain Node, no Playwright), and kills only those. Run them one at a time:

```
node tests/shell.test.mjs
node tests/tap-games.test.mjs
node tests/drag-games.test.mjs
node tests/full.test.mjs
```

`full.test.mjs` plays all 15 stones from cleared storage with no debug flags (about two minutes). Override ports with `SQ_PORT`/`SQ_CDP`, `SQ_TAP_PORT`/`SQ_TAP_CDP`, `SQ_DRAG_PORT`/`SQ_DRAG_CDP`, `SQ_FULL_PORT`/`SQ_FULL_CDP`. Screenshots go to `.shots/` (git-ignored). Needs Google Chrome at `/Applications/Google Chrome.app`.
