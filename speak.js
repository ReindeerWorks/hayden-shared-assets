/* speak.js — HaydenSpeak: one shared text-to-speech helper for Hayden's games.
 *
 * Why this exists: the games speak via the Web Speech API. On Android Chrome two
 * things break naive speech: (1) getVoices() is empty for a moment after load, and
 * (2) speechSynthesis.speak() is dropped unless it follows a real user gesture.
 * Games that auto-speak on a load timer therefore go silent on a tablet.
 *
 * HaydenSpeak fixes both: it waits for voices, unlocks the engine on the first
 * tap, and — crucially — if say() is called before the engine is ready, it holds
 * the most recent request and speaks it the instant the first tap arrives.
 *
 * Public API (global window.HaydenSpeak):
 *   HaydenSpeak.say(text, opts)  - speak text. opts: { rate, pitch, onEnd }.
 *                                  Returns immediately. onEnd() fires when this
 *                                  utterance finishes (used for letter chaining).
 *   HaydenSpeak.cancel()         - stop any current/queued/pending speech.
 *
 * Deliberately NOT handled here: word/boundary highlighting. Speak whole strings.
 */
(function () {
  "use strict";

  var HAS_TTS = (typeof window !== "undefined") && ("speechSynthesis" in window);

  // ── Voice preference list (same order Hayden's Space Adventure already used) ──
  var VOICE_PREFS = [
    /Google US English/i,
    /Samantha/i,
    /Karen/i,
    /Moira/i,
    /Tessa/i,
    /Microsoft Zira/i,
    /Microsoft Aria/i,
    /female/i
  ];

  // ── State ────────────────────────────────────────────────────────────────
  var _voice          = null;   // cached chosen voice (or null = engine default)
  var _primed         = false;  // a real user gesture has unlocked the engine
  var _voicesAttempted = false; // getVoices() has populated OR we've tried hard enough
  var _pending        = null;   // most recent say() that arrived before ready
  var _current        = null;   // current utterance (kept off GC; for debugging)
  var _keepAlive      = null;   // Chrome-Android cutoff watchdog interval

  function isReady() { return _primed && _voicesAttempted; }

  // ── Voice selection ────────────────────────────────────────────────────────
  function pickVoice() {
    var voices = [];
    try { voices = window.speechSynthesis.getVoices() || []; } catch (e) { voices = []; }
    if (!voices.length) return null;            // empty-array safe
    for (var i = 0; i < VOICE_PREFS.length; i++) {
      var pat = VOICE_PREFS[i];
      for (var j = 0; j < voices.length; j++) {
        if (pat.test(voices[j].name) && /en/i.test(voices[j].lang)) return voices[j];
      }
    }
    for (var k = 0; k < voices.length; k++) {
      if (/en/i.test(voices[k].lang)) return voices[k];
    }
    return voices[0] || null;
  }

  function refreshVoice() {
    var v = pickVoice();
    if (v) { _voice = v; _voicesAttempted = true; }
    return v;
  }

  // ── Chrome-Android keep-alive: utterances >~15s get cut off. A periodic
  //    pause()+resume() resets the engine's watchdog without an audible gap. ──
  function startKeepAlive() {
    stopKeepAlive();
    _keepAlive = setInterval(function () {
      try {
        if (!window.speechSynthesis.speaking) { stopKeepAlive(); return; }
        window.speechSynthesis.pause();
        window.speechSynthesis.resume();
      } catch (e) { stopKeepAlive(); }
    }, 10000);
  }
  function stopKeepAlive() {
    if (_keepAlive) { clearInterval(_keepAlive); _keepAlive = null; }
  }

  // ── Actually speak one request now (engine assumed unlocked) ────────────────
  function speakNow(req) {
    if (!HAS_TTS) { if (req && typeof req.onEnd === "function") req.onEnd(); return; }
    try {
      window.speechSynthesis.cancel();           // interrupt whatever was playing
      var utt = new SpeechSynthesisUtterance(req.text);
      utt.rate  = (typeof req.rate  === "number") ? req.rate  : 0.9;
      utt.pitch = (typeof req.pitch === "number") ? req.pitch : 1.1;
      if (!_voice) refreshVoice();
      if (_voice) utt.voice = _voice;

      var done = false;
      function finish() {
        if (done) return;
        done = true;
        stopKeepAlive();
        if (typeof req.onEnd === "function") {
          try { req.onEnd(); } catch (e) { /* a game's onEnd must never break us */ }
        }
      }
      utt.onend   = finish;
      utt.onerror = finish;                       // fail quietly, still chain onEnd

      _current = utt;
      window.speechSynthesis.speak(utt);
      startKeepAlive();
    } catch (e) {
      // Never throw at a child mid-game; still honor the chain.
      stopKeepAlive();
      if (req && typeof req.onEnd === "function") {
        try { req.onEnd(); } catch (e2) {}
      }
    }
  }

  // If both gesture + voices are ready and something is waiting, speak it now.
  function maybeFlush() {
    if (isReady() && _pending) {
      var req = _pending;
      _pending = null;
      speakNow(req);
    }
  }

  // ── First-gesture unlock: prime the engine with a near-silent utterance so
  //    later programmatic speech (including auto-speak timers) is allowed. ──
  function onFirstGesture() {
    window.removeEventListener("pointerdown", onFirstGesture, true);
    window.removeEventListener("touchend",    onFirstGesture, true);
    window.removeEventListener("click",       onFirstGesture, true);
    if (!HAS_TTS) return;
    try {
      var warm = new SpeechSynthesisUtterance(" ");
      warm.volume = 0;                            // inaudible primer
      window.speechSynthesis.speak(warm);
    } catch (e) { /* ignore */ }
    refreshVoice();                               // warm getVoices()
    _primed = true;
    // Even if voiceschanged never fires on this device, count voices as
    // "attempted" shortly after the gesture so pending speech is not stranded.
    setTimeout(function () { _voicesAttempted = true; maybeFlush(); }, 300);
    maybeFlush();
  }

  // ── Public API ──────────────────────────────────────────────────────────────
  var HaydenSpeak = {
    say: function (text, opts) {
      if (!HAS_TTS) return;                       // no-op, never throws
      if (text == null || text === "") return;
      opts = opts || {};
      var req = {
        text:  String(text),
        rate:  opts.rate,
        pitch: opts.pitch,
        onEnd: opts.onEnd
      };
      if (isReady()) {
        speakNow(req);
      } else {
        // Hold only the most recent request; flush on first tap / voices ready.
        _pending = req;
      }
    },

    cancel: function () {
      _pending = null;
      stopKeepAlive();
      if (!HAS_TTS) return;
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  };

  if (HAS_TTS) {
    // Voices often load asynchronously; cache them when they arrive.
    try {
      window.speechSynthesis.onvoiceschanged = function () {
        _voicesAttempted = true;
        refreshVoice();
        maybeFlush();
      };
    } catch (e) {}
    refreshVoice();                               // try immediately (may be empty)

    // Capture the very first interaction anywhere on the page.
    window.addEventListener("pointerdown", onFirstGesture, true);
    window.addEventListener("touchend",    onFirstGesture, true);
    window.addEventListener("click",       onFirstGesture, true);

    // Stop talking when the page is hidden (tab switch / screen off).
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) HaydenSpeak.cancel();
    });
  }

  window.HaydenSpeak = HaydenSpeak;
}());
