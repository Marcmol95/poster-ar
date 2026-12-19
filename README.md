# Poster AR

See Displate posters on your real walls at true size (32 × 45 cm) through the phone camera.

Open https://marcmol95.github.io/poster-ar/ in Chrome on Android, then ⋮ → Install app.

- On B's wall, point at the real B: with Chrome's `#webxr-incubations` flag on, the app recognises it (WebXR image tracking, 0.32 m wide) and uses it as the wall and the size reference.
- Any other wall: tap the floor where it meets the wall at two spots (plain walls are invisible to AR, the floor is not).
- Then pick a poster in the strip and double-tap the wall. Posters snap to B, to each other, and to the 150 cm eye line.
- Posters snap to their neighbour (centred, 8 cm gap). Drag to move; tap a poster, then tap it again for the align tools.
- B outline: put it over the real B. If it looks bigger than B, use "Bigger than B" until it matches.

`src/app.js` is the source; `app.js` is the bundle (three.js included), built with:

    npx esbuild src/app.js --bundle --minify --format=esm --target=es2020 --outfile=app.js

## iPhone

Safari has no WebXR AR, so on iPhone each poster gets an "On my wall" button. It builds a USDZ in the browser (three.js USDZExporter, vertical plane anchoring, 0.32 × 0.45 m) and opens it in AR Quick Look with `#allowsContentScaling=0`, so the size stays real. One poster at a time.
