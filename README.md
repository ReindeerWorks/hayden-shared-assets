# hayden-shared-assets

Shared GIF celebration library for Hayden's kid web games. Host the GIFs and one
small helper once on GitHub Pages, then call it from any game.

## Use it

```html
<script src="https://reindeerworks.github.io/hayden-shared-assets/celebrate.js"></script>
<script>
  HaydenCelebrate.show({ categories: ["frozen", "other-disney"], message: "Great job!" });
</script>
```

`HaydenCelebrate.show({ categories, message, duration })`

- `categories` (array, optional): any of `demon-hunters`, `gabby`, `cute-animals`,
  `frozen`, `other-disney`. Omit to pool every category.
- `message` (string, optional): bouncing caption under the GIF.
- `duration` (number, optional): ms before auto-dismiss (default 2500).

It picks one GIF at random from the pooled categories, never repeats the same GIF
twice in a row, drops any GIF that fails to load, injects its own styling, and works
cross-origin. Tapping the overlay dismisses it early.

## Layout

- `celebrate.js` — the reusable helper (repo root).
- `gifs/manifest.json` — category → list of GIF paths.
- `gifs/<category>/*.gif` — the GIFs (URL-safe lowercase-with-hyphens names).
- `index.html` — docs + a live test harness.

## Adding GIFs

Drop a `.gif` into the right `gifs/<category>/` folder using a lowercase-hyphen name,
add its path to `gifs/manifest.json`, then commit and push.
