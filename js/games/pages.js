/* Story Quest: Treasure Trail (type 'pages'). Skill: who / what / where / why / what-next questions. */
(function () {
  'use strict';
  var SQ = window.SQ;
  var el = SQ.ui.el;

  /* ---------- 3 adventures x 4 pages: index 0 Backyard Bay, 1 Pirate Cove, 2 Rocket Rock ---------- */
  SQ.rounds.pages.push({
    id: 'pages-0',
    title: 'The Backyard Campout',
    pages: [
      { text: 'On Saturday, Tilly and her little brother Sam put up a tent in the backyard. Sam carried the torch and Tilly carried the pillows. Their dog Pepper ran circles around them.',
        qType: 'WHO', q: 'Who carried the torch?', answer: 'Sam', wrong: ['Tilly', 'Pepper'],
        explain: 'Sam carried the torch. Tilly had the pillows.' },
      { text: 'After dinner, the stars came out. Tilly and Sam heard a rustle under the lemon tree. They crept over with the torch.',
        qType: 'WHERE', q: 'Where did the rustle come from?', answer: 'Under the lemon tree', wrong: ['Inside the tent', 'Behind the shed'],
        explain: 'They heard the rustle under the lemon tree.' },
      { text: 'The torch lit up a fluffy possum. It was munching on a biscuit that Sam had dropped. “He must be hungry!” said Sam.',
        qType: 'WHY', q: 'Why did Sam think the possum was hungry?', answer: 'It was munching on a biscuit.', wrong: ['It was asleep on the grass.', 'It was hiding from Pepper.'],
        explain: 'The possum was munching a biscuit, so Sam guessed it was hungry.' },
      { text: 'Tilly and Sam crawled into their sleeping bags. Pepper snored on the pillows. Tilly yawned and switched off the torch.',
        qType: 'WHAT NEXT', q: 'What will Tilly and Sam most likely do next?', answer: 'Fall asleep', wrong: ['Build a new tent', 'Go to school'],
        explain: 'Snoring, yawning and the torch going off are all sleepy clues.' }
    ]
  });

  SQ.rounds.pages.push({
    id: 'pages-1',
    title: 'Captain Pip and the Hidden Treasure',
    pages: [
      { text: 'Captain Pip sailed her ship, the Marmalade, out of Pirate Cove. Her crew was Barney the cook and a parrot named Kipper. They were off to find a hidden treasure.',
        qType: 'WHAT', q: 'What were they sailing off to find?', answer: 'A hidden treasure', wrong: ['A lost parrot', 'A brand new ship'],
        explain: 'The last sentence says they were off to find a hidden treasure.' },
      { text: 'Captain Pip looked up at the sky. Dark clouds were rolling in and the waves grew taller. “Drop the sails!” she shouted.',
        qType: 'WHY', q: 'Why did Captain Pip want the sails down?', answer: 'A storm was coming.', wrong: ['She wanted to go faster.', 'The crew had fallen asleep.'],
        explain: 'Dark clouds and tall waves were clues that a storm was coming.' },
      { text: 'The storm passed and the Marmalade bumped against a sandy island. Kipper flew up into a crooked palm tree. “There’s a big X in the sand below me!” he squawked.',
        qType: 'WHERE', q: 'Where did Kipper see the X?', answer: 'In the sand under the palm tree', wrong: ['On the ship’s sail', 'At the bottom of the sea'],
        explain: 'Kipper was up the palm tree and saw the X in the sand below.' },
      { text: 'Barney fetched a shovel from the ship. Captain Pip marched across the sand to the big X. She rolled up her sleeves and grinned.',
        qType: 'WHAT NEXT', q: 'What will Captain Pip most likely do next?', answer: 'Dig in the sand', wrong: ['Sail back home', 'Have a nap under the tree'],
        explain: 'A shovel, a big X and rolled-up sleeves all point to digging.' }
    ]
  });

  SQ.rounds.pages.push({
    id: 'pages-2',
    title: 'Zara’s Rocket Rescue',
    pages: [
      { text: 'Astronaut Zara steered her silver rocket towards Rocket Rock. Dot, a small round robot, looked after the map. Zara’s pet frog, Splodge, snoozed in a box.',
        qType: 'WHO', q: 'Who looked after the map?', answer: 'Dot', wrong: ['Zara', 'Splodge'],
        explain: 'Dot the robot looked after the map. Zara steered.' },
      { text: 'Halfway there, a red light began to blink. “We are almost out of fuel!” beeped Dot. Zara steered towards a tiny moon nearby.',
        qType: 'WHY', q: 'Why did Zara steer towards the tiny moon?', answer: 'The rocket was almost out of fuel.', wrong: ['Splodge wanted to play.', 'Dot lost the map.'],
        explain: 'The rocket needed fuel, so she headed for the moon to land.' },
      { text: 'Zara landed with a gentle bump. The ground was covered in glowing blue pebbles. Dot dropped one into the fuel tank, and the tank began to hum.',
        qType: 'WHAT', q: 'What did Dot put in the fuel tank?', answer: 'A glowing blue pebble', wrong: ['A spare map', 'A bucket of water'],
        explain: 'Dot dropped one of the glowing blue pebbles into the tank.' },
      { text: 'The tank hummed and the red light turned green. “Ready!” beeped Dot. Zara buckled her seat belt and put her hand on the lever.',
        qType: 'WHAT NEXT', q: 'What will Zara do next?', answer: 'Blast off again', wrong: ['Stay on the moon forever', 'Look for a new robot'],
        explain: 'Green light, seat belt on and a hand on the lever: she is about to blast off.' }
    ]
  });

  /* ---------- game ---------- */
  SQ.registerGame('pages', {
    mount: function (root, round, api) {
      var timers = [];
      var dead = false;
      function later(fn, ms) { var t = setTimeout(function () { if (!dead) fn(); }, ms); timers.push(t); return t; }

      var total = round.pages.length;
      var pi = 0, right = 0, mistakes = 0, answered = false;

      /* trail: 4 stones climbing to a chest */
      var nodes = [];
      var path = el('div', 'pg-path');
      for (var n = 0; n < total; n++) {
        var stone = el('div', { class: 'pg-node pg-stone', dataset: { n: n } }, [el('span', { class: 'pg-num', text: String(n + 1) })]);
        nodes.push(stone);
        path.appendChild(stone);
      }
      var chest = el('div', { class: 'pg-node pg-chest' }, [el('span', { class: 'pg-gem', text: '💎' }), el('span', { class: 'pg-chest-label', text: 'Treasure!' })]);
      nodes.push(chest);
      path.appendChild(chest);
      var boat = el('div', { class: 'pg-boat', text: '⛵' });
      nodes[0].appendChild(boat);
      nodes[0].classList.add('is-here');
      var trail = el('div', 'pg-trail panel panel-soft', [path]);

      /* page card */
      var pageLabel = el('span', { class: 'label-muted pg-pagelabel', text: '' });
      var pageText = el('p', { class: 'story-text pg-text', text: '' });
      var readBtn = SQ.ui.readButton(function () { var p = round.pages[pi]; return p.text + ' ' + p.q; });
      // The page text is the flexible part: it shrinks and scrolls inside the card; the question and options keep their size.
      var textBox = SQ.ui.scroller(el('div', 'pg-textbox', [pageText]));
      var pgRoot = el('div', 'pg');
      var card = el('div', 'pg-card panel panel-soft', [el('div', 'pg-cardtop', [pageLabel, el('span', 'pg-cardbtns', [readBtn, SQ.ui.expandButton(pgRoot)])]), textBox]);
      var badge = el('span', { class: 'pg-badge', text: '' });
      var qEl = el('h2', { class: 'pg-q', text: '' });
      var opts = el('div', 'pg-opts');
      // The "well done" explanation sits beside the Next button on tablets and inside the scrolling question area on
      // phones (two copies; css shows one), so on a phone only the button is pinned.
      var explain = el('div', { class: 'pg-explain', hidden: true });
      var explainPh = el('div', { class: 'pg-explain pg-explain-ph', hidden: true });
      var nextBtn = el('button', { class: 'btn btn-primary pg-next', type: 'button', hidden: true, dataset: { act: 'pg-next' }, onClick: onNext, text: 'Next page ➜' });
      var foot = el('div', 'pg-foot', [explain, nextBtn]);
      var task = SQ.ui.pscroller(el('div', 'pg-task', [el('div', 'pg-qrow', [badge, qEl]), opts, explainPh]));
      var main = el('div', 'pg-main', [card, task, foot]);
      pgRoot.appendChild(trail); pgRoot.appendChild(main);
      root.appendChild(pgRoot);

      function showPage() {
        var p = round.pages[pi];
        answered = false;
        pageLabel.textContent = 'Page ' + (pi + 1) + ' of ' + total;
        pageText.textContent = p.text; textBox.scrollTop = 0;
        badge.textContent = p.qType + ' question';
        qEl.textContent = p.q;
        explain.hidden = true; explainPh.hidden = true; nextBtn.hidden = true;
        task.scrollTop = 0;
        opts.innerHTML = '';
        SQ.ui.shuffle([p.answer].concat(p.wrong)).forEach(function (txt) {
          var b = el('button', { class: 'btn pg-opt', type: 'button', text: txt, onClick: function () { onOpt(b, txt); } });
          opts.appendChild(b);
        });
        card.classList.remove('anim-fade-in'); void card.offsetWidth; card.classList.add('anim-fade-in');
      }

      function hop(toIdx) {
        var from = boat.getBoundingClientRect();
        nodes.forEach(function (nd, i) { nd.classList.toggle('is-here', i === toIdx); });
        nodes[toIdx].appendChild(boat);
        var to = boat.getBoundingClientRect();
        var dx = from.left - to.left, dy = from.top - to.top;
        if (boat.animate) {
          boat.animate([
            { transform: 'translate(' + dx + 'px,' + dy + 'px)' },
            { transform: 'translate(' + (dx / 2) + 'px,' + (dy / 2 - 46) + 'px) rotate(-8deg)', offset: 0.5 },
            { transform: 'translate(0,0)' }
          ], { duration: 650, easing: 'ease-in-out' });
        }
      }

      function onOpt(btn, txt) {
        if (answered || dead || btn.disabled) return;
        var p = round.pages[pi];
        if (txt === p.answer) {
          answered = true;
          btn.classList.add('is-right');
          Array.prototype.forEach.call(opts.children, function (b) { if (b !== btn) { b.disabled = true; b.classList.add('pg-dim'); } });
          btn.disabled = false; btn.style.pointerEvents = 'none';
          api.sfx('right');
          right++;
          api.setProgress(right, total, 'pages');
          explain.hidden = false; explain.textContent = p.explain;
          explainPh.hidden = false; explainPh.textContent = p.explain;
          nodes[pi].classList.add('is-done');
          nodes[pi].querySelector('.pg-num').textContent = '✓';
          hop(pi + 1);
          if (pi >= total - 1) {
            chest.classList.add('is-open', 'anim-bounce');
            nextBtn.textContent = 'Open the chest! 🎁';
            nextBtn.hidden = false;
            later(function () { api.complete({ mistakes: mistakes }); }, 2600);
          } else {
            nextBtn.textContent = 'Next page ➜';
            nextBtn.hidden = false;
          }
        } else {
          mistakes++;
          api.sfx('wrong');
          api.nudge('Have another look at the page!');
          btn.classList.remove('anim-shake'); void btn.offsetWidth; btn.classList.add('anim-shake');
          btn.style.pointerEvents = 'none';
          later(function () { btn.classList.remove('anim-shake'); btn.classList.add('pg-dim'); btn.disabled = true; }, 420);
        }
      }

      function onNext() {
        if (dead) return;
        if (pi >= total - 1) { api.complete({ mistakes: mistakes }); return; }
        api.sfx('tap');
        pi++;
        showPage();
      }

      api.setProgress(0, total, 'pages');
      showPage();

      return function cleanup() {
        dead = true;
        timers.forEach(clearTimeout);
        SQ.speech.stop();
      };
    }
  });
})();
