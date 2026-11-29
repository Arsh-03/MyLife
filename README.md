# Still Beating

A life told as a book, one chapter per year: from a blank page in the clouds, through birth and every year since, to a heart that is still beating.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build in dist/
```

## Developer mode (editing)

Run the site on your computer (`npm run dev`, or `npm run build` then `npm run preview`), open it, and press **Ctrl + Shift + D** (or add `#dev` to the address). On first use you create your developer password.

From there you can edit every chapter (title, lines, photos), the ending words, and all letters: their text, photos, a song per letter, and an optional lock (a personal question; the letter is encrypted with the answer). Saving writes to `public/content/*.json` and uploads into `public/memories/` and `public/audio/letters/`.

Editing only works on your own machine. A hosted copy of the site has no save service, so visitors can't change anything. Don't share the `.admin/` folder (it holds your password hash).

## Where things live

| You want to change… | Edit |
|---|---|
| A year's title, lines, photos, or which world it happens in | `src/story.js` → `YEARS` |
| The letters | `src/letters.js` |
| Photos | put files in `public/memories/`, list them in that year's `photos` |
| The background song | put your own file at `public/audio/photograph.mp3` |
| What a world looks like (sky, ground, props, music chord) | `src/world/biomes.js` |
| Camera path, terrain, timeline | `src/world/layout.js` |
| Props (houses, trees, city, waterfall…) | `src/world/Journey.jsx`, `src/world/Falls.jsx` |
| The people in the story (family, friends, the climb, the gathering) | `src/world/People.jsx`, wired per year in `MOMENTS` in `Journey.jsx` |
| How realistic vs anime the world looks | `REAL_DEFAULT` in `src/world/layout.js`, or `real` per biome |
| How much the road winds | `pathX` in `src/world/layout.js` (also mirrored in its GLSL) |

Biomes available for a year: `home`, `toys`, `ocean`, `park`, `school`, `computer`, `cityDay`, `monsoon`, `mountain` (the road climbs), `waterfall` (the road descends beside falls), `dusk`, `room`, `lanterns`, `farewell`, `campus`, `tech`, `cityNight`.

Adding a year or changing biomes needs no other edits; the scroll length, camera, terrain, chapter rail and music all adapt.

The previous Gemini version is kept untouched in `_legacy-gemini/`.
