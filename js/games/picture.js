/* Story Quest game: Picture It! (type 'picture'). Skill: visualising + attention to detail.
   Read the sentences, then drag stickers onto the faint spots of the scene to match the words.
   Scene coordinates: x/y = centre in % of the scene box (4:3), size = % of scene width. */
(function () {
  'use strict';
  var SQ = window.SQ, el = SQ.ui.el;

  SQ.rounds.picture.push({
    id: 'picture-0',
    title: 'Backyard Campout',
    sentences: [
      'In the backyard, the tent sits beside the tall tree.',
      'The round moon is high above the tree.',
      'A warm campfire burns in front of the tent.',
      'A sleepy owl is sitting on top of the tent.'
    ],
    scene: {
      bg: 'night',
      anchors: [{ emoji: '⛺', x: 30, y: 50, size: 22 }, { emoji: '🌲', x: 76, y: 46, size: 24 }],
      slots: [
        { id: 'tent-top', x: 30, y: 31 }, { id: 'sky-tree', x: 76, y: 12 }, { id: 'tent-front', x: 30, y: 80 },
        { id: 'between', x: 50, y: 60 }, { id: 'sky-mid', x: 50, y: 14 }, { id: 'tree-front', x: 76, y: 80 },
        { id: 'far-left', x: 8, y: 66 }, { id: 'sky-left', x: 8, y: 18 }
      ],
      stickers: [
        { id: 'moon', emoji: '🌙', label: 'moon' }, { id: 'fire', emoji: '🔥', label: 'campfire' }, { id: 'owl', emoji: '🦉', label: 'owl' },
        { id: 'fish', emoji: '🐟', label: 'fish' }, { id: 'sun', emoji: '☀️', label: 'sun' }, { id: 'dog', emoji: '🐶', label: 'dog' }
      ],
      solution: [
        { sticker: 'moon', slot: 'sky-tree', sentence: 1 },
        { sticker: 'fire', slot: 'tent-front', sentence: 2 },
        { sticker: 'owl', slot: 'tent-top', sentence: 3 }
      ]
    }
  }, {
    id: 'picture-1',
    title: 'Parrot Cove',
    sentences: [
      'The sandy island is on the left and the boat is on the right.',
      'A parrot is sitting on top of the island.',
      'A bright rainbow stretches high above the boat.',
      'A turtle is swimming between the island and the boat.',
      'A big whale is swimming below the boat.'
    ],
    scene: {
      bg: 'sea',
      anchors: [{ emoji: '🏝️', x: 22, y: 50, size: 26 }, { emoji: '⛵', x: 74, y: 47, size: 20 }],
      slots: [
        { id: 'isle-top', x: 22, y: 25 }, { id: 'boat-sky', x: 74, y: 14 }, { id: 'between', x: 48, y: 57 }, { id: 'boat-below', x: 74, y: 80 },
        { id: 'isle-below', x: 22, y: 80 }, { id: 'sky-mid', x: 48, y: 18 }, { id: 'boat-right', x: 92, y: 58 }
      ],
      stickers: [
        { id: 'parrot', emoji: '🦜', label: 'parrot' }, { id: 'rainbow', emoji: '🌈', label: 'rainbow' }, { id: 'turtle', emoji: '🐢', label: 'turtle' },
        { id: 'whale', emoji: '🐳', label: 'whale' }, { id: 'camel', emoji: '🐪', label: 'camel' }, { id: 'snowman', emoji: '⛄', label: 'snowman' }
      ],
      solution: [
        { sticker: 'parrot', slot: 'isle-top', sentence: 1 },
        { sticker: 'rainbow', slot: 'boat-sky', sentence: 2 },
        { sticker: 'turtle', slot: 'between', sentence: 3 },
        { sticker: 'whale', slot: 'boat-below', sentence: 4 }
      ]
    }
  }, {
    id: 'picture-2',
    title: 'Moon Base Mix-up',
    sentences: [
      'A big planet is on the left and a rocket is on the right.',
      'A little alien is waving from just below the planet.',
      'A tiny flying saucer is floating high above the rocket.',
      'A comet is zooming across the sky between the planet and the rocket.',
      'An astronaut is standing on the ground in front of the rocket.'
    ],
    scene: {
      bg: 'space',
      anchors: [{ emoji: '🪐', x: 27, y: 30, size: 22 }, { emoji: '🚀', x: 72, y: 52, size: 22 }],
      slots: [
        { id: 'planet-below', x: 27, y: 58 }, { id: 'rocket-above', x: 72, y: 14 }, { id: 'sky-between', x: 48, y: 30 },
        { id: 'rocket-front', x: 72, y: 84 }, { id: 'ground-mid', x: 48, y: 84 }, { id: 'ground-left', x: 8, y: 84 },
        { id: 'ground-right', x: 92, y: 84 }, { id: 'sky-right', x: 92, y: 30 }, { id: 'sky-left', x: 8, y: 12 }
      ],
      stickers: [
        { id: 'alien', emoji: '👽', label: 'alien' }, { id: 'saucer', emoji: '🛸', label: 'flying saucer' }, { id: 'comet', emoji: '☄️', label: 'comet' },
        { id: 'astronaut', emoji: '🧑‍🚀', label: 'astronaut' }, { id: 'cow', emoji: '🐄', label: 'cow' }, { id: 'pizza', emoji: '🍕', label: 'pizza' }
      ],
      solution: [
        { sticker: 'alien', slot: 'planet-below', sentence: 1 },
        { sticker: 'saucer', slot: 'rocket-above', sentence: 2 },
        { sticker: 'comet', slot: 'sky-between', sentence: 3 },
        { sticker: 'astronaut', slot: 'rocket-front', sentence: 4 }
      ]
    }
  });

  SQ.registerGame('picture', {
    mount: function (root, round, api) {
      var sc = round.scene;
      var timers = [], offs = [], ro = null, mo = null, dead = false;
      var where = {};                      // sticker id -> slot id (absent = in the tray)
      var locked = {};                     // sticker id -> true
      var sel = null, mistakes = 0, busy = false;
      var sol = {}; sc.solution.forEach(function (s) { sol[s.sticker] = s; });
      var neededCount = sc.solution.length;
      var stickerEls = {}, slotEls = {}, sentEls = [];
      var litSentence = null;

      function later(fn, ms) { var t = setTimeout(function () { if (!dead) fn(); }, ms); timers.push(t); return t; }

      /* ----- DOM ----- */
      var sentList = SQ.ui.scroller(el('div', 'pic-sents'));
      round.sentences.forEach(function (s, i) {
        var p = el('p', { class: 'story-text pic-sent', dataset: { sentence: i }, text: s });
        sentEls.push(p); sentList.appendChild(p);
      });
      var layoutEl = el('div', 'pic-layout');
      var left = el('div', 'pic-left panel panel-soft', [
        el('div', 'pic-left-head', [el('div', { class: 'label-muted', text: 'Read it, then build it!' }), el('span', 'pic-left-btns', [SQ.ui.readButton(function () { return round.sentences.join(' '); }), SQ.ui.expandButton(layoutEl)])]),
        sentList
      ]);

      var bg = el('div', 'pic-bg');
      var scene = el('div', { class: 'pic-scene bg-' + sc.bg }, [bg]);
      sc.anchors.forEach(function (a) {
        scene.appendChild(el('div', { class: 'pic-anchor', style: { left: a.x + '%', top: a.y + '%', fontSize: 'calc(var(--u) * ' + a.size + ')' }, text: a.emoji }));
      });
      sc.slots.forEach(function (s) {
        var d = el('div', { class: 'pic-slot', role: 'button', 'aria-label': 'Drop spot', dataset: { slot: s.id }, style: { left: s.x + '%', top: s.y + '%' } });
        d.addEventListener('click', function () { tapSlot(s.id); });
        slotEls[s.id] = d; scene.appendChild(d);
      });
      var stage = SQ.ui.pscroller(el('div', 'pic-stage', [scene]));

      var tray = el('div', 'pic-tray panel');
      tray.addEventListener('click', function () { tapTray(); });
      var tada = el('button', { class: 'btn btn-primary pic-tada', type: 'button', disabled: true, dataset: { act: 'tada' }, text: 'Ta-da! 🎉', onClick: check });
      var bar = el('div', 'pic-bar', [tray, tada]);
      var right = el('div', 'pic-right', [stage, bar]);
      layoutEl.appendChild(left); layoutEl.appendChild(right);
      root.appendChild(layoutEl);

      var order = SQ.ui.shuffle(sc.stickers.map(function (s) { return s.id; }));
      var byId = {}; sc.stickers.forEach(function (s) { byId[s.id] = s; });
      order.forEach(function (id) {
        var s = byId[id];
        var d = el('div', { class: 'pic-sticker', role: 'button', 'aria-label': s.label, tabindex: '-1', dataset: { sticker: id }, text: s.emoji });
        d.addEventListener('click', function (e) { e.stopPropagation(); });
        offs.push(SQ.drag.attach(d, {
          targets: function () { return sc.slots.filter(function (x) { return !slotLocked(x.id); }).map(function (x) { return slotEls[x.id]; }).concat([tray]); },
          disabled: function () { return busy || !!locked[id]; },
          radius: 60,
          onStart: function () { sel = null; syncSel(); },
          onTap: function () { tapSticker(id); },
          onDrop: function (t) {
            if (!t) return false;
            var before = snapshot();
            place(id, t === tray ? null : t.dataset.slot);
            api.sfx('drop');
            render(before, id);
            return true;
          }
        }));
        stickerEls[id] = d;
      });

      /* ----- sizing: keep the scene 4:3 and fit it to the stage ----- */
      function fit() {
        var w = stage.clientWidth, h = stage.clientHeight;
        if (SQ.phone.is()) {
          // phones: css/picture.css sizes the scene from the stage (full width, 4:3 by padding), so it is right in the same
          // layout pass as any change of the stage (More text, a scrollbar, rotation) with no timing involved; only the
          // unit the stickers scale with is measured here
          scene.style.width = ''; scene.style.height = '';
          if (scene.offsetWidth) scene.style.setProperty('--u', (scene.offsetWidth / 100) + 'px');
          return;
        }
        if (!w || !h) return;
        var sw = Math.floor(Math.min(w, h * 4 / 3));
        scene.style.width = sw + 'px';
        scene.style.height = Math.round(sw * 3 / 4) + 'px';
        scene.style.setProperty('--u', (sw / 100) + 'px');
      }
      if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(fit); ro.observe(stage); }
      else { window.addEventListener('resize', fit); offs.push(function () { window.removeEventListener('resize', fit); }); }
      // More text / Less text changes the layout without a frame being needed: re-measure at once (a microtask), not at the next frame
      if (typeof MutationObserver === 'function') { mo = new MutationObserver(fit); mo.observe(layoutEl, { attributes: true, attributeFilter: ['class'] }); }
      fit();

      /* ----- state ----- */
      function slotLocked(slotId) { return Object.keys(where).some(function (k) { return where[k] === slotId && locked[k]; }); }
      function occupant(slotId) { var f = null; Object.keys(where).forEach(function (k) { if (where[k] === slotId) f = k; }); return f; }
      function place(id, to) {
        var from = where[id] || null;
        if (locked[id] || from === to) return;
        if (to && slotLocked(to)) return;
        if (to === null) { delete where[id]; return; }
        var occ = occupant(to);
        if (occ) { if (from) where[occ] = from; else delete where[occ]; }
        where[id] = to;
      }
      function snapshot() {
        var r = {};
        Object.keys(stickerEls).forEach(function (k) { r[k] = stickerEls[k].getBoundingClientRect(); });
        return r;
      }
      function render(before, skip) {
        Object.keys(stickerEls).forEach(function (id) {
          var d = stickerEls[id], s = where[id];
          if (s) slotEls[s].appendChild(d); else tray.appendChild(d);
          d.classList.toggle('in-scene', !!s);
          d.classList.toggle('is-right', !!locked[id]);
        });
        sc.slots.forEach(function (x) { slotEls[x.id].classList.toggle('has-sticker', !!occupant(x.id)); });
        syncSel();
        tada.disabled = busy || Object.keys(where).length === 0;
        if (before) Object.keys(stickerEls).forEach(function (id) { if (id !== skip) SQ.drag.flip(stickerEls[id], before[id]); });
      }
      function syncSel() { Object.keys(stickerEls).forEach(function (id) { stickerEls[id].classList.toggle('is-selected', sel === id); }); }
      function clearLit() { if (litSentence !== null) { sentEls[litSentence].classList.remove('is-selected'); litSentence = null; } }

      /* ----- tap to pick, tap to place ----- */
      function tapSticker(id) {
        if (busy) return;
        if (sel === null) { sel = id; api.sfx('tap'); syncSel(); return; }
        if (sel === id) { sel = null; syncSel(); return; }
        var slot = where[id];
        var before = snapshot();
        if (slot) { place(sel, slot); api.sfx('drop'); sel = null; render(before); return; }
        if (where[sel]) { place(sel, null); api.sfx('drop'); sel = null; render(before); return; }
        sel = id; api.sfx('tap'); syncSel();
      }
      function tapSlot(slotId) {
        if (busy || sel === null || slotLocked(slotId)) return;
        var before = snapshot();
        place(sel, slotId); api.sfx('drop'); sel = null; render(before);
      }
      function tapTray() {
        if (busy || sel === null || !where[sel]) return;
        var before = snapshot();
        place(sel, null); api.sfx('drop'); sel = null; render(before);
      }

      /* ----- check ----- */
      function check() {
        if (busy || !Object.keys(where).length) return;
        busy = true; sel = null; tada.disabled = true; syncSel(); clearLit();
        var missing = [], decoy = null;
        sc.stickers.forEach(function (s) {
          var want = sol[s.id];
          if (want) { if (where[s.id] !== want.slot) missing.push(want); }
          else if (where[s.id] && !decoy) decoy = s;
        });
        if (!missing.length && !decoy) {
          sc.solution.forEach(function (s) { locked[s.sticker] = true; });
          render();
          api.setProgress(neededCount, neededCount, 'in place');
          api.sfx('win');
          scene.classList.add('is-done', 'is-party');
          later(function () { api.complete({ mistakes: mistakes }); }, 1900);
          return;
        }
        mistakes++;
        sc.solution.forEach(function (s) { if (where[s.sticker] === s.slot) locked[s.sticker] = true; });
        var lockedNow = Object.keys(locked).length;
        render();
        api.setProgress(lockedNow, neededCount, 'in place');
        Object.keys(where).forEach(function (id) { if (!locked[id]) stickerEls[id].classList.add('anim-shake'); });
        if (decoy) {
          api.nudge('Hmm, is there a ' + decoy.label + ' in the story?');
        } else {
          missing.sort(function (a, b) { return a.sentence - b.sentence; });
          litSentence = missing[0].sentence;
          sentEls[litSentence].classList.add('is-selected');
          api.nudge('Read this bit again!');
        }
        later(function () {
          var before = snapshot();
          Object.keys(where).forEach(function (id) { if (!locked[id]) { stickerEls[id].classList.remove('anim-shake'); delete where[id]; } });
          busy = false;
          render(before);
        }, 520);
      }

      render();
      api.setProgress(0, neededCount, 'in place');

      return function cleanup() {
        dead = true;
        timers.forEach(clearTimeout);
        offs.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } });
        if (ro) ro.disconnect();
        if (mo) mo.disconnect();
        SQ.speech.stop();
      };
    }
  });
})();
