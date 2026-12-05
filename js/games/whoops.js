/* Story Quest: Whoops! Robot Mix-Ups (type 'whoops'). Skill: recalling details + noticing what does not fit. */
(function () {
  'use strict';
  var SQ = window.SQ;
  var el = SQ.ui.el;

  /* retell: strings and exactly 3 mix-up objects, in reading order. Punctuation that follows a mix-up
     starts the next string with no space, so it stays glued to the mix-up word. */
  SQ.rounds.whoops.push({
    id: 'whoops-0',
    title: 'Ben’s Seed',
    story: 'Ben planted a sunflower seed in a red pot. He watered it every morning before school. After two weeks, a tiny green shoot popped up. Ben cheered!',
    retell: [
      'Ben planted a sunflower seed in a ',
      { wrong: 'blue', right: 'red', others: ['yellow', 'pink'] },
      ' pot. He watered it every ',
      { wrong: 'midnight', right: 'morning', others: ['weekend', 'lunchtime'] },
      ' before school. After two weeks, a tiny ',
      { wrong: 'purple', right: 'green', others: ['orange', 'brown'] },
      ' shoot popped up. Ben cheered!'
    ]
  });

  SQ.rounds.whoops.push({
    id: 'whoops-1',
    title: 'Captain Moss and the Bottle',
    story: 'Captain Moss found a map inside a bottle on the beach. It showed a cave behind three palm trees. She rowed across the bay with her crab, Clive. Under the tallest tree, they found gold coins.',
    retell: [
      'Captain Moss found a map inside a bottle on the beach. It showed a cave behind ',
      { wrong: 'five', right: 'three', others: ['two', 'four'] },
      ' palm trees. She rowed across the bay with her ',
      { wrong: 'elephant', right: 'crab', others: ['parrot', 'seagull'] },
      ', Clive. Under the ',
      { wrong: 'shortest', right: 'tallest', others: ['middle', 'oldest'] },
      ' tree, they found gold coins.'
    ]
  });

  SQ.rounds.whoops.push({
    id: 'whoops-2',
    title: 'Lila’s Floaty Lunch',
    story: 'Lila packed seven cheese sandwiches for her trip to Rocket Rock. At lunchtime, they all floated out of the bag. She caught one in her helmet. Then she gobbled it up with a giggle.',
    retell: [
      'Lila packed ',
      { wrong: 'twelve', right: 'seven', others: ['five', 'nine'] },
      ' cheese sandwiches for her trip to Rocket Rock. At lunchtime, they all ',
      { wrong: 'sank', right: 'floated', others: ['jumped', 'rolled'] },
      ' out of the bag. She caught one ',
      { wrong: 'in a saucepan', right: 'in her helmet', others: ['in her glove', 'in her boot'] },
      '. Then she gobbled it up with a giggle.'
    ]
  });

  var BOLT_FIXED = ['Oops! Silly me.', 'Oh yes, that is right!', 'Ha! I knew that. ...Almost.'];

  /* turn a retell into tokens: plain words, and mix-up tokens (possibly several words) */
  function tokenise(retell) {
    var toks = [], last = null, mixN = 0;
    retell.forEach(function (part) {
      if (typeof part === 'string') {
        var s = part;
        if (last && last.mix && /^\S/.test(s)) {
          var glue = s.match(/^\S+/)[0];
          last.suffix += glue;
          s = s.slice(glue.length);
        }
        (s.match(/\S+/g) || []).forEach(function (w) { last = { text: w, mix: null, suffix: '' }; toks.push(last); });
      } else {
        last = { text: part.wrong, mix: part, suffix: '', n: mixN++ };
        toks.push(last);
      }
    });
    return toks;
  }

  SQ.registerGame('whoops', {
    mount: function (root, round, api) {
      var timers = [];
      var dead = false;
      function later(fn, ms) { var t = setTimeout(function () { if (!dead) fn(); }, ms); timers.push(t); return t; }

      var total = round.retell.filter(function (p) { return typeof p !== 'string'; }).length;
      var mistakes = 0, fixed = 0, wordMiss = 0, fixLine = 0, peeksLeft = 2;
      var wrap = null, current = null; // current = selected token record {tok, node}
      var recs = [];

      /* ---------- phase 1: read the real story ---------- */
      function phaseRead() {
        var readBtn = SQ.ui.readButton(function () { return round.story; });
        var go = el('button', { class: 'btn btn-primary', type: 'button', dataset: { act: 'wh-got-it' }, text: 'I’ve got it!', onClick: function () { api.sfx('tap'); phaseRetell(); } });
        var card = el('div', 'wh-readcard panel panel-soft', [
          el('div', { class: 'label-muted', text: '📖 Read the real story' }),
          el('p', { class: 'story-text wh-readtext', text: round.story }),
          el('div', 'wh-readbtns', [readBtn, go])
        ]);
        var bolt = el('div', 'wh-boltsmall', [el('span', { class: 'wh-bolt-face', text: '🤖' }), el('span', { class: 'label-muted', text: 'Bolt is listening. He will retell it next!' })]);
        wrap = el('div', 'wh wh-phase1', [card, bolt]);
        root.appendChild(wrap);
      }

      /* ---------- phase 2: Bolt retells ---------- */
      function phaseRetell() {
        SQ.speech.stop();
        root.removeChild(wrap);
        api.setProgress(0, total, 'mix-ups fixed');

        var retellBox = el('div', 'wh-retell');
        var toks = tokenise(round.retell);
        toks.forEach(function (t, i) {
          var node = el('button', { class: 'wh-tok story-text', type: 'button', text: t.text + t.suffix });
          var rec = { tok: t, node: node, done: false };
          node.addEventListener('click', function () { onTok(rec); });
          recs.push(rec);
          retellBox.appendChild(node);
          if (i < toks.length - 1) retellBox.appendChild(document.createTextNode(' '));
        });
        var retellPanel = el('div', 'wh-retellpanel panel panel-soft', [
          el('div', { class: 'label-muted', text: 'Bolt tells the story back... tap the bits he got wrong!' }),
          retellBox
        ]);
        var chooser = el('div', { class: 'wh-chooser panel anim-fade-in', hidden: true });

        var boltSay = el('div', { class: 'wh-say panel', text: 'I remember EVERYTHING! ...I think.' });
        var peekLabel = el('span', { class: 'wh-peekcount label-muted', text: '2 peeks left' });
        var peekBtn = el('button', { class: 'btn btn-ghost wh-peekbtn', type: 'button', dataset: { act: 'wh-peek' }, onClick: openPeek }, [el('span', { text: '👀 Peek at the real story' })]);
        var side = el('div', 'wh-side', [
          el('div', 'wh-bolt', [el('span', { class: 'wh-bolt-face', text: '🤖' })]),
          boltSay,
          el('div', 'wh-peekwrap', [peekBtn, peekLabel])
        ]);
        wrap = el('div', 'wh wh-phase2', [el('div', 'wh-main', [retellPanel, chooser]), side]);
        root.appendChild(wrap);

        function say(t) { boltSay.textContent = t; boltSay.classList.remove('anim-pop'); void boltSay.offsetWidth; boltSay.classList.add('anim-pop'); }
        function wobble(n) { n.classList.remove('anim-shake'); void n.offsetWidth; n.classList.add('anim-shake'); later(function () { n.classList.remove('anim-shake'); }, 450); }

        function onTok(rec) {
          if (dead || rec.done) return;
          if (rec.tok.mix) {
            api.sfx('tap');
            if (current && current !== rec) current.node.classList.remove('is-selected');
            current = rec;
            rec.node.classList.add('is-selected');
            showChooser(rec);
          } else {
            wordMiss++; mistakes++;
            api.sfx('wrong');
            wobble(rec.node);
            if (wordMiss % 2 === 1) api.nudge('That bit matches the story.');
          }
        }

        function showChooser(rec) {
          var m = rec.tok.mix;
          chooser.hidden = false;
          chooser.innerHTML = '';
          chooser.appendChild(el('div', { class: 'wh-chooser-q', text: 'Good spotting! What did the story really say?' }));
          var row = el('div', 'wh-options');
          SQ.ui.shuffle([m.right].concat(m.others)).forEach(function (txt) {
            var b = el('button', { class: 'btn wh-opt', type: 'button', text: txt });
            b.addEventListener('click', function () { onPick(rec, b, txt); });
            row.appendChild(b);
          });
          chooser.appendChild(row);
          chooser.classList.remove('anim-fade-in'); void chooser.offsetWidth; chooser.classList.add('anim-fade-in');
        }

        function onPick(rec, btn, txt) {
          if (dead || rec.done || current !== rec) return;
          var m = rec.tok.mix;
          if (txt === m.right) {
            rec.done = true;
            current = null;
            api.sfx('right');
            rec.node.classList.remove('is-selected');
            rec.node.classList.add('is-right');
            rec.node.innerHTML = '';
            rec.node.appendChild(el('s', { class: 'wh-old', text: m.wrong }));
            rec.node.appendChild(document.createTextNode(' '));
            rec.node.appendChild(el('b', { class: 'wh-new', text: m.right }));
            if (rec.tok.suffix) rec.node.appendChild(document.createTextNode(rec.tok.suffix));
            chooser.hidden = true;
            fixed++;
            api.setProgress(fixed, total, 'mix-ups fixed');
            if (fixed >= total) {
              say('Thanks! Now I remember.');
              later(function () { api.complete({ mistakes: mistakes }); }, 2400);
            } else {
              say(BOLT_FIXED[fixLine++ % BOLT_FIXED.length]);
            }
          } else {
            mistakes++;
            api.sfx('wrong');
            btn.classList.remove('anim-shake'); void btn.offsetWidth; btn.classList.add('anim-shake');
            btn.style.pointerEvents = 'none';
            later(function () { btn.classList.remove('anim-shake'); btn.disabled = true; btn.classList.add('wh-dim'); }, 420);
          }
        }

        function openPeek() {
          if (dead || peeksLeft <= 0 || root.querySelector('.wh-peek')) return;
          api.sfx('tap');
          peeksLeft--;
          peekLabel.textContent = peeksLeft > 0 ? peeksLeft + (peeksLeft === 1 ? ' peek left' : ' peeks left') : 'No peeks left';
          var readBtn = SQ.ui.readButton(function () { return round.story; });
          var overlay = el('div', { class: 'wh-peek', dataset: { overlay: 'peek' } }, [
            el('div', 'wh-peekcard panel panel-soft anim-pop', [
              el('div', { class: 'label-muted', text: '👀 The real story' }),
              el('p', { class: 'story-text wh-readtext', text: round.story }),
              el('div', 'wh-readbtns', [readBtn, el('button', { class: 'btn btn-primary', type: 'button', dataset: { act: 'wh-peek-close' }, text: 'Got it!', onClick: function () { SQ.speech.stop(); root.removeChild(overlay); syncPeek(); } })])
            ])
          ]);
          root.appendChild(overlay);
          syncPeek();
        }
        function syncPeek() { peekBtn.disabled = peeksLeft <= 0; }
      }

      phaseRead();

      return function cleanup() {
        dead = true;
        timers.forEach(clearTimeout);
        SQ.speech.stop();
      };
    }
  });
})();
