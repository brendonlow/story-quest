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
      var wrap, trainEl, trayEl, goBtn, engine, overlay = null;

      function later(fn, ms) { var t = setTimeout(function () { if (!dead) fn(); }, ms); timers.push(t); return t; }

      /* ----- phase 1: read the story ----- */
      wrap = el('div', 'tr-wrap');
      root.appendChild(wrap);

      function showRead() {
        wrap.innerHTML = '';
        wrap.appendChild(el('div', 'tr-read panel panel-soft anim-fade-in', [
          el('div', 'tr-read-head', [el('span', { class: 'tr-read-emoji', text: '📖' }), el('span', { class: 'label-muted', text: 'Read the story' })]),
          el('p', { class: 'story-text tr-story', text: round.story }),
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
          var car = el('div', { class: 'tr-car', dataset: { carriage: i } }, [slot, el('div', 'tr-wheels', [el('i', 'tr-wheel'), el('i', 'tr-wheel')]), el('div', 'tr-badge', String(i + 1))]);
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
        var again = el('button', { class: 'btn btn-ghost', type: 'button', dataset: { act: 'reread' }, text: '📖 Read the story again', onClick: openStory });

        wrap.appendChild(el('p', { class: 'tr-intro', text: 'Uh oh, the story got jumbled! Put the cards on the train in the right order.' }));
        wrap.appendChild(trainEl);
        wrap.appendChild(trayEl);
        wrap.appendChild(el('div', 'tr-bar', [again, goBtn]));

        layout();
        render();
        api.setProgress(0, n, 'in place');
        if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(layout); ro.observe(wrap); }
        else { window.addEventListener('resize', layout); offs.push(function () { window.removeEventListener('resize', layout); }); }
      }

      /* ----- responsive layout: one row if it fits, else two ----- */
      function layout() {
        if (phase !== 2 || !trainEl) return;
        var W = wrap.clientWidth;
        if (!W) return;
        var cw1 = (W - ENGINE_W - GAP - (n - 1) * GAP) / n;
        var split = n;
        var cw = cw1;
        if (cw1 < 128) {
          split = Math.ceil(n / 2);
          cw = (W - ENGINE_W - GAP - (split - 1) * GAP) / split;
        }
        cw = Math.floor(Math.max(112, Math.min(170, cw)));
        var land = W > wrap.clientHeight * 1.2;
        var ch = land ? Math.min(176, cw + 28) : Math.min(150, Math.max(144, cw));
        wrap.style.setProperty('--cw', cw + 'px');
        wrap.style.setProperty('--ch', ch + 'px');
        // Card text as large as fits: fewer cards = bigger text; the emoji shrinks first when cards are many.
        var fs = land ? (n <= 4 ? 20 : n === 5 ? 18 : 17) : 15.5;
        var es = land ? (n <= 4 ? 50 : n === 5 ? 44 : 36) : 42;
        wrap.style.setProperty('--fs', fs + 'px');
        wrap.style.setProperty('--es', es + 'px');
        var key = split + ':' + cw;
        if (trainEl._key !== key) {
          trainEl._key = key;
          rows.forEach(function (r) { r.remove(); });
          rows = [];
          var row = el('div', 'tr-row'); row.appendChild(engine);
          rows.push(row);
          for (var i = 0; i < n; i++) {
            if (i === split) { row = el('div', 'tr-row'); rows.push(row); }
            row.appendChild(carEls[i]);
          }
          rows.forEach(function (r) { trainEl.appendChild(r); });
        }
        var inner = Math.max(1, wrap.clientWidth - 28);
        var per = Math.max(1, Math.floor((inner + GAP) / (cw + GAP)));
        var trows = Math.ceil(n / per);
        trayEl.style.minHeight = (trows * ch + (trows - 1) * GAP + 28 + 6) + 'px';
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

      /* ----- read the story again (free) ----- */
      function openStory() {
        if (overlay) return;
        overlay = el('div', { class: 'overlay', dataset: { overlay: 'story' } }, [
          el('div', 'overlay-card panel panel-soft tr-ov-card anim-pop', [
            el('div', { class: 'label-muted', text: 'The story' }),
            el('p', { class: 'story-text', text: round.story }),
            el('div', 'overlay-btns', [
              SQ.ui.readButton(function () { return round.story; }),
              el('button', { class: 'btn btn-primary', type: 'button', dataset: { act: 'close-story' }, text: 'Back to the train', onClick: closeStory })
            ])
          ])
        ]);
        root.appendChild(overlay);
      }
      function closeStory() { SQ.speech.stop(); if (overlay) { overlay.remove(); overlay = null; } }

      showRead();

      return function cleanup() {
        dead = true;
        timers.forEach(clearTimeout);
        offs.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } });
        if (ro) ro.disconnect();
        if (overlay) overlay.remove();
        SQ.speech.stop();
      };
    }
  });
})();
