/* Story Quest core: the shared API every game builds on. Everything hangs off window.SQ. */
(function () {
  'use strict';
  var SQ = window.SQ = window.SQ || {};

  /* ---------- rounds + game registry ---------- */
  SQ.rounds = { detective: [], pages: [], whoops: [], train: [], picture: [] };
  SQ.games = {};
  SQ.registerGame = function (type, def) { SQ.games[type] = def; };
  SQ.debug = SQ.debug || {};

  var params = new URLSearchParams(location.search);
  SQ.unlockAll = params.get('unlock') === '1';

  /* ---------- tiny DOM helper ---------- */
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (typeof attrs === 'string') {
      n.className = attrs;
    } else if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'html') n.innerHTML = v;
        else if (k === 'dataset') Object.keys(v).forEach(function (d) { n.dataset[d] = v[d]; });
        else if (k === 'style' && typeof v === 'object') Object.keys(v).forEach(function (s) {
          if (s.indexOf('--') === 0) n.style.setProperty(s, v[s]); else n.style[s] = v[s];
        });
        else if (k.length > 2 && k.indexOf('on') === 0 && typeof v === 'function') n.addEventListener(k.slice(2).toLowerCase(), v);
        else n.setAttribute(k, v === true ? '' : v);
      });
    }
    if (children !== undefined && children !== null) {
      (Array.isArray(children) ? children : [children]).forEach(function (c) {
        if (c === null || c === undefined || c === false) return;
        n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
      });
    }
    return n;
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------- progress store ---------- */
  var KEY = 'storyquest.v1';
  function fresh() { return { stars: {}, chests: {}, sound: true }; }
  var state = fresh();
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var parsed = JSON.parse(raw);
      state = {
        stars: (parsed && parsed.stars) || {},
        chests: (parsed && parsed.chests) || {},
        sound: !(parsed && parsed.sound === false)
      };
    }
  } catch (e) { state = fresh(); }

  SQ.store = {
    state: state,
    save: function () {
      if (SQ.unlockAll) return; // ?unlock=1 is never persisted
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode etc. */ }
    },
    stars: function (id) { return state.stars[id] || 0; },
    bestStars: function (id, n) {
      if (n > (state.stars[id] || 0)) state.stars[id] = n;
      this.save();
      return state.stars[id];
    },
    chestOpen: function (i) { return !!state.chests[i]; },
    openChest: function (i) { state.chests[i] = true; this.save(); },
    setSound: function (on) { state.sound = !!on; this.save(); },
    reset: function () {
      state.stars = {}; state.chests = {}; state.sound = true;
      try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    }
  };

  /* ---------- speech ---------- */
  var speech = SQ.speech = { speaking: false, owner: null, subs: [], cur: null };
  function notify() {
    speech.subs = speech.subs.filter(function (f) { return f.alive(); });
    speech.subs.forEach(function (f) { f.fn(); });
  }
  /* iOS Safari loads voices asynchronously (a 'voiceschanged' event), so cache them as they arrive. */
  var voiceCache = [];
  function loadVoices() {
    try { var vs = window.speechSynthesis.getVoices(); if (vs && vs.length) voiceCache = vs; } catch (e) { /* ignore */ }
  }
  function pickVoice() {
    loadVoices();
    var vs = voiceCache;
    var au = vs.filter(function (v) { return /^en[-_]AU/i.test(v.lang); })[0];
    return au || vs.filter(function (v) { return /^en/i.test(v.lang); })[0] || null;
  }
  // Must be called straight from a tap/click handler: iOS only lets speech start inside a user gesture.
  speech.speak = function (text, owner) {
    try {
      if (!('speechSynthesis' in window) || !text) return;
      var ss = window.speechSynthesis;
      // Only cancel when something is queued: cancel() straight before speak() can swallow the new utterance on iOS.
      if (ss.speaking || ss.pending) ss.cancel();
      var u = new SpeechSynthesisUtterance(String(text));
      var v = pickVoice();
      if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = 'en-AU'; }
      u.rate = 0.9;
      var done = function () { if (speech.cur === u) { speech.cur = null; speech.speaking = false; speech.owner = null; notify(); } };
      u.onend = done; u.onerror = done;
      speech.cur = u; speech.speaking = true; speech.owner = owner || null; // keep a reference so Safari does not collect it
      notify();
      ss.speak(u);
    } catch (e) { speech.cur = null; speech.speaking = false; }
  };
  speech.stop = function () {
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    var was = speech.speaking;
    speech.cur = null; speech.speaking = false; speech.owner = null;
    if (was) notify();
  };
  try {
    if ('speechSynthesis' in window) {
      loadVoices();
      if (window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
      else window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  } catch (e) { /* warm up */ }
  document.addEventListener('visibilitychange', function () { if (document.hidden) speech.stop(); });

  /* ---------- sound effects ---------- */
  var ctx = null;
  function getCtx() {
    if (ctx) return ctx;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) ctx = new AC();
    } catch (e) { ctx = null; }
    return ctx;
  }
  // iOS only lets an AudioContext start (or come back from 'suspended'/'interrupted') inside a user gesture, so create and
  // resume it on every kind of touch/click/key event, and play one silent sample the first time to unlock output.
  var unlocked = false;
  function wake() {
    var c = getCtx();
    if (!c) return;
    try {
      if (c.state !== 'running' && typeof c.resume === 'function') { var p = c.resume(); if (p && p.catch) p.catch(function () { /* still locked */ }); }
      if (!unlocked) {
        unlocked = true;
        var src = c.createBufferSource();
        src.buffer = c.createBuffer(1, 1, 22050);
        src.connect(c.destination);
        src.start(0);
      }
    } catch (e) { /* ignore */ }
  }
  ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'click', 'keydown'].forEach(function (ev) { document.addEventListener(ev, wake, { passive: true, capture: true }); });

  /* ---------- touch hygiene (iPad Safari) ---------- */
  // Nothing in Story Quest scrolls, so stop the page rubber-banding / panning and pinch-zooming under a finger.
  document.addEventListener('touchmove', function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (ev) { document.addEventListener(ev, function (e) { e.preventDefault(); }); });
  document.addEventListener('selectstart', function (e) { e.preventDefault(); });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('touchstart', function () { /* lets iOS apply :active styles */ }, { passive: true });

  // [startFreq, delay, duration, wave, gain, endFreq]
  var BLIPS = {
    tap: [[700, 0, 0.06, 'sine', 0.10]],
    right: [[523, 0, 0.10, 'triangle', 0.14], [659, 0.09, 0.10, 'triangle', 0.14], [784, 0.18, 0.20, 'triangle', 0.14]],
    wrong: [[230, 0, 0.26, 'sine', 0.13, 170]],
    drop: [[360, 0, 0.09, 'triangle', 0.14, 240]],
    win: [[523, 0, 0.12, 'triangle', 0.14], [659, 0.12, 0.12, 'triangle', 0.14], [784, 0.24, 0.12, 'triangle', 0.14], [1047, 0.36, 0.34, 'triangle', 0.15]]
  };
  SQ.audio = {
    play: function (name) {
      if (!state.sound) return;
      var seq = BLIPS[name];
      var c = getCtx();
      if (!seq || !c) return;
      try {
        if (c.state !== 'running') wake();
        var t0 = c.currentTime + 0.01;
        seq.forEach(function (n) {
          var o = c.createOscillator(), g = c.createGain();
          var s = t0 + n[1], e = s + n[2];
          o.type = n[3];
          o.frequency.setValueAtTime(n[0], s);
          if (n[5]) o.frequency.exponentialRampToValueAtTime(n[5], e);
          g.gain.setValueAtTime(0.0001, s);
          g.gain.linearRampToValueAtTime(n[4], s + 0.015);
          g.gain.exponentialRampToValueAtTime(0.0001, e);
          o.connect(g); g.connect(c.destination);
          o.start(s); o.stop(e + 0.02);
        });
      } catch (err) { /* fail silently */ }
    }
  };

  /* ---------- ui helpers ---------- */
  SQ.ui = {
    el: el,
    shuffle: shuffle,
    readButton: function (getText) {
      var label = el('span', { text: 'Read it to me' });
      var btn = el('button', { class: 'btn btn-ghost read-btn', type: 'button' }, [el('span', { text: '🔊' }), label]);
      function sync() {
        var on = speech.speaking && speech.owner === btn;
        label.textContent = on ? 'Stop reading' : 'Read it to me';
        btn.firstChild.textContent = on ? '⏹' : '🔊';
      }
      speech.subs.push({ fn: sync, alive: function () { if (btn.isConnected) btn._seen = true; return btn.isConnected || !btn._seen; } });
      btn.addEventListener('click', function () {
        if (speech.speaking && speech.owner === btn) { speech.stop(); return; }
        var t = typeof getText === 'function' ? getText() : getText;
        speech.speak(t, btn);
      });
      return btn;
    }
  };
})();
