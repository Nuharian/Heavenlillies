<p align="center">
  <img src="assets/logo.svg" alt="Heavenlillies" width="520" />
</p>

# Heavenlillies

A quiet third-person game about growing flowers with your hands. A mage stands
in an open meadow under a clear sky; you make a shape with your hand in front
of the webcam and flowers grow where she points. There is no objective and
nothing to lose — the field is the point.

It is its own project, but it grew out of Gesture Reader: it uses the same
hand-tracking idea and the same pose classifier, ported to the browser so the
graphics can be real 3D. The two share nothing at runtime — if Gesture Reader
has already downloaded the hand model, setup reuses that copy, and otherwise it
fetches its own.

## Getting it

**On any machine — Mac, Windows, Linux — play it in the browser:**

### → [nuharian.github.io/Heavenlillies](https://nuharian.github.io/Heavenlillies/)

Nothing to download or install. It is the whole game: the same meadow, the same
spells, the same hand tracking, running on your own machine inside the tab. The
webcam never leaves the browser and nothing is uploaded. Chrome or Edge are the
safest bet; Safari 16.4 and later work too.

**On Windows, if you would rather have an app:** download the `.exe` from the
[latest release](https://github.com/Nuharian/Heavenlillies/releases/latest) and
double-click it. Nothing to install, no Python, and it needs no network — the
libraries and the hand model are packaged inside. Allow the camera when Windows
asks.

It is not code-signed, so Windows SmartScreen will warn the first time: *More
info* → *Run anyway*. Signing it would mean buying a certificate.

**On a Mac, if you would rather have an app:** macOS builds have to be made on
a Mac — Apple's packaging tools do not run anywhere else — so they are built by
a GitHub Actions macOS runner and attached to the release. If no `.dmg` is
listed on the [latest release](https://github.com/Nuharian/Heavenlillies/releases/latest)
yet, use the browser version above, which is the same game.

The Mac app is not signed either (that needs a paid Apple Developer account),
so the first launch needs **right-click → Open** rather than a double-click.

**To work on it:** double-click **`run.bat`**. The first run downloads three.js, MediaPipe and the
hand model (about 10 MB, or less — it reuses the model Gesture Reader already
downloaded); after that the game runs with the network unplugged. A browser
opens on `http://localhost:8765`, and the page asks for the camera when you
press **Begin**.

On anything but Windows: `python serve.py`.

Nothing is uploaded. The camera frames are read and discarded in the page; the
server only ever sends files.

## The gestures

| Hand | Spell | What grows |
| --- | --- | --- |
| ☝️ point | **Vergissmeinnicht** | forget-me-nots, a small cluster wherever you point, repeating while you hold |
| ✌️ V sign | **Lilienfeld** | a wide patch of lilies — the easiest pose, for the flower the game is named after |
| 🤘 index + little finger | **Rosengarten** | a ring of roses that opens around the mark like a wick catching |
| 3️⃣ three fingers | **Lavendelmeer** | a band of lavender sweeping away from her |
| 👍 thumbs up | **Sonnenblume** | tall sunflowers, one group after another while you hold |
| 🤙 little finger | **Sternenglocke** | starbells, which keep a little light of their own |
| ✋ open palm, then let go | **Himmelslilie** | hold to charge, release and the whole field blooms in rings. **Both palms open charges twice as fast** |
| 👎 thumbs down | **Verwelken** | lets a patch wither and scatter |
| ✊ fist, held a second | — | stops and starts the magic, so you can move without casting |

Every cast plants several flowers at once in several shades of that species, so
a patch of roses comes up crimson, blush, cream and yellow together.

## Controls

| | |
| --- | --- |
| **W A S D** / arrows | walk (relative to the camera) |
| **Shift** | jog |
| **drag the mouse** | swing the camera around her |
| **wheel** | pull the camera in or back |
| **1 – 8** | cast the spells in the order the book lists them |
| **T** | dawn → noon → dusk → moonlight |
| **Y** | spring → summer → autumn → winter |
| **Space** (hold) | charge Himmelslilie, as an open palm does |
| **H** | hide the interface for a clean view |
| **P** | pause hand control |
| **X** | clear the field |

The mouse aims when no hand is in view; when a hand is tracked, the hand aims.

## The hour of the day

**T** walks the clock round: **dawn**, **noon**, **dusk**, **moonlight**. Each
fades into the next over a couple of seconds.

This is not a filter over the picture — it moves the sun, both fill lights, the
fog, the sky shader and the bloom, and because every flower is lit by those same
lights, every flower changes with it. Lilies go peach at dawn, roses burn at
dusk, the whole field turns blue under the moon, and the starbells — which carry
their own emissive glow — are the only thing that really reads at night.

Start on a particular hour with `?hour=dusk` (`dawn`, `noon`, `dusk`,
`moonlight`).

## The season

**Y** walks the year round: **spring**, **summer**, **autumn**, **winter**.

The grass and soil take a tint, the tree canopies turn (each keeping its own
shade, so they don't all go the same orange), snow settles on whatever faces the
sky and leaves the steep ground bare, and what drifts through the air changes —
blossom, pollen, falling leaves, snow.

The flowers are deliberately left out of it. Their colours are the point of the
game, and a rose washed autumn-orange stops being a rose. They just bloom in
whatever weather you put them in, which is why a field of lilies in deep snow is
worth making.

Season and hour are independent — try winter at moonlight. Start on one with
`?season=winter`.

## If it runs slowly

The game picks a quality level from the machine it finds itself on. Force it
either way with a URL flag:

- `http://localhost:8765/?light` — fewer grass blades, no bloom, no shadows
- `http://localhost:8765/?full` — everything on

Hand tracking deliberately runs on the **CPU**, not the GPU, so it does not
compete with the graphics on a laptop with integrated graphics.

## Building the app yourself

```
npm install
python serve.py --setup   # fetch the libraries into vendor/
npm start                 # run it in a window
npm run dist              # build dist/Heavenlillies-1.2.0-windows.exe
```

Or push a tag — `git tag v1.0.1 && git push --tags` — and the workflow builds it
and makes the release. The window is an Electron shell that serves the game to
itself on 127.0.0.1, because a page opened from `file://` can neither import ES
modules nor reach a webcam.

## How it is put together

| | |
| --- | --- |
| `serve.py` | fetches the libraries on first run, then serves the folder |
| `desktop/main.cjs` | the Windows app: serves the game to itself, opens a window |
| `.github/workflows/build.yml` | tag a version, and CI builds the downloadable .exe |
| `src/main.js` | renderer, third-person camera, the walk, aiming, the loop |
| `src/world.js` | sky shader, meadow, grass, ridges, trees, light |
| `src/mage.js` | the character — built from primitives, animated procedurally |
| `src/flowers.js` | the six species, and every planted flower |
| `src/spells.js` | what each gesture does, and in what order it happens |
| `src/effects.js` | sparks, rune circles, shockwaves, drifting petals |
| `src/toon.js` | cel shading, ink outlines, the wind |
| `src/geom.js` | the small geometry toolkit everything is built from |
| `src/hand/` | landmarks, pose classification, the gesture engine, the webcam |
| `src/ui.js` | the overlay |

A few notes on the choices:

- **Everything that sways does it on the GPU.** The wind is a vertex-shader
  offset keyed to each instance's position, so eighteen thousand grass tufts
  and a few thousand flowers cost no JavaScript per frame.
- **One draw call per flower species.** Each species is baked into a single
  geometry and drawn as an `InstancedMesh`. Petal vertices are marked
  tintable, which is how one cast can put five colours in one patch while
  every stem stays green.
- **Growth is animated only while it grows.** A flower's matrix is written each
  frame for about a second — stem first, then the bloom opening with a little
  overshoot — and then left alone for good.
- **The character is not skinned.** The walk, the breath, the lag in her hair
  and cape, and the cast pose are all procedural, which keeps her at a couple
  of thousand triangles with no animation data.
- **The gesture engine is the reader's.** Same pose classifier, same "hold for
  three frames before it counts" debounce, same grace period for a dropped
  frame — so a hand shape means the same thing in both programs. Two poses are
  new: 🤘 and 🤙.
- **No spell uses a pinch.** Every other pose is decided by counting which
  fingers are straight, which is stable; a pinch is decided by how close two
  fingertips are, which drops out as soon as your hand turns edge-on to the
  camera. It is still classified — the reader needs it — but nothing is cast
  from it.

The character, the flowers, the spell names, the logo and the art are all
original to this project.
