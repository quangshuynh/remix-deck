# Remix Deck

Load a song you own, apply a remix preset, hear it in real time, export a WAV.

Phase 1 (browser DSP) and Phase 2 (stems, heavy renders, metadata) are both in. The deck
is fully usable with the frontend alone; the backend only adds what the browser cannot do.

```bash
npm install
npm run dev
```

The dev server runs at `http://localhost:5173/remix-deck/` (it redirects from `/`), which
matches how it is served in production.

Run `npm test` on Node.js 22.18+ to check WAV encoding with synthetic samples.
These tests need no audio files or playback device.

The backend is optional and lives in [`backend/`](backend/README.md). Without it the Stems
panel reports "Backend offline" and everything else works normally.

## Mobile

The panel folds to one column below 860px, and transport and meters stop sharing a row
below 620px. Touch sizing is keyed on `pointer: coarse` rather than width, because a narrow
window on a desktop still has a mouse and a large tablet still has fingers; the eleven
parameter sliders grow from 20px to 34px and every button clears 44px. The vertical pitch
fader sets `touch-action: none`, without which a drag scrolls the page instead of moving
the fader.

## Ground rules

Audio only ever comes from the user's own files, by drag and drop or the file picker
(MP3, WAV, M4A, OGG, FLAC). There is no URL field and no stream downloading: Spotify and
Apple streams are DRM protected, and YouTube's terms prohibit it. Files are decoded
locally and never uploaded.

## How it works

Rate changes speed and pitch together, exactly like a turntable pitch fader. That is what
nightcore and slowed edits actually are, so there is no phase vocoder and no independent
time stretching.

Signal chain, built once in `src/audio/graph.ts` and shared by both the live deck and the
offline renderer so an export cannot drift from what was previewed:

```
AudioBufferSourceNode (playbackRate)
  > highpass (body)
  > lowshelf 110 Hz (bass)
  > highshelf 7 kHz (air)
  > lowpass (tone)
  > split: dry gain + ConvolverNode > wet gain
  > sum
  > StereoPannerNode (pan driven by an OscillatorNode * depth, for 8D)
  > DynamicsCompressor (punch)
  > master gain
  > limiter
  > destination (+ analyser taps for the output meters)
```

The highpass is an addition to the original spec. It is what makes Telephone and AM Radio
possible: without it there is no way to remove body, only top.

The limiter is a fixed guard rail rather than a control. Without it, heavy presets such as
Bass Boosted into a wet reverb push past 0 dBFS and the export clips instead of sounding
loud.

Other details worth knowing:

- The reverb impulse is generated procedurally: a stereo noise burst under an exponential
  decay envelope, length set by the Decay control. No impulse files to download.
- Export rebuilds the chain in an `OfflineAudioContext` of
  `(duration / rate) + reverbTail` and encodes 16 bit PCM WAV by hand, then downloads it
  as `Track Name (Preset Name).wav`.
- Live parameter changes use `setTargetAtTime`, so nothing clicks. Decay is the exception:
  it regenerates the impulse buffer, which cannot be ramped, so the wet path is ducked
  across the swap.
- Playback position accumulates `deltaTime * rate` from `AudioContext.currentTime`, which
  keeps the playhead correct when the rate is changed mid playback.
- A short demo loop is generated from scratch (kick, hats, sub bass, pad over Am-F-C-G) so
  the deck is usable before anyone uploads anything.

## Layout

```
src/audio/      the engine, with no React imports so it stays testable
  engine.ts     transport, position tracking, export
  graph.ts      the signal chain, live and offline
  presets.ts    parameter sets and control specs
  reverb.ts     procedural impulse response
  demo.ts       generated demo loop
  peaks.ts      waveform reduction
  wav.ts        16 bit PCM WAV encoder
src/components/ panel UI
```

## Presets

28 of them, grouped by what they change. A preset is only a set of parameter values, and
selecting one moves the visible controls, so it is a starting point rather than a mode.

- **Time** — Original, Sped Up, Nightcore, Slowed, Slowed + Reverb, Chopped and Screwed,
  Daycore, Sped Up + Reverb, Hyperpop
- **Weight** — Trap, Rage, Bass Boosted, Club Mix, Festival Mix, Hardstyle Edit
- **Space** — 8D Audio, Chillstep, Ambient Wash, Stadium, Underwater
- **Texture** — Plugg, Telephone, AM Radio, Lo-fi, Vaporwave, Memphis Phonk, Drift Phonk,
  Witch House

Instrumental and Karaoke are not in this list because they are not presets. They need the
backend, and they live in the Stems panel.

## Not in scope

Cover versions (metal, piano, orchestral, jazz, choir) are new performances, not audio
processing. Remastered, live, demo and clean versions are separate recordings that already
exist. Neither is faked with effects presets.

**Adlibs are in this category too.** Adding adlibs means adding audio that is not in the
track. That needs either a library of someone else's vocal samples or generated vocals;
no filter chain produces a voice that is not already in the file. Trap, Rage and Plugg are
here because they are parameter sets. An adlib preset would not be.

## Still to build

Phase 3: BPM and key detection, preset chains in URL parameters, MP3 export via lamejs,
A/B toggle against the unprocessed source.

## Deploying

**The frontend belongs on GitHub Pages. The backend cannot go there.**

GitHub Pages serves static files only. It will happily host the Vite build, and Phase 1 is
the whole app for most purposes: local file decoding, all 28 presets, live preview and WAV
export are pure browser code with no server involved. It cannot run Python, so Demucs has
nowhere to execute.

Two ways to publish the frontend:

- Push to `main` and let [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) do
  it. Enable Pages with "GitHub Actions" as the source first.
- Or `npm run deploy`, which builds and pushes `dist/` with the `gh-pages` package.

`vite.config.ts` sets `base` to `/remix-deck/` unconditionally, matching the repository
name. It is not conditional on purpose: making it depend on `command` breaks
`vite preview`, which reports `serve` and would then serve at `/` while the built HTML asks
for `/remix-deck/`. Keeping it fixed means `npm run preview` exercises exactly what ships.
If you rename the repo or move to a custom domain, this is the one line to change.

### If you want the backend online too

Host it separately and point the frontend at it with `VITE_API_BASE` (a repository variable
in the workflow, or `.env.local` for a local build). Without it the Stems panel reports
"Backend offline" and nothing else changes.

Worth knowing before you pick a host: Demucs pulls in torch, so the image runs to a couple
of gigabytes and separation is CPU-heavy for minutes per track. Free tiers with small
memory limits or aggressive idle shutdown will struggle. Hugging Face Spaces is a
reasonable fit because the ML dependencies are expected there; Fly.io, Render and Railway
all work on a paid instance.

There is also a protocol catch. A page served from `https://…github.io` calling a plain
`http://` backend is mixed content and gets blocked, so a deployed backend needs HTTPS.
`http://localhost` is treated as a trustworthy origin by Chrome and Firefox and is usually
allowed even from an HTTPS page, but Safari is stricter, so do not rely on
"deployed frontend, backend on my laptop" as a setup.

Honestly, for a personal tool, leaving the backend local is the sane default: run
`uvicorn` when you want stems, and let the Pages build cover everything else.
