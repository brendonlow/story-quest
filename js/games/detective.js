/* Story Quest: Story Detective (type 'detective'). Skill: inference + finding evidence in the text. */
(function () {
  'use strict';
  var SQ = window.SQ;
  var el = SQ.ui.el;

  /* ---------- 3 cases: index 0 Backyard Bay, 1 Pirate Cove, 2 Rocket Rock ---------- */
  SQ.rounds.detective.push({
    id: 'detective-0',
    title: 'The Missing Lunch',
    sentences: [
      'Mia put her lunch box on the porch step and ran back inside for her hat.',
      'When she came out, the lid was open.',
      'The sandwich inside was gone!',
      'Under the bench, Biscuit the dog wagged his tail.',
      'There were crumbs all over his nose.',
      'Mia giggled and made a new sandwich.'
    ],
    questions: [
      { q: 'Who ate Mia’s sandwich?', answer: [4],
        explain: 'Crumbs all over his nose: Biscuit has the messy clue!',
        hint: 'Look for someone with a messy face.' },
      { q: 'How could Biscuit reach the sandwich?', answer: [0, 1],
        explain: 'The box was left on a low step with its lid open.',
        hint: 'Think about where the lunch box was, and what was open.' },
      { q: 'How does Mia feel about Biscuit?', answer: [5],
        explain: 'She giggled and made a new sandwich. She is not cross at all.',
        hint: 'What did Mia do at the end? Her actions show her feelings.' }
    ],
    solved: 'Biscuit nibbled the sandwich, and Mia is not one bit cross.'
  });

  SQ.rounds.detective.push({
    id: 'detective-1',
    title: 'The Biscuit Bandit',
    sentences: [
      'Captain Rosie baked a tray of ginger biscuits for her crew.',
      'She left them on deck to cool and went to fetch the milk.',
      'When she came back, the tray was empty!',
      'A trail of sticky crumbs led across the deck to a barrel.',
      'Two green feathers poked out of the top.',
      'Squawk! Then a very full parrot burped.'
    ],
    questions: [
      { q: 'Who took the biscuits?', answer: [4, 5],
        explain: 'Green feathers and a squawk: it was the parrot!',
        hint: 'Which sentences tell you what kind of animal is in the barrel?' },
      { q: 'Where is the thief hiding?', answer: [3, 4],
        explain: 'The crumb trail leads straight to the barrel.',
        hint: 'Follow the crumbs!' },
      { q: 'How does the parrot feel now?', answer: [5],
        explain: 'A burp tells us the parrot is very full.',
        hint: 'Think about what you do after a big snack.' }
    ],
    solved: 'A full, burpy parrot gobbled the lot and hid in the barrel.'
  });

  SQ.rounds.detective.push({
    id: 'detective-2',
    title: 'The Sock Snatcher',
    sentences: [
      'Astronaut Jo woke up on the Rocket Rock space station.',
      'Her stripy sock was missing again!',
      'In space, anything not tied down floats about.',
      'The air vent by her bed hummed and sucked in the air.',
      'Jo peeked inside and saw a stripy toe poking out.',
      'She tugged, and out popped one very dizzy sock.'
    ],
    questions: [
      { q: 'Why did the sock drift away from Jo’s bed?', answer: [2],
        explain: 'In space, loose things float, so the sock drifted off.',
        hint: 'What happens to things that are not tied down in space?' },
      { q: 'What pulled the sock into the vent?', answer: [3],
        explain: 'The vent sucks in air, and the sock got pulled along with it.',
        hint: 'Which sentence says what the vent was doing?' },
      { q: 'How does Jo know the toe in the vent is her sock?', answer: [1, 4],
        explain: 'Her missing sock was stripy, and the toe in the vent was stripy too.',
        hint: 'Match the look of the sock to the look of the toe.' }
    ],
    solved: 'A floaty sock got sucked into the vent. Case closed!'
  });

  /* ---------- game ---------- */
  var NUDGES = ['Good thinking, but look again!', 'Nearly! Try another sentence.', 'Hmm, that is not the best clue. Look again!', 'Keep looking, detective!'];

  SQ.registerGame('detective', {
    mount: function (root, round, api) {
      var timers = [];
      var dead = false;
      function later(fn, ms) { var t = setTimeout(function () { if (!dead) fn(); }, ms); timers.push(t); return t; }

      var qi = 0, solvedN = 0, mistakes = 0, qMiss = 0, nudgeN = 0;
      var selected = -1, resolved = false, tried = [];
      var rows = [];

      var qText = el('div', { class: 'dt-q', text: '' });
      var hintEl = el('div', { class: 'dt-hint', hidden: true });
      var bubble = el('div', 'dt-bubble panel anim-fade-in', [qText, hintEl]);
      var instr = el('p', { class: 'dt-instr', text: 'Tap the sentence that is your best clue.' });
      var explain = el('div', { class: 'dt-explain panel anim-pop', hidden: true });
      var readBtn = SQ.ui.readButton(function () {
        return round.sentences.join(' ') + ' ' + round.questions[qi].q;
      });
      var goBtn = el('button', { class: 'btn btn-primary dt-go', type: 'button', disabled: true, dataset: { act: 'dt-go' }, text: 'That’s my clue!', onClick: onGo });
      var solvedBox = el('div', { class: 'dt-solved panel anim-pop', hidden: true });

      // The sentence list is the flexible part: it shrinks and scrolls inside the panel while the question and buttons stay put.
      var list = SQ.ui.scroller(el('div', 'dt-list'));
      var story = el('div', 'dt-story panel panel-soft' + (round.sentences.length > 5 ? ' is-dense' : ''), [list]);
      var wrap = el('div', 'dt');
      // phones: a head over the sentence pane with the "More text" control (hidden on tablets)
      story.insertBefore(el('div', 'ph-head', [el('span', { class: 'label-muted', text: '📖 The story' }), SQ.ui.expandButton(wrap)]), list);
      round.sentences.forEach(function (s, i) {
        var row = el('button', { class: 'dt-row story-text', type: 'button', dataset: { i: i }, onClick: function () { onRow(i); } }, [el('span', { class: 'dt-row-text', text: s })]);
        rows.push(row);
        list.appendChild(row);
      });

      var fox = el('div', 'dt-fox', [el('span', { class: 'dt-fox-face', text: '🦊' }), el('span', { class: 'dt-glass', text: '🔍' })]);
      // dt-task is the question area: on phones it scrolls inside itself while the buttons stay pinned under it
      var side = el('div', 'dt-side', [
        SQ.ui.pscroller(el('div', 'dt-task', [el('div', 'dt-pipwrap', [fox, bubble]), instr, explain, solvedBox])),
        el('div', 'dt-actions', [readBtn, goBtn])
      ]);
      wrap.appendChild(story); wrap.appendChild(side);
      root.appendChild(wrap);

      function showQuestion() {
        var q = round.questions[qi];
        qMiss = 0; selected = -1; resolved = false; tried = [];
        qText.textContent = q.q;
        hintEl.hidden = true; hintEl.textContent = '';
        explain.hidden = true; instr.hidden = false;
        goBtn.textContent = 'That’s my clue!'; goBtn.disabled = true;
        rows.forEach(function (r) {
          r.className = 'dt-row story-text'; r.disabled = false;
          var mk = r.querySelector('.dt-mark'); if (mk) r.removeChild(mk);
        });
        bubble.classList.remove('anim-fade-in'); void bubble.offsetWidth; bubble.classList.add('anim-fade-in');
      }

      function onRow(i) {
        if (resolved || dead || rows[i].classList.contains('is-tried')) return;
        api.sfx('tap');
        selected = i;
        rows.forEach(function (r, n) { r.classList.toggle('is-selected', n === i); });
        goBtn.disabled = false;
      }

      function onGo() {
        if (dead) return;
        if (resolved) {
          qi++;
          api.sfx('tap');
          showQuestion();
          return;
        }
        if (selected < 0) return;
        var q = round.questions[qi];
        var i = selected;
        if (q.answer.indexOf(i) >= 0) {
          resolved = true;
          rows.forEach(function (r) { r.classList.remove('is-selected'); });
          rows[i].classList.add('is-right', 'anim-pop');
          rows[i].appendChild(el('span', { class: 'dt-mark', text: '🔍' }));
          api.sfx('right');
          solvedN++;
          api.setProgress(solvedN, round.questions.length, 'clues');
          instr.hidden = true;
          explain.hidden = false;
          explain.textContent = q.explain;
          explain.classList.remove('anim-pop'); void explain.offsetWidth; explain.classList.add('anim-pop');
          hintEl.hidden = true;
          if (solvedN >= round.questions.length) {
            goBtn.hidden = true;
            readBtn.hidden = true;
            solvedBox.hidden = false;
            solvedBox.innerHTML = '';
            solvedBox.appendChild(el('div', { class: 'dt-case', text: 'Case closed! 🎉' }));
            solvedBox.appendChild(el('div', { class: 'dt-solved-line', text: round.solved }));
            later(function () { api.complete({ mistakes: mistakes }); }, 2800);
          } else {
            goBtn.textContent = 'Next clue';
          }
        } else {
          mistakes++; qMiss++;
          tried.push(i);
          selected = -1;
          var r = rows[i];
          r.classList.remove('is-selected', 'anim-shake'); void r.offsetWidth; r.classList.add('anim-shake');
          goBtn.disabled = true;
          api.sfx('wrong');
          api.nudge(NUDGES[nudgeN++ % NUDGES.length]);
          if (qMiss >= 2) { hintEl.hidden = false; hintEl.textContent = '💡 ' + q.hint; }
          if (qMiss >= 3) tried.forEach(function (t) { rows[t].classList.add('is-tried'); });
          later(function () { r.classList.remove('anim-shake'); }, 450);
        }
      }

      api.setProgress(0, round.questions.length, 'clues');
      showQuestion();

      return function cleanup() {
        dead = true;
        timers.forEach(clearTimeout);
        SQ.speech.stop();
      };
    }
  });
})();
