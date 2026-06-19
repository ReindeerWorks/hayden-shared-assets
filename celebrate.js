/* ============================================================================
 * HaydenCelebrate — shared GIF celebration overlay for Hayden's kid web games.
 *
 * Usage (load this script, then call):
 *   <script src="https://reindeerworks.github.io/hayden-shared-assets/celebrate.js"></script>
 *   HaydenCelebrate.show({ categories: ["frozen", "other-disney"], message: "Great job!" });
 *
 * - Self-contained: injects its OWN scoped CSS (hc-* classes), so it looks right
 *   in any game regardless of that game's stylesheet.
 * - Fetches gifs/manifest.json resolved RELATIVE to wherever celebrate.js is served,
 *   so it works cross-origin (games on reindeerworks.github.io, hub on a custom domain).
 * - Picks one GIF at random from the pooled requested categories.
 * - Never shows the same GIF twice in a row (re-roll; handles a pool of size 1).
 * - If a GIF fails to load, it is dropped from the pool and another is chosen.
 *
 * Modeled on hayden-math-quest's #prize-popup overlay.
 * ==========================================================================*/
(function () {
  "use strict";

  // Resolve the base URL from THIS script's own <src> while it is executing.
  // (document.currentScript is only valid during initial synchronous execution.)
  var SELF = document.currentScript && document.currentScript.src
    ? document.currentScript.src
    : null;
  // Directory that celebrate.js lives in (repo root), with a trailing slash.
  var BASE = SELF ? new URL(".", SELF) : new URL(".", window.location.href);
  var MANIFEST_URL = new URL("gifs/manifest.json", BASE).href;

  var STYLE_ID = "hayden-celebrate-styles";
  var DEFAULT_DURATION = 2500; // ms, matches Math Quest's auto-dismiss

  var _manifestPromise = null;     // cached fetch
  var _lastShownUrl = null;        // no-repeat memory (absolute URL)
  var _broken = Object.create(null); // urls that failed to load, skip forever this session

  // ---- 1. Inject scoped CSS once -------------------------------------------
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var css =
      '#hc-overlay{' +
        'position:fixed;inset:0;' +
        'background:rgba(0,0,0,.75);' +
        'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
        'gap:20px;padding:16px;box-sizing:border-box;' +
        'z-index:2147483600;' +                       /* above virtually any game UI */
        'animation:hc-popup-in .2s ease;' +
        'overflow:hidden;-webkit-tap-highlight-color:transparent;' +
      '}' +
      '#hc-overlay.hc-hide{opacity:0;transition:opacity .3s ease;}' +
      '.hc-img{' +
        'max-width:80vw;max-height:50vh;object-fit:contain;' +
        'border-radius:18px;box-shadow:0 12px 36px rgba(0,0,0,.45);' +
        'background:transparent;' +
      '}' +
      '.hc-msg{' +
        'font-family:"Comic Sans MS","Trebuchet MS",system-ui,-apple-system,sans-serif;' +
        'font-size:1.8rem;font-weight:900;color:#fff;text-align:center;' +
        'padding:0 24px;max-width:90vw;' +
        'text-shadow:0 2px 8px rgba(0,0,0,.4);' +
        'animation:hc-bounce .5s ease infinite alternate;' +
      '}' +
      '@keyframes hc-popup-in{from{opacity:0;transform:scale(.92);}to{opacity:1;transform:scale(1);}}' +
      '@keyframes hc-bounce{from{transform:translateY(0);}to{transform:translateY(-12px);}}' +
      '@media (prefers-reduced-motion: reduce){' +
        '#hc-overlay{animation:none;}.hc-msg{animation:none;}' +
      '}';
    var el = document.createElement("style");
    el.id = STYLE_ID;
    el.textContent = css;
    (document.head || document.documentElement).appendChild(el);
  }

  // ---- 2. Load + cache the manifest ----------------------------------------
  function loadManifest() {
    if (_manifestPromise) return _manifestPromise;
    _manifestPromise = fetch(MANIFEST_URL, { mode: "cors", cache: "no-cache" })
      .then(function (r) {
        if (!r.ok) throw new Error("manifest HTTP " + r.status);
        return r.json();
      })
      .catch(function (err) {
        _manifestPromise = null; // allow a later retry
        throw err;
      });
    return _manifestPromise;
  }

  // ---- 3. Build the pool of absolute GIF URLs for the requested categories --
  function buildPool(manifest, categories) {
    var cats = (categories && categories.length)
      ? categories
      : Object.keys(manifest);            // no categories => everything
    var urls = [];
    var seen = Object.create(null);
    cats.forEach(function (c) {
      var list = manifest[c];
      if (!Array.isArray(list)) return;   // unknown category => skip quietly
      list.forEach(function (rel) {
        var abs = new URL(rel, BASE).href; // rel is "gifs/<cat>/<file>"
        if (seen[abs] || _broken[abs]) return;
        seen[abs] = true;
        urls.push(abs);
      });
    });
    return urls;
  }

  // ---- 4. Pick one at random, never the same twice in a row ----------------
  function pickFrom(pool) {
    if (!pool.length) return null;
    if (pool.length === 1) { _lastShownUrl = pool[0]; return pool[0]; }
    var url, tries = 0;
    do {
      url = pool[Math.floor(Math.random() * pool.length)];
      tries++;
    } while (url === _lastShownUrl && tries < 10);
    _lastShownUrl = url;
    return url;
  }

  // ---- 5. The overlay ------------------------------------------------------
  function present(pool, message, duration) {
    ensureStyles();

    // Remove any existing overlay so celebrations never stack.
    var prior = document.getElementById("hc-overlay");
    if (prior) prior.remove();

    var overlay = document.createElement("div");
    overlay.id = "hc-overlay";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", message || "Great job!");

    var img = document.createElement("img");
    img.className = "hc-img";
    img.alt = "Prize!";

    // If the chosen GIF 404s/decodes-badly, drop it and try another.
    img.addEventListener("error", function onErr() {
      var bad = img.getAttribute("src");
      if (bad) { _broken[bad] = true; }
      var remaining = pool.filter(function (u) { return u !== bad && !_broken[u]; });
      var next = pickFrom(remaining);
      if (next) {
        img.src = next; // try the next candidate
      } else {
        img.remove();   // nothing loads — keep the message-only celebration
      }
    });

    var first = pickFrom(pool);
    if (first) {
      img.src = first;
      overlay.appendChild(img);
    }

    if (message) {
      var msg = document.createElement("div");
      msg.className = "hc-msg";
      msg.textContent = message;
      overlay.appendChild(msg);
    }

    // Tapping the overlay dismisses it early (kid-friendly).
    overlay.addEventListener("click", function () { dismiss(overlay); });

    document.body.appendChild(overlay);

    var ms = (typeof duration === "number" && duration >= 0) ? duration : DEFAULT_DURATION;
    var timer = setTimeout(function () { dismiss(overlay); }, ms);
    overlay.__hcTimer = timer;
    return overlay;
  }

  function dismiss(overlay) {
    if (!overlay || overlay.__hcDismissing) return;
    overlay.__hcDismissing = true;
    if (overlay.__hcTimer) clearTimeout(overlay.__hcTimer);
    overlay.classList.add("hc-hide");
    setTimeout(function () { if (overlay && overlay.parentNode) overlay.remove(); }, 320);
  }

  // ---- 6. Public API -------------------------------------------------------
  // HaydenCelebrate.show({ categories, message, duration }) -> Promise
  function show(opts) {
    opts = opts || {};
    return loadManifest().then(function (manifest) {
      var pool = buildPool(manifest, opts.categories);
      if (!pool.length && !opts.message) {
        return null; // nothing to show
      }
      return present(pool, opts.message, opts.duration);
    }).catch(function (err) {
      // Never let a celebration crash the host game.
      if (window.console && console.warn) {
        console.warn("[HaydenCelebrate] could not celebrate:", err);
      }
      return null;
    });
  }

  window.HaydenCelebrate = {
    show: show,
    // Exposed for games that want to prefetch on load (optional).
    preload: loadManifest,
    manifestUrl: MANIFEST_URL
  };
})();
