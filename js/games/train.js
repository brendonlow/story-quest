/* Story Quest game: Story Train (type 'train'). Skill: sequencing / retelling.
   Read a short story, then put the jumbled event cards on the train carriages in order. */
(function () {
  'use strict';
  var SQ = window.SQ, el = SQ.ui.el;

  /* ---------- content: cards are listed in the CORRECT order ---------- */
  SQ.rounds.train.push({
    id: 'train-0',
    title: 'The Lost Kite',
    story: 'Sam took his new kite to the park. A big gust of wind snapped the string. The kite got stuck high in a tree. Then a gardener fetched it down with her ladder.',
    cards: [
      { emoji: '🪁', text: 'Sam took his new kite to the park.' },
      { emoji: '💨', text: 'A big gust of wind snapped the string.' },
      { emoji: '🌳', text: 'The kite got stuck high in a tree.' },
      { emoji: '🪜', text: 'A gardener fetched it with her ladder.' }
    ]
  }, {
    id: 'train-1',
    title: 'The Vanishing X',
    story: 'Captain Polly found a map marked with an X. She sailed to the rock shaped like a whale. At the rock, a wave washed the X right off the map! Luckily, her parrot remembered where the X had been. They dug in that spot and found a chest full of biscuits.',
    cards: [
      { emoji: '🗺️', text: 'Captain Polly found a map marked with an X.' },
      { emoji: '⛵', text: 'She sailed to the rock shaped like a whale.' },
      { emoji: '🌊', text: 'At the rock, a wave washed the X away.' },
      { emoji: '🦜', text: 'Her parrot remembered where the X had been.' },
      { emoji: '🍪', text: 'They dug there and found a chest of biscuits.' }
    ]
  }, {
    id: 'train-2',
    title: 'The Floating Picnic',
    story: 'Zoe packed a picnic for her rocket trip. She flew to a tiny, quiet moon. When she opened the basket, the food floated up into the air! Zoe bounced after it in giant leaps. She caught every bite in her space helmet. At last she sat on a rock and ate her lunch.',
    cards: [
      { emoji: '🧺', text: 'Zoe packed a picnic for her rocket trip.' },
      { emoji: '🚀', text: 'She flew to a tiny, quiet moon.' },
      { emoji: '🎈', text: 'She opened the basket and the food floated up.' },
      { emoji: '🦘', text: 'Zoe bounced after the food in giant leaps.' },
      { emoji: '👩‍🚀', text: 'She caught every bite in her space helmet.' },
      { emoji: '😋', text: 'She sat on a rock and ate at last.' }
    ]
  });

  var ENGINE_W = 92, GAP = 10;

  SQ.registerGame('train', {
    mount: function (root, round, api) {
      var n = round.cards.length;
      var timers = [], offs = [], ro = null, onWin = null, dead = false;
      var slots = [], locked = [], tray = [];      // slots[car] = card index or null; tray = card indices
      var sel = null, mistakes = 0, busy = false, phase = 1;
      var cards = [], carEls = [], slotEls = [], rows = [];
      var wrap, playEl, trainEl, trayEl, goBtn, engine, removeToggle = null, fitting = false;

      function later(fn, ms) { var t = setTimeout(function () { if (!dead) fn(); }, ms); timers.push(t); return t; }

      /* ----- phase 1: read the story ----- */
      wrap = el('div', 'tr-wrap');
      root.appendChild(wrap);

      function showRead() {
        wrap.innerHTML = '';
        wrap.appendChild(el('div', 'tr-read panel panel-soft anim-fade-in', [
          el('div', 'tr-read-head', [el('span', { class: 'tr-read-emoji', text: '📖' }), el('span', { class: 'label-muted', text: 'Read the story' })]),
          SQ.ui.scroller(el('div', 'tr-read-scroll', [el('p', { class: 'story-text tr-story', text: round.story })])),
          el('div', 'tr-read-btns', [
            SQ.ui.readButton(function () { return round.story; }),
            el('button', { class: 'btn btn-primary', type: 'button', dataset: { act: 'jumble' }, text: 'Jumble it! 🚂', onClick: function () { api.sfx('tap'); SQ.speech.stop(); startPlay(); } })
          ])
        ]));
      }

      /* ----- phase 2: build the train ----- */
      function jumbled() {
        var idx = round.cards.map(function (c, i) { return i; }), s;
        do { s = SQ.ui.shuffle(idx); } while (s.every(function (v, i) { return v === i; }));
        return s;
      }

      function startPlay() {
        phase = 2;
        wrap.innerHTML = '';
        slots = []; locked = []; carEls = []; slotEls = []; cards = [];
        for (var i = 0; i < n; i++) { slots.push(null); locked.push(false); }
        tray = jumbled();

        engine = el('div', 'tr-engine', [
          el('div', 'tr-eng-stack'),
          el('div', 'tr-eng-body', [el('div', 'tr-eng-window', '🧑‍✈️'), el('div', { class: 'tr-eng-label', text: 'START' })]),
          el('div', 'tr-wheels', [el('i', 'tr-wheel'), el('i', 'tr-wheel')])
        ]);
        round.cards.forEach(function (c, i) {
          var slot = el('div', { class: 'tr-slot', dataset: { car: i } }, [el('div', 'tr-num', String(i + 1)), el('div', 'tr-hint', 'drop here')]);
          var car = el('div', { class: 'tr-car', role: 'button', 'aria-label': 'Carriage ' + (i + 1), dataset: { carriage: i } }, [slot, el('div', 'tr-wheels', [el('i', 'tr-wheel'), el('i', 'tr-wheel')]), el('div', 'tr-badge', String(i + 1))]);
          car.addEventListener('click', function () { tapCar(i); });
          slotEls.push(slot); carEls.push(car);

          var card = el('div', { class: 'tr-card', role: 'button', tabindex: '-1', dataset: { card: i } }, [
            el('div', 'tr-card-emoji', c.emoji), el('div', 'tr-card-text', c.text)
          ]);
          card.addEventListener('click', function (e) { e.stopPropagation(); });
          offs.push(SQ.drag.attach(card, {
            targets: function () { return slotEls.filter(function (s, k) { return !locked[k]; }).concat([trayEl]); },
            disabled: function () { return busy || cardLocked(i); },
            onStart: function () { sel = null; syncSel(); },
            onTap: function () { tapCard(i); },
            onDrop: function (t) {
              if (!t) return false;
              var before = snapshot();
              place(i, t === trayEl ? 'tray' : +t.dataset.car);
              api.sfx('drop');
              render(before, i);
              return true;
            }
          }));
          cards.push(card);
        });

        trainEl = el('div', 'tr-train');
        trayEl = el('div', 'tr-tray panel panel-soft');
        trayEl.addEventListener('click', function () { tapTray(); });
        goBtn = el('button', { class: 'btn btn-primary', type: 'button', disabled: true, dataset: { act: 'go' }, text: 'Toot toot! Go 🚂', onClick: check });

        // "📖 Story": a panel that shares the screen with the train (a column beside it in landscape, a block above it in
        // portrait). Unlimited and free, closed by default, and it stays open until the child closes it.
        var storyPanel = SQ.ui.storyPanel('The story', function () { return round.story; }, 'tr-story-panel');
        storyPanel.hidden = true;
        var toggle = SQ.ui.storyToggle('Story', function (open) {
          storyPanel.hidden = !open;
          wrap.classList.toggle('has-story', open);
          if (!open) SQ.speech.stop();
          layout();
        });
        removeToggle = api.topAction(toggle.btn);

        playEl = el('div', 'tr-play', [
          el('p', { class: 'tr-intro', text: 'Uh oh, the story got jumbled! Put the cards on the train in the right order.' }),
          trainEl, trayEl,
          el('div', 'tr-bar', [goBtn])
        ]);
        wrap.appendChild(storyPanel);
        wrap.appendChild(playEl);

        layout();
        render();
        api.setProgress(0, n, 'in place');
        if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(layout); ro.observe(playEl); }
        else { window.addEventListener('resize', layout); offs.push(function () { window.removeEventListener('resize', layout); }); }
      }

      /* ----- responsive layout: measure and fit -----
         The train and tray are sized to the room that is really there (the story panel, the font and the screen all change it):
         one row of carriages if it fits, else two; cards as big as the height allows; the emoji and the spacing give way
         before the card text drops below 16px. Each candidate is applied to the DOM and measured, so a wider device font
         is handled too. */
      var LEVELS = ['', 'is-compact', 'is-tiny'];
      function setVars(c) {
        wrap.style.setProperty('--cw', c.cw + 'px');
        wrap.style.setProperty('--ch', c.ch + 'px');
        wrap.style.setProperty('--fs', c.fs + 'px');
        wrap.style.setProperty('--es', c.es + 'px');
        wrap.classList.toggle('no-emoji', !c.es);
        playEl.classList.remove('is-compact', 'is-tiny');
        if (LEVELS[c.level]) playEl.classList.add(LEVELS[c.level]);
        if (trainEl._split !== c.split) {
          trainEl._split = c.split;
          rows.forEach(function (r) { r.remove(); });
          rows = [];
          var row = el('div', 'tr-row'); row.appendChild(engine);
          rows.push(row);
          for (var k = 0; k < n; k++) {
            if (k > 0 && k % c.split === 0) { row = el('div', 'tr-row'); rows.push(row); }
            row.appendChild(carEls[k]);
          }
          rows.forEach(function (r) { trainEl.appendChild(r); });
        }
        var inner = Math.max(1, trayEl.clientWidth - (c.level ? 16 : 28));
        var per = Math.max(1, Math.floor((inner + 10) / (c.cw + 10)));
        var trows = Math.ceil(n / per);
        trayEl.style.minHeight = (trows * c.ch + (trows - 1) * 10 + (c.level ? 16 : 28) + 6) + 'px';
      }
      function playFits() { return playEl.scrollHeight <= playEl.clientHeight + 1 && playEl.scrollWidth <= playEl.clientWidth + 1; }
      function textFits() { return cards.every(function (c) { return c.scrollHeight <= c.clientHeight + 1 && c.scrollWidth <= c.clientWidth + 1; }); }
      function layout() {
        if (phase !== 2 || !playEl || fitting) return;
        var W = playEl.clientWidth, H = playEl.clientHeight;
        if (!W || !H) return;
        fitting = true;
        try {
          var land = W > H * 1.1, big = W >= 1000 && H >= 600;
          var fs0 = land ? (n <= 4 ? 21 : n === 5 ? 19 : 18) : 17, es0 = land ? (n <= 4 ? 50 : n === 5 ? 44 : 38) : 40;
          if (big) fs0 += 2;
          var variants = [[fs0, es0], [fs0, Math.round(es0 * .72)], [fs0, Math.round(es0 * .5)], [16, Math.round(es0 * .5)], [16, 0]];
          var splits = [n]; if (n > 3) splits.push(Math.ceil(n / 2)); if (n > 4 && Math.ceil(n / 3) < Math.ceil(n / 2)) splits.push(Math.ceil(n / 3));
          var best = null;
          for (var level = 0; level < LEVELS.length && !(best && best.ch >= best.ideal * .8); level++) {
            var found = null;
            for (var v = 0; v < variants.length && !found; v++) {
              splits.forEach(function (split) {
                var engW = level === 2 ? 64 : 92;
                var cwMax = Math.min(big ? 220 : 200, Math.floor((W - engW - GAP - (split - 1) * GAP) / split));
                if (cwMax < 104) return;
                [0, 22, 44].forEach(function (d) {
                  var cw = cwMax - d;
                  if (cw < 104) return;
                  var c = { level: level, split: split, cw: cw, fs: variants[v][0], es: variants[v][1], ch: 0 };
                  var hi = Math.min(big ? 230 : 190, cw + 40), lo = 70, ok = null;
                  c.ideal = Math.min(hi, land ? cw + (big ? 44 : 28) : Math.max(144, cw));
                  hi = Math.min(hi, c.ideal);
                  setVars(Object.assign({}, c, { ch: lo }));
                  if (!playFits()) return;
                  while (hi - lo > 3) {            // largest height that still fits the play area
                    var mid = Math.floor((hi + lo) / 2);
                    setVars(Object.assign({}, c, { ch: mid }));
                    if (playFits()) lo = mid; else hi = mid;
                  }
                  c.ch = lo;
                  setVars(c);
                  if (!playFits() || !textFits()) return;
                  c.score = c.ch + c.cw * .3 + (split === n ? 24 : 0);
                  if (!found || c.score > found.score) found = c;
                });
              });
            }
            if (found && (!best || found.ch > best.ch)) best = found;
          }
          if (!best) {
            // Nothing fits (a tiny window): keep the text whole and let the game area scroll.
            var room = function (k) { return Math.floor((W - 92 - GAP - (k - 1) * GAP) / k); };
            var sp = splits[splits.length - 1];
            for (var q = 0; q < splits.length; q++) if (room(splits[q]) >= 112) { sp = splits[q]; break; }
            best = { level: 1, split: sp, cw: Math.max(104, Math.min(200, room(sp))), ch: 124, fs: 16, es: 0 };
          }
          setVars(best);
        } finally { fitting = false; }
      }

      /* ----- state moves ----- */
      function cardLocked(c) { var k = slots.indexOf(c); return k >= 0 && locked[k]; }
      function place(c, to) {
        var from = slots.indexOf(c);
        if (from >= 0 && locked[from]) return;
        if (to === 'tray') {
          if (from >= 0) { slots[from] = null; tray.push(c); }
          return;
        }
        if (locked[to] || to === from) return;
        var occ = slots[to];
        if (from >= 0) slots[from] = occ;
        else {
          var ti = tray.indexOf(c);
          if (occ !== null) tray.splice(ti, 1, occ); else tray.splice(ti, 1);
        }
        slots[to] = c;
      }

      function snapshot() {
        return cards.map(function (c) { return c.isConnected ? c.getBoundingClientRect() : null; });
      }
      function render(before, skip) {
        slotEls.forEach(function (s, k) {
          var c = slots[k];
          if (c !== null) s.appendChild(cards[c]);
          s.classList.toggle('is-full', c !== null);
          s.classList.toggle('is-right', locked[k]);
          carEls[k].classList.toggle('is-locked', locked[k]);
        });
        tray.forEach(function (c) { trayEl.appendChild(cards[c]); });
        trayEl.classList.toggle('is-empty', tray.length === 0);
        cards.forEach(function (c, i) {
          c.classList.toggle('is-right', cardLocked(i));
          c.classList.toggle('is-locked', cardLocked(i));
        });
        syncSel();
        goBtn.disabled = busy || slots.some(function (v) { return v === null; });
        if (before) cards.forEach(function (c, i) { if (i !== skip && before[i]) SQ.drag.flip(c, before[i]); });
      }
      function syncSel() { cards.forEach(function (c, i) { c.classList.toggle('is-selected', sel === i); }); }

      /* ----- tap-to-pick then tap-to-place ----- */
      function tapCard(i) {
        if (busy) return;
        var k = slots.indexOf(i);
        if (sel === null) { sel = i; api.sfx('tap'); syncSel(); return; }
        if (sel === i) { sel = null; syncSel(); return; }
        var before = snapshot();
        if (k >= 0) { place(sel, k); api.sfx('drop'); sel = null; render(before); return; }
        if (slots.indexOf(sel) >= 0) { place(sel, 'tray'); api.sfx('drop'); sel = null; render(before); return; }
        sel = i; api.sfx('tap'); syncSel();
      }
      function tapCar(k) {
        if (busy || sel === null || locked[k]) return;
        var before = snapshot();
        place(sel, k); api.sfx('drop'); sel = null; render(before);
      }
      function tapTray() {
        if (busy || sel === null || slots.indexOf(sel) < 0) return;
        var before = snapshot();
        place(sel, 'tray'); api.sfx('drop'); sel = null; render(before);
      }

      /* ----- check ----- */
      function check() {
        if (busy || slots.some(function (v) { return v === null; })) return;
        busy = true; sel = null; goBtn.disabled = true; syncSel();
        var right = slots.map(function (c, k) { return c === k; });
        if (right.every(Boolean)) {
          slots.forEach(function (c, k) { locked[k] = true; });
          render();
          api.setProgress(n, n, 'in place');
          api.sfx('win');
          trainEl.classList.add('is-happy');
          later(function () {
            trainEl.classList.remove('is-happy');
            trainEl.classList.add('is-going');
            var puffs = 0;
            (function puff() {
              if (puffs++ > 9) return;
              var p = el('span', { class: 'tr-puff', text: '💨', style: { animationDelay: '0s' } });
              engine.appendChild(p);
              later(function () { p.remove(); }, 1100);
              later(puff, 170);
            })();
          }, 700);
          later(function () { api.complete({ mistakes: mistakes }); }, 2900);
          return;
        }
        mistakes++;
        var lockedNow = 0;
        slots.forEach(function (c, k) {
          if (right[k]) { locked[k] = true; }
          if (locked[k]) lockedNow++;
        });
        render();
        api.setProgress(lockedNow, n, 'in place');
        slots.forEach(function (c, k) { if (!locked[k]) cards[c].classList.add('anim-shake'); });
        api.nudge('Some carriages are right! What happened first, next, and last?');
        later(function () {
          var before = snapshot();
          slots.forEach(function (c, k) {
            if (!locked[k]) { cards[c].classList.remove('anim-shake'); tray.push(c); slots[k] = null; }
          });
          busy = false;
          render(before);
        }, 520);
      }

      showRead();

      return function cleanup() {
        dead = true;
        timers.forEach(clearTimeout);
        offs.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } });
        if (ro) ro.disconnect();
        if (removeToggle) removeToggle();
        SQ.speech.stop();
      };
    }
  });
})();
