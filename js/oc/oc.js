/* Story Quest: OC Trainer. Exam-style reading practice (hub, split-screen runner, results, review).
   Data lives in js/oc/sets.js (SQ.oc.sets). This file is the screens. Scores are kept in SQ.store (state.oc), never in the 45 stars. */
(function () {
  'use strict';
  var SQ = window.SQ, el = SQ.ui.el, store = SQ.store;
  var oc = SQ.oc = SQ.oc || {};

  var LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
  var SKILLS = [
    ['detail', 'Finding facts'],
    ['inference', 'Reading between the lines'],
    ['vocab', 'Word meanings'],
    ['language', 'Poetry and word pictures'],
    ['purpose', 'Why the author wrote it'],
    ['cohesion', 'How a text fits together'],
    ['compare', 'Comparing texts']
  ];
  var KIND_NAME = { fiction: 'Story', poem: 'Poem', gaps: 'Missing sentences', match: 'Which text?' };
  var MODE_NAME = { practice: 'Practice', test: 'Mini test' };
  var SECONDS_PER_ANSWER = 75;

  function sets() { return oc.sets || []; }
  function tap() { SQ.audio.play('tap'); }
  function wobble(node) {
    if (!node) return;
    node.classList.remove('anim-shake');
    void node.offsetWidth;
    node.classList.add('anim-shake');
    setTimeout(function () { node.classList.remove('anim-shake'); }, 450);
  }
  function skillName(k) { for (var i = 0; i < SKILLS.length; i++) if (SKILLS[i][0] === k) return SKILLS[i][1]; return k; }
  function mmss(sec) { sec = Math.max(0, Math.ceil(sec)); var m = Math.floor(sec / 60), s = sec % 60; return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
  function byNum(a, b) { return parseInt(a, 10) - parseInt(b, 10); }

  /* ---------- the flat list of answerable items in a set ---------- */
  // 20 items per set: every mc question, every gap, every match question. All answers are letters ('A'..'F').
  function build(set) {
    var items = [], parts = [];
    set.parts.forEach(function (p, pi) {
      var kind = p.type === 'mc' ? p.kind : p.type;
      var part = { index: pi, kind: kind, def: p, first: items.length, count: 0 };
      if (p.type === 'mc') {
        p.questions.forEach(function (q, qi) {
          items.push({ part: pi, n: qi + 1, type: 'mc', skill: q.skill, q: q.q, correct: LETTERS[q.answer], explain: q.explain,
            choices: q.options.map(function (t, k) { return { id: LETTERS[k], text: t }; }) });
        });
      } else if (p.type === 'gaps') {
        Object.keys(p.answers).sort(byNum).forEach(function (g, k) {
          items.push({ part: pi, n: k + 1, gap: g, type: 'gaps', skill: 'cohesion', correct: p.answers[g], explain: (p.explain || {})[g] || '',
            choices: p.options.map(function (o) { return { id: o.id, text: o.text }; }) });
        });
      } else if (p.type === 'match') {
        p.questions.forEach(function (q, qi) {
          items.push({ part: pi, n: qi + 1, type: 'match', skill: 'compare', q: q.q, correct: q.answer, explain: q.explain,
            choices: p.texts.map(function (t) { return { id: t.label, text: t.title }; }) });
        });
      }
      part.count = items.length - part.first;
      parts.push(part);
    });
    return { set: set, items: items, parts: parts, total: items.length };
  }
  function choiceText(it, id) { for (var i = 0; i < it.choices.length; i++) if (it.choices[i].id === id) return it.choices[i].text; return ''; }
  function itemLabel(it) { return it.type === 'gaps' ? 'Gap ' + it.gap : 'Question ' + it.n; }

  /* ---------- best scores ---------- */
  function bestOf(setId, mode) { var b = store.ocBest(setId, mode); return typeof b === 'number' ? b : null; }
  function setTotal(set) { return build(set).total; }
  oc.bestTest = function () {
    var best = null;
    sets().forEach(function (s) {
      var b = bestOf(s.id, 'test');
      if (b !== null && (best === null || b > best.score)) best = { score: b, total: setTotal(s) };
    });
    return best;
  };

  /* ---------- home banner (called by js/app.js) ---------- */
  oc.banner = function () {
    var best = oc.bestTest();
    return el('button', { class: 'oc-banner panel', type: 'button', dataset: { act: 'oc' }, onClick: function () { tap(); showHub(); } }, [
      el('span', { class: 'oc-banner-art', text: '🎓', 'aria-hidden': 'true' }),
      el('span', { class: 'oc-banner-txt' }, [
        el('span', { class: 'oc-banner-name', text: 'OC Trainer' }),
        el('span', { class: 'oc-banner-line', text: 'Practice for the Opportunity Class test' })
      ]),
      best ? el('span', { class: 'chip oc-banner-best', text: 'Best mini test ' + best.score + ' / ' + best.total }) : null,
      el('span', { class: 'oc-banner-go', text: '➜', 'aria-hidden': 'true' })
    ]);
  };

  /* ---------- hub ---------- */
  function showHub() {
    SQ.speech.stop();
    var screen = el('div', 'screen oc-hub');
    var timerBox = el('div', 'oc-timer-btns');
    function paintTimer() {
      timerBox.innerHTML = '';
      [[false, 'Off'], [true, 'On']].forEach(function (o) {
        var on = !!store.state.oc.timer === o[0];
        var b = el('button', { class: 'btn speed-btn oc-tbtn' + (on ? ' is-on' : ''), type: 'button', 'aria-pressed': on ? 'true' : 'false', dataset: { timer: o[0] ? 'on' : 'off' }, text: (on ? '✓ ' : '') + o[1] });
        b.addEventListener('click', function () { tap(); store.setOcTimer(o[0]); paintTimer(); });
        timerBox.appendChild(b);
      });
    }
    paintTimer();

    var cards = sets().map(function (set, i) {
      var total = setTotal(set);
      function mode(m, label, sub) {
        var best = bestOf(set.id, m);
        return el('div', 'oc-modebox', [
          el('button', { class: 'btn oc-mode is-' + m, type: 'button', dataset: { act: 'oc-' + m, set: i }, onClick: function () { tap(); startRun(i, m); } }, [
            el('span', { class: 'oc-mode-name', text: label }),
            el('span', { class: 'oc-mode-sub', text: sub })
          ]),
          el('p', { class: 'oc-best' + (best === null ? ' is-none' : ''), dataset: { best: m }, text: best === null ? 'Not played yet' : 'Best ' + best + ' / ' + total })
        ]);
      }
      return el('section', { class: 'oc-setcard panel', dataset: { set: i }, 'aria-label': set.title }, [
        el('div', 'oc-sethead', [
          el('span', { class: 'oc-setemoji', text: set.emoji || '📖', 'aria-hidden': 'true' }),
          el('div', 'oc-settitles', [el('h2', { class: 'oc-settitle', text: set.title }), el('p', { class: 'oc-setmeta', text: total + ' questions · ' + set.parts.length + ' parts' })])
        ]),
        el('div', 'oc-modes', [mode('practice', 'Practice', 'Hints as you go'), mode('test', 'Mini test', 'No help until the end')])
      ]);
    });

    screen.appendChild(el('div', 'oc-hub-top', [
      el('button', { class: 'round-btn', type: 'button', 'aria-label': 'Back to home', dataset: { act: 'oc-home' }, text: '🏠', onClick: function () { tap(); SQ.shell.home(); } }),
      el('div', 'oc-hub-title', [
        el('h1', { class: 'oc-h1', text: 'OC Trainer' }),
        el('p', { class: 'oc-hub-intro', text: 'Read each text carefully. The answer is always in the words.' })
      ]),
      el('span', { class: 'oc-hub-art', text: '🎓', 'aria-hidden': 'true' })
    ]));
    screen.appendChild(el('div', 'oc-sets', cards.length ? cards : [el('p', { class: 'oc-hub-intro', text: 'No practice sets are installed yet.' })]));
    screen.appendChild(el('div', 'oc-timer panel panel-soft', [
      el('div', 'oc-timer-txt', [
        el('span', { class: 'oc-timer-name', text: '⏱ Mini test timer' }),
        el('span', { class: 'oc-timer-sub', text: 'On: 75 seconds per answer, so 25 minutes for 20.' })
      ]),
      timerBox
    ]));
    screen.appendChild(el('p', { class: 'oc-grownups' }, [el('strong', { text: 'For grown-ups: ' }), 'These are original practice texts in the style of the NSW Opportunity Class reading test. They are not official test questions.']));
    SQ.shell.go(screen);
  }

  /* ---------- a run: practice or mini test ---------- */
  function startRun(setIndex, mode) {
    var set = sets()[setIndex];
    if (!set) { showHub(); return null; }
    var model = build(set);
    var run = {
      setIndex: setIndex, set: set, model: model, mode: mode, total: model.total,
      ans: [], cur: [], done: [], tried: [], nudge: [],
      cursor: 0, armedGap: null, armedSent: null,
      timerOn: mode === 'test' && !!store.state.oc.timer,
      remaining: model.total * SECONDS_PER_ANSWER, clockHidden: false, timedOut: false, saved: false, result: null
    };
    for (var i = 0; i < model.total; i++) run.tried[i] = {};
    return mount(run, false);
  }

  function usedBy(run, id, part) {  // the item (in this gaps part) whose current placed sentence is id
    for (var i = part.first; i < part.first + part.count; i++) if (run.cur[i] === id) return i;
    return null;
  }
  function isAnswered(run, i) { return run.mode === 'practice' ? !!run.done[i] : run.ans[i] != null; }
  function isRight(run, i) { return run.ans[i] != null && run.ans[i] === run.model.items[i].correct; }

  function tally(run) {
    var skills = {}, score = 0;
    SKILLS.forEach(function (s) { skills[s[0]] = [0, 0]; });
    run.model.items.forEach(function (it, i) {
      var r = isRight(run, i);
      if (!skills[it.skill]) skills[it.skill] = [0, 0];
      skills[it.skill][1]++;
      if (r) { skills[it.skill][0]++; score++; }
    });
    return { score: score, total: run.total, skills: skills };
  }

  function dialog(host, title, text, buttons) {
    var ov = el('div', { class: 'overlay', dataset: { overlay: 'oc' }, role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
      el('div', 'overlay-card panel anim-pop', [
        el('h2', { text: title }),
        text ? el('p', { text: text }) : null,
        el('div', 'overlay-btns', buttons)
      ])
    ]);
    host.appendChild(ov);
    var first = ov.querySelector('button');
    if (first) first.focus({ preventScroll: true });
    return ov;
  }

  var FOCUS_ATTRS = ['data-opt', 'data-sent', 'data-gapchip', 'data-gap', 'data-dot', 'data-act'];

  // Builds the runner screen. review === true: read-only look back at one item from the results.
  function mount(run, review) {
    var model = run.model, items = model.items, practice = run.mode === 'practice';
    var ui = { partIndex: -1, gapNodes: {}, textScroll: null };
    var timer = null, lastTick = 0, alive = true;

    var title = el('h1', { class: 'round-title oc-title' });
    var chip = el('div', { class: 'chip oc-prog' });
    var closeBtn = el('button', { class: 'round-btn', type: 'button', 'aria-label': review ? 'Back to results' : 'Close', dataset: { act: 'oc-close' }, text: '✕', onClick: onClose });
    var clock = null;
    if (!review && run.timerOn) {
      clock = el('button', { class: 'oc-clock', type: 'button', dataset: { act: 'oc-clock' }, onClick: function () { run.clockHidden = !run.clockHidden; paintClock(); } });
    }
    var top = el('div', 'round-top oc-top', [closeBtn, title, clock, chip]);
    var split = el('div', 'oc-split');
    var nav = el('div', 'oc-nav');
    var body = el('div', { class: 'round-body oc-body' }, [split, nav]);
    var screen = el('div', { class: 'screen round-screen oc-screen', dataset: { mode: review ? 'review' : run.mode } }, [top, body]);
    var textPane = null, qpane = SQ.ui.scroller(el('section', { class: 'oc-qpane panel', 'aria-label': 'Question' })); // a last-resort scroller (wide fonts); the layouts are tuned so it rarely moves

    /* ----- top bar ----- */
    function curItem() { return items[run.cursor]; }
    function curPart() { return model.parts[curItem().part]; }
    function paintTop() {
      var p = curPart();
      title.textContent = 'Part ' + (p.index + 1) + ' of ' + model.parts.length + ' · ' + KIND_NAME[p.kind];
      chip.textContent = (run.cursor + 1) + ' of ' + run.total;
      chip.dataset.short = (run.cursor + 1) + '/' + run.total; // phones show this short form
      chip.setAttribute('aria-label', 'Item ' + (run.cursor + 1) + ' of ' + run.total);
    }
    function paintClock() {
      if (!clock) return;
      var sec = Math.max(0, Math.ceil(run.remaining));
      clock.textContent = run.clockHidden ? '⏱ Show time' : '⏱ ' + mmss(sec);
      clock.setAttribute('aria-pressed', run.clockHidden ? 'false' : 'true');
      clock.setAttribute('aria-label', run.clockHidden ? 'Show the time left' : 'Time left ' + Math.floor(sec / 60) + ' minutes ' + (sec % 60) + ' seconds. Tap to hide the clock.');
    }
    function onClose() {
      tap();
      if (review) { showResults(run); return; }
      if (practice) { showHub(); return; }
      var ov = dialog(screen, 'Leave the test?', 'Your answers will not be saved.', [
        el('button', { class: 'btn btn-primary', type: 'button', dataset: { act: 'oc-keep' }, text: 'Keep going', onClick: function () { tap(); ov.remove(); } }),
        el('button', { class: 'btn btn-ghost', type: 'button', dataset: { act: 'oc-leave' }, text: 'Leave', onClick: function () { tap(); showHub(); } })
      ]);
    }

    /* ----- the text pane (rebuilt only when the part changes) ----- */
    function partText(part) {
      var d = part.def, out = [d.title];
      if (part.kind === 'fiction') out = out.concat(d.text);
      else if (part.kind === 'poem') d.stanzas.forEach(function (st) { out.push(st.join('\n')); });
      else if (part.kind === 'gaps') {
        d.text.forEach(function (t) {
          out.push(t.replace(/\[\[(\d+)\]\]/g, function (m, g) {
            var i = itemOfGap(part, g), id = review ? items[i].correct : run.cur[i];
            return id ? choiceText(items[i], id) : 'Gap ' + g + '.';
          }));
        });
      } else d.texts.forEach(function (t) { out.push('Text ' + t.label + '. ' + t.title + '.'); out.push(t.text); });
      return out.join('\n');
    }
    function itemOfGap(part, g) { for (var i = part.first; i < part.first + part.count; i++) if (String(items[i].gap) === String(g)) return i; return part.first; }

    function buildText(part) {
      var d = part.def, kids = [];
      ui.gapNodes = {};
      if (part.kind === 'fiction') d.text.forEach(function (t) { kids.push(el('p', { class: 'story-text oc-para', text: t })); });
      else if (part.kind === 'poem') d.stanzas.forEach(function (st) {
        kids.push(el('div', 'oc-stanza', st.map(function (line) { return el('div', { class: 'story-text oc-line', text: line }); })));
      });
      else if (part.kind === 'gaps') d.text.forEach(function (t) {
        var p = el('p', 'story-text oc-para'), re = /\[\[(\d+)\]\]/g, last = 0, m;
        while ((m = re.exec(t))) {
          if (m.index > last) p.appendChild(document.createTextNode(t.slice(last, m.index)));
          p.appendChild(makeSlot(part, m[1]));
          last = re.lastIndex;
        }
        if (last < t.length) p.appendChild(document.createTextNode(t.slice(last)));
        kids.push(p);
      });
      else d.texts.forEach(function (t) {
        kids.push(el('article', { class: 'oc-card', dataset: { text: t.label } }, [
          el('h3', { class: 'oc-card-head' }, [el('span', { class: 'oc-card-letter', text: t.label }), el('span', { text: t.title })]),
          el('p', { class: 'story-text oc-para', text: t.text })
        ]));
      });
      var scroll = SQ.ui.scroller(el('div', 'oc-textscroll', kids));
      ui.textScroll = scroll;

      var head = el('div', 'oc-texthead', [el('h2', { class: 'oc-ptitle', text: d.title })]);
      var headBtns = el('span', 'oc-head-btns');
      if (practice || review) headBtns.appendChild(SQ.ui.readButton(function () { return partText(part); }));
      headBtns.appendChild(SQ.ui.expandButton(split)); // phones: "More text" grows the text pane
      head.appendChild(headBtns);
      var pane = el('section', { class: 'oc-textpane panel panel-soft', dataset: { kind: part.kind }, 'aria-label': 'Text: ' + d.title }, [head]);
      if (d.intro) pane.appendChild(el('p', { class: 'oc-intro', text: d.intro }));
      if (part.kind === 'match') {
        pane.appendChild(el('div', { class: 'oc-jump', role: 'group', 'aria-label': 'Jump to a text' }, d.texts.map(function (t) {
          return el('button', { class: 'oc-jumpchip', type: 'button', dataset: { jump: t.label }, 'aria-label': 'Jump to text ' + t.label, text: t.label, onClick: function () {
            tap();
            var card = scroll.querySelector('[data-text="' + t.label + '"]');
            if (card) scroll.scrollTop = card.offsetTop - 2;
          } });
        })));
      }
      pane.appendChild(scroll);
      return pane;
    }

    function makeSlot(part, g) {
      var b = el('button', { class: 'oc-gap', type: 'button', dataset: { gap: g }, onClick: function () { tapGap(itemOfGap(part, g)); } });
      ui.gapNodes[g] = b;
      return b;
    }
    function paintGaps() {
      var part = curPart();
      if (part.kind !== 'gaps') return;
      Object.keys(ui.gapNodes).forEach(function (g) {
        var b = ui.gapNodes[g], i = itemOfGap(part, g), it = items[i], id = review ? it.correct : run.cur[i];
        var armed = run.armedGap === i;
        b.innerHTML = '';
        b.appendChild(el('span', { class: 'oc-gapnum', text: g }));
        b.appendChild(id ? el('span', { class: 'story-text oc-gaptxt', text: choiceText(it, id) }) : el('span', { class: 'oc-gapph', text: review ? '' : 'tap to fill' }));
        var right = id && id === it.correct;
        b.className = 'oc-gap' + (id ? ' is-filled' : '') + (armed ? ' is-selected' : '') + (i === run.cursor ? ' is-current' : '') + ((practice && run.done[i]) || review ? ' is-right' : '');
        b.setAttribute('aria-label', 'Gap ' + g + (id ? ', ' + choiceText(it, id) : ', empty') + (right && practice ? ', correct' : ''));
        b.setAttribute('aria-pressed', armed ? 'true' : 'false');
        if (review) b.setAttribute('aria-current', i === run.cursor ? 'true' : 'false');
      });
    }

    /* ----- question pane ----- */
    function feedback(i) {
      var it = items[i];
      if (review) {
        var kids = [];
        if (run.ans[i] == null) kids.push(el('p', { class: 'oc-fb-note', text: 'No answer was given for this one.' }));
        kids.push(el('p', { class: 'oc-fb-explain', text: it.explain }));
        return el('div', { class: 'oc-feedback is-review', dataset: { fb: 'review' } }, kids);
      }
      if (!practice) return null;
      if (run.done[i]) return el('div', { class: 'oc-feedback is-right', role: 'status', dataset: { fb: 'right' } }, [el('span', { class: 'oc-fb-icon', text: '✓', 'aria-hidden': 'true' }), el('p', { class: 'oc-fb-explain', text: it.explain })]);
      if (run.nudge[i]) return el('div', { class: 'oc-feedback is-nudge', role: 'status', dataset: { fb: 'nudge' } }, [el('span', { class: 'oc-fb-icon', text: '🦊', 'aria-hidden': 'true' }), el('p', { class: 'oc-fb-explain', text: 'Look again at the text.' })]);
      return null;
    }

    function renderQuestion() {
      var focusSel = null, f = document.activeElement;
      if (f && qpane.contains(f)) FOCUS_ATTRS.some(function (a) { var v = f.getAttribute(a); if (v !== null) { focusSel = '[' + a + '="' + v + '"]'; return true; } return false; });
      var i = run.cursor, it = items[i], part = curPart();
      qpane.innerHTML = '';
      qpane.dataset.kind = part.kind;
      var fb = feedback(i);
      if (it.type === 'gaps') {
        qpane.appendChild(gapsPane(i, it, part, fb));
        // phones: a one-row chip strip stays pinned at the top of the pane while the sentences scroll under it (a wrapped, two-row strip would eat the pane, so it scrolls with them)
        var strip = qpane.querySelector('.oc-gapchips'), pin = !!strip && SQ.phone.is() && strip.offsetHeight <= 56;
        qpane.classList.toggle('chips-pin', pin);
        qpane.style.setProperty('--chips-h', pin ? (strip.offsetHeight + 10) + 'px' : '0px');
      } else {
        qpane.appendChild(el('p', { class: 'oc-q', text: it.q }));
        qpane.appendChild(el('div', { class: 'oc-opts' + (it.type === 'match' ? ' is-grid' : ''), role: 'group', 'aria-label': 'Answers' }, it.choices.map(function (c) { return optionButton(i, it, c); })));
        if (fb) qpane.appendChild(fb);
      }
      qpane.scrollTop = 0;
      qpane.dispatchEvent(new Event('scroll')); // refresh the "more below" fade for the rebuilt content
      if (focusSel) { var n = screen.querySelector(focusSel); if (n && !n.disabled) n.focus({ preventScroll: true }); }
    }

    function optionButton(i, it, c) {
      var cls = 'btn oc-opt', pressed = false, disabled = false, tag = null;
      if (review) {
        disabled = true;
        if (c.id === it.correct) { cls += ' is-right'; }
        else if (run.ans[i] === c.id) { cls += ' is-theirs'; tag = 'Your answer'; }
        if (c.id === it.correct && run.ans[i] === c.id) tag = 'Your answer';
        pressed = run.ans[i] === c.id;
      } else if (practice) {
        if (run.done[i]) { disabled = true; if (c.id === it.correct) { cls += ' is-right'; pressed = true; } }
        else if (run.tried[i][c.id]) { cls += ' is-wrong'; disabled = true; }
      } else if (run.ans[i] === c.id) { cls += ' is-selected'; pressed = true; }
      var b = el('button', { class: cls, type: 'button', dataset: { opt: c.id }, 'aria-pressed': pressed ? 'true' : 'false', disabled: disabled ? true : null }, [
        el('span', { class: 'oc-letter', text: c.id, 'aria-hidden': 'true' }),
        el('span', { class: 'oc-opt-text', text: c.text }),
        tag ? el('span', { class: 'oc-opt-tag', text: tag }) : null
      ]);
      if (practice && run.done[i] && c.id === it.correct) b.appendChild(el('span', { class: 'oc-tick', text: '✓', 'aria-hidden': 'true' }));
      b.setAttribute('aria-label', c.id + ': ' + c.text + (pressed && !review ? ', selected' : '') + (cls.indexOf('is-wrong') >= 0 ? ', not this one' : '') + (tag ? ', ' + tag.toLowerCase() : '') + (cls.indexOf('is-right') >= 0 ? ', right answer' : ''));
      b.addEventListener('click', function () { choose(i, c.id, b); });
      return b;
    }

    function choose(i, id) {
      if (review || !alive) return;
      var it = items[i];
      if (practice) {
        if (run.done[i] || run.tried[i][id]) return;
        if (run.ans[i] == null) run.ans[i] = id;
        if (id === it.correct) { run.done[i] = true; run.cur[i] = id; run.nudge[i] = false; SQ.audio.play('right'); }
        else { run.tried[i][id] = true; run.nudge[i] = true; SQ.audio.play('wrong'); }
      } else {
        run.ans[i] = id; tap();
      }
      paint();
      if (practice && !run.done[i]) wobble(qpane.querySelector('[data-opt="' + id + '"]'));
    }

    function gapsPane(i, it, part, fb) {
      var armedItem = run.armedGap != null ? items[run.armedGap] : null;
      var chips = el('div', { class: 'oc-gapchips', role: 'group', 'aria-label': 'Gaps' }, [], null);
      for (var k = part.first; k < part.first + part.count; k++) (function (k) {
        var g = items[k], id = run.cur[k];
        var cls = 'oc-gapchip' + (id ? ' is-filled' : '') + (run.armedGap === k ? ' is-selected' : '') + (k === run.cursor ? ' is-current' : '') + (practice && run.done[k] ? ' is-right' : '');
        var b = el('button', { class: cls, type: 'button', dataset: { gapchip: g.gap }, 'aria-pressed': run.armedGap === k ? 'true' : 'false',
          'aria-label': 'Gap ' + g.gap + (id ? ', ' + id : ', empty') }, [el('span', { text: g.gap }), id ? el('span', { class: 'oc-chipletter', text: id }) : null]);
        b.addEventListener('click', function () { tapGap(k); });
        chips.appendChild(b);
      })(k);

      var instr;
      if (review) instr = el('p', { class: 'oc-instr', text: 'Gap ' + it.gap + ' · what fits best?' });
      else if (run.armedSent) instr = el('p', { class: 'oc-instr', text: 'Now tap the gap where sentence ' + run.armedSent + ' goes.' });
      else if (armedItem) instr = el('p', { class: 'oc-instr', text: 'Gap ' + armedItem.gap + ' is picked. Tap the sentence that fits.' });
      else instr = el('p', { class: 'oc-instr', text: 'Tap a gap, then tap the sentence that fits it.' });
      var row = el('div', 'oc-instrrow', [instr]);
      if (!review && !practice && run.cur[i]) row.appendChild(el('button', { class: 'btn btn-ghost oc-clear', type: 'button', dataset: { act: 'oc-clear' }, text: 'Clear gap ' + it.gap, onClick: function () { tap(); clearGap(i); } }));

      var list = SQ.ui.scroller(el('div', { class: 'oc-sents', role: 'group', 'aria-label': 'Sentences' }, it.choices.map(function (c) {
        var usedAt = usedBy(run, c.id, part), used = usedAt != null;
        var cls = 'oc-sent' + (used ? ' is-used' : '') + (run.armedSent === c.id ? ' is-selected' : '');
        var tag = null, disabled = false;
        if (review) {
          disabled = true;
          if (c.id === it.correct) cls += ' is-right';
          else if (run.ans[i] === c.id) { cls += ' is-theirs'; }
          tag = c.id === it.correct && run.ans[i] === c.id ? 'Your answer' : (c.id === it.correct ? 'Right answer' : (run.ans[i] === c.id ? 'Your answer' : null));
          cls = cls.replace(' is-used', '');
        } else if (used) tag = 'used';
        if (!review && practice && used) { cls += ' is-right'; }
        var b = el('button', { class: cls, type: 'button', dataset: { sent: c.id }, 'aria-pressed': run.armedSent === c.id ? 'true' : 'false', disabled: disabled ? true : null }, [
          el('span', { class: 'oc-letter', text: c.id, 'aria-hidden': 'true' }),
          el('span', { class: 'oc-sent-text', text: c.text }),
          tag ? el('span', { class: 'oc-opt-tag', text: tag }) : null
        ]);
        b.setAttribute('aria-label', c.id + ': ' + c.text + (used && !review ? ', used in gap ' + items[usedAt].gap : '') + (tag && review ? ', ' + tag.toLowerCase() : ''));
        b.addEventListener('click', function () { tapSent(c.id, b); });
        return b;
      })));
      var kids = [];
      if (!review) kids.push(chips);
      kids.push(row, list);
      if (fb) kids.push(fb);
      return el('div', 'oc-gapspane', kids);
    }

    /* ----- gap moves ----- */
    function tapGap(i) {
      if (!alive) return;
      var part = model.parts[items[i].part];
      if (review) { run.cursor = i; paint(); return; }
      run.cursor = i;
      if (run.armedSent) { var s = run.armedSent; run.armedSent = null; placeSent(i, s); return; }
      tap();
      if (practice && run.done[i]) { run.armedGap = null; paint(); return; }
      run.armedGap = run.armedGap === i ? null : i;
      paint();
    }
    function tapSent(id) {
      if (!alive || review) return;
      var part = curPart();
      if (practice && usedBy(run, id, part) != null) { wobble(qpane.querySelector('[data-sent="' + id + '"]')); return; }
      if (run.armedGap != null) { var g = run.armedGap; run.armedGap = null; placeSent(g, id); return; }
      tap();
      run.armedSent = run.armedSent === id ? null : id;
      paint();
    }
    function placeSent(i, id) {
      var it = items[i], part = model.parts[it.part];
      run.cursor = i;
      if (practice) {
        if (run.done[i]) { paint(); return; }
        if (run.ans[i] == null) run.ans[i] = id;
        if (id === it.correct) { run.done[i] = true; run.cur[i] = id; run.nudge[i] = false; SQ.audio.play('right'); paint(); }
        else {
          run.nudge[i] = true; SQ.audio.play('wrong');
          run.armedGap = i; // the gap stays picked so the child can try another sentence
          paint();
          wobble(qpane.querySelector('[data-sent="' + id + '"]'));
          wobble(ui.gapNodes[it.gap]);
        }
        return;
      }
      var other = usedBy(run, id, part), prev = run.cur[i];
      if (other != null && other !== i) { // the sentence was in another gap: the two swap (or the other gap empties)
        run.cur[other] = prev != null ? prev : undefined; run.ans[other] = run.cur[other];
      }
      run.cur[i] = id; run.ans[i] = id;
      run.armedGap = null; run.armedSent = null;
      tap(); paint();
    }
    function clearGap(i) { run.cur[i] = undefined; run.ans[i] = undefined; run.armedGap = null; run.armedSent = null; paint(); }

    /* ----- navigation row ----- */
    function renderNav() {
      var focusSel = null, f = document.activeElement;
      if (f && nav.contains(f)) FOCUS_ATTRS.some(function (a) { var v = f.getAttribute(a); if (v !== null) { focusSel = '[' + a + '="' + v + '"]'; return true; } return false; });
      nav.innerHTML = '';
      if (review) {
        nav.appendChild(el('button', { class: 'btn btn-primary oc-backres', type: 'button', dataset: { act: 'oc-back-results' }, text: '‹ Back to results', onClick: onClose }));
        return;
      }
      var part = curPart(), last = run.cursor === run.total - 1;
      var back = el('button', { class: 'btn oc-navbtn', type: 'button', dataset: { act: 'oc-back' }, text: '‹ Back', disabled: run.cursor === 0 ? true : null, onClick: function () { go(run.cursor - 1); } });
      var nextLabel = last ? 'Finish' : (items[run.cursor + 1].part !== part.index ? 'Next part ›' : 'Next ›');
      var next = el('button', { class: 'btn btn-primary oc-navbtn', type: 'button', dataset: { act: last ? 'oc-finish' : 'oc-next' }, text: nextLabel, onClick: function () { if (last) finishPressed(); else go(run.cursor + 1); } });
      var dots = el('div', { class: 'oc-dots', role: 'group', 'aria-label': 'Jump to a question in this part' });
      for (var k = part.first; k < part.first + part.count; k++) (function (k) {
        var cur = k === run.cursor, ansd = isAnswered(run, k);
        var d = el('button', { class: 'oc-dot' + (ansd ? ' is-answered' : '') + (cur ? ' is-current' : ''), type: 'button', dataset: { dot: k },
          'aria-label': itemLabel(items[k]) + (ansd ? ', answered' : ', not answered yet'), 'aria-current': cur ? 'step' : null, text: String(items[k].n) });
        d.addEventListener('click', function () { go(k); });
        dots.appendChild(d);
      })(k);
      nav.appendChild(back); nav.appendChild(dots); nav.appendChild(next);
      if (focusSel) { var n = screen.querySelector(focusSel); if (n && !n.disabled) n.focus({ preventScroll: true }); }
    }

    function go(i) {
      if (!alive || i < 0 || i >= run.total) return;
      tap();
      run.cursor = i; run.armedGap = null; run.armedSent = null;
      paint();
    }

    function unanswered() { var u = []; for (var i = 0; i < run.total; i++) if (!isAnswered(run, i)) u.push(i); return u; }
    function finishPressed() {
      var u = unanswered();
      if (!u.length) { finish(); return; }
      var ov = dialog(screen, 'Finish now?', u.length === 1 ? '1 question has no answer yet.' : u.length + ' questions have no answer yet.', [
        el('button', { class: 'btn btn-primary', type: 'button', dataset: { act: 'oc-goback' }, text: 'Go back', onClick: function () { ov.remove(); go(u[0]); } }),
        el('button', { class: 'btn btn-ghost', type: 'button', dataset: { act: 'oc-finish-anyway' }, text: 'Finish anyway', onClick: function () { tap(); finish(); } })
      ]);
    }
    function finish() {
      if (!alive) return;
      stopTimer();
      showResults(run);
    }

    /* ----- paint ----- */
    function paint() {
      var part = curPart();
      if (ui.partIndex !== part.index) {
        SQ.speech.stop();
        var pane = buildText(part);
        if (textPane) split.replaceChild(pane, textPane); else split.insertBefore(pane, split.firstChild);
        textPane = pane; ui.partIndex = part.index;
        screen.dataset.part = part.kind;
      }
      paintTop(); paintGaps(); renderQuestion(); renderNav();
      if (ui.lastCursor !== run.cursor || ui.lastPartScrolled !== part.index) { ui.lastCursor = run.cursor; ui.lastPartScrolled = part.index; showCurrent(); }
    }
    // scrolls the text pane (not the page) so the current gap, or in review the right-answer text, is in view
    function showCurrent() {
      var sc = ui.textScroll, part = curPart(), it = curItem();
      if (!sc || !sc.isConnected) return;
      if (part.kind === 'gaps') {
        var g = ui.gapNodes[it.gap];
        if (!g) return;
        var gr = g.getBoundingClientRect(), sr = sc.getBoundingClientRect();
        sc.scrollTop = Math.max(0, sc.scrollTop + (gr.top - sr.top) - (sc.clientHeight - gr.height) / 2);
      } else if (part.kind === 'match' && review) {
        var card = sc.querySelector('[data-text="' + it.correct + '"]');
        if (card) sc.scrollTop = card.offsetTop - 2;
      }
    }

    /* ----- timer ----- */
    function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
    function tick() {
      var now = Date.now();
      run.remaining -= (now - lastTick) / 1000; lastTick = now;
      checkTime();
    }
    function checkTime() {
      paintClock();
      if (alive && run.remaining <= 0) { run.timedOut = true; finish(); }
    }
    split.appendChild(qpane);
    paint();
    SQ.shell.go(screen, function () { alive = false; stopTimer(); SQ.speech.stop(); });
    showCurrent();
    if (!review && run.timerOn) { paintClock(); lastTick = Date.now(); timer = setInterval(tick, 1000); }

    var ctl = {
      run: run, screen: screen,
      go: function (i) { go(i); },
      goPart: function (p) { go(model.parts[p].first); },
      choose: function (i, id) { run.cursor = i; if (items[i].type === 'gaps') { placeSent(i, id); } else choose(i, id); },
      tapGap: tapGap, tapSent: tapSent,
      finishPressed: finishPressed, finish: finish,
      advance: function (sec) { run.remaining -= sec; checkTime(); }
    };
    if (!review) oc.current = ctl;
    return ctl;
  }

  /* ---------- results ---------- */
  var WARM = [
    [20, 'A perfect score! Every answer, found right there in the words.'],
    [18, 'Brilliant reading. You found almost every answer.'],
    [15, 'Great work. Your careful reading really shows.'],
    [11, 'Good effort. You are building strong reading habits.'],
    [6, 'Nice try! Every text you read makes you stronger.'],
    [0, 'You had a go, and that is how reading grows. Practice mode gives hints along the way.']
  ];
  function warmLine(score, total) {
    var s = Math.round(score / total * 20);
    for (var i = 0; i < WARM.length; i++) if (s >= WARM[i][0]) return WARM[i][1];
    return WARM[WARM.length - 1][1];
  }

  function showResults(run) {
    SQ.speech.stop();
    var model = run.model, items = model.items;
    var res = tally(run);
    run.result = res;
    if (!run.saved) { run.saved = true; store.ocSave(run.set.id, run.mode, res.score, res.total, res.skills); }
    var best = bestOf(run.set.id, run.mode);

    /* skill report: lowest ratio first */
    var rows = SKILLS.filter(function (s) { return res.skills[s[0]] && res.skills[s[0]][1] > 0; }).map(function (s, idx) {
      var v = res.skills[s[0]];
      return { key: s[0], name: s[1], right: v[0], total: v[1], ratio: v[0] / v[1], idx: idx };
    });
    rows.sort(function (a, b) { return a.ratio - b.ratio || a.idx - b.idx; });
    var low = rows.length ? rows[0].ratio : 1;
    var focus = low < 1 ? rows.filter(function (r) { return r.ratio === low; }).slice(0, 2) : [];
    var sentence;
    if (!focus.length) sentence = 'Every skill was strong this time. Try the other set to keep them sharp.';
    else sentence = 'Practise next: ' + focus.map(function (r) { return r.name; }).join(', plus ') + '.';

    var skillRows = rows.map(function (r) {
      var isFocus = focus.indexOf(r) >= 0;
      return el('li', { class: 'oc-skill' + (isFocus ? ' is-focus' : ''), dataset: { skill: r.key, right: r.right, total: r.total } }, [
        el('span', { class: 'oc-skill-name', text: r.name }),
        el('span', { class: 'oc-skill-count', text: r.right + ' of ' + r.total }),
        el('span', { class: 'oc-skill-bar', role: 'img', 'aria-label': r.right + ' of ' + r.total }, [el('i', { style: { width: Math.round(r.ratio * 100) + '%' } })])
      ]);
    });

    /* review list, grouped by part */
    var list = el('div', 'oc-review-list');
    model.parts.forEach(function (part) {
      list.appendChild(el('h3', { class: 'oc-rgroup', text: 'Part ' + (part.index + 1) + ' · ' + KIND_NAME[part.kind] + ': ' + part.def.title }));
      for (var i = part.first; i < part.first + part.count; i++) (function (i) {
        var it = items[i], right = isRight(run, i), mine = run.ans[i];
        var head = it.type === 'gaps' ? 'Gap ' + it.gap : 'Q' + it.n + '. ' + it.q;
        var mineText = mine == null ? 'Not answered' : mine + '. ' + choiceText(it, mine);
        var kids = [
          el('span', { class: 'oc-rq', text: head }),
          el('span', { class: 'oc-rline oc-mine', text: 'Your answer: ' + mineText }),
          right ? null : el('span', { class: 'oc-rline oc-right', text: 'Right answer: ' + it.correct + '. ' + choiceText(it, it.correct) }),
          el('span', { class: 'oc-rex', text: it.explain })
        ];
        var btn = el('button', { class: 'oc-ritem' + (right ? ' is-right' : ' is-open'), type: 'button', dataset: { item: i, result: right ? 'right' : (mine == null ? 'blank' : 'open') } }, [
          el('span', { class: 'oc-mark', 'aria-hidden': 'true', text: right ? '✓' : '•' }),
          el('span', { class: 'oc-rbody' }, [el('span', { class: 'oc-sr', text: right ? 'Correct. ' : 'To look at again. ' })].concat(kids)),
          el('span', { class: 'oc-rgo', 'aria-hidden': 'true', text: '›' })
        ]);
        btn.addEventListener('click', function () { tap(); var c = mountReview(run, i); });
        list.appendChild(btn);
      })(i);
    });
    var reviewScroll = SQ.ui.scroller(el('div', { class: 'oc-review', tabindex: '-1' }, [list]));

    var screen = el('div', { class: 'screen oc-results', dataset: { mode: run.mode } }, [
      el('header', 'oc-res-head', [
        el('div', 'oc-res-scorebox', [
          el('p', { class: 'oc-res-label', text: run.set.title + ' · ' + MODE_NAME[run.mode] }),
          el('h1', { class: 'oc-res-score', dataset: { score: res.score } }, [String(res.score), el('span', { class: 'oc-res-of', text: ' out of ' + res.total })])
        ]),
        el('div', 'oc-res-say', [
          el('p', { class: 'oc-res-warm', text: warmLine(res.score, res.total) }),
          el('p', { class: 'oc-res-best', text: best !== null ? 'Best so far: ' + best + ' / ' + res.total : '' }),
          run.timedOut ? el('p', { class: 'oc-res-time', text: 'The time was up, so some answers are blank. That is okay.' }) : null
        ])
      ]),
      el('div', 'oc-res-body', [
        el('section', { class: 'oc-skills panel', 'aria-label': 'Skill report' }, [
          el('h2', { class: 'oc-skills-h', text: 'Your reading skills' }),
          el('ul', 'oc-skill-list', skillRows),
          el('p', { class: 'oc-practise', text: sentence })
        ]),
        el('section', { class: 'oc-reviewbox panel', 'aria-label': 'Review your answers' }, [
          el('h2', { class: 'oc-skills-h', text: 'Look back at each answer' }),
          reviewScroll
        ])
      ]),
      el('div', 'oc-res-btns', [
        el('button', { class: 'btn btn-primary', type: 'button', dataset: { act: 'oc-again' }, text: '↺ Try again', onClick: function () { tap(); startRun(run.setIndex, run.mode); } }),
        el('button', { class: 'btn', type: 'button', dataset: { act: 'oc-hub' }, text: 'Back to OC Trainer', onClick: function () { tap(); showHub(); } })
      ])
    ]);
    SQ.shell.go(screen, function () { SQ.speech.stop(); });
    return screen;
  }

  function mountReview(run, i) {
    run.cursor = i; run.armedGap = null; run.armedSent = null;
    return mount(run, true);
  }

  /* ---------- debug flags and test helpers ---------- */
  oc.items = function (setIndex) { return build(sets()[setIndex]); };
  oc.showHub = showHub;
  oc.start = startRun;
  SQ.debug.oc = {
    hub: showHub,
    start: function (setIndex, mode) { return startRun(parseInt(setIndex, 10) || 0, mode === 'test' ? 'test' : 'practice'); },
    run: function () { return oc.current; },
    items: function (setIndex) { return build(sets()[setIndex]).items.map(function (it) { return { part: it.part, n: it.n, type: it.type, skill: it.skill, correct: it.correct, gap: it.gap }; }); },
    // Plays a whole round through the same handlers the taps use: 'perfect' answers everything right; 'mixed' misses every 4th item.
    results: function (setIndex, mode, pattern) {
      var run = SQ.debug.oc.start(setIndex, mode), its = run.run.model.items;
      its.forEach(function (it, i) {
        var wrong = pattern === 'mixed' && i % 4 === 3;
        var pick = it.correct;
        if (wrong) pick = it.choices.filter(function (c) { return c.id !== it.correct; })[0].id;
        run.choose(i, pick);
        if (wrong && mode === 'practice') run.choose(i, it.correct);
      });
      run.finish();
      return run.run.result;
    },
    advance: function (sec) { if (oc.current) oc.current.advance(sec); },
    boot: function (flag) {
      var bits = String(flag).split(':');
      if (bits[0] === 'hub' || bits.length < 2) { showHub(); return; }
      SQ.debug.oc.start(bits[0], bits[1]);
    }
  };
})();
