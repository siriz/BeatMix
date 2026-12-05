# BeatMix

A browser drum machine and timeline sequencer. Plain HTML, CSS and ES modules on the
Web Audio API: no framework, no build step, no network calls.

You lay out a drum beat on a grid, stretch it over a timeline measured in seconds, let
BeatMix arrange it into a build-up with fills, shape the sound with effects, and export
the result as WAV or MP3. It was built for making a beat that fits a video of a given length.

![BeatMix: the step grid on the left, the Master FX panel docked on the right](docs/media/screenshot-main.png)

## Hear it

These three tracks were made entirely in BeatMix and exported with its MP3 export: a
built-in pattern, **Generate** for the arrangement, and a master effects preset. All sounds
are the built-in synthesized voices.

| Track | Pattern | Arrangement | Master FX preset |
|---|---|---|---|
| [House, 124 BPM](https://github.com/siriz/BeatMix/raw/main/docs/media/demo-house.mp3) | House Four on the Floor | Both (build-up + variation), 8 bars | Club Glue |
| [Boom bap, 90 BPM](https://github.com/siriz/BeatMix/raw/main/docs/media/demo-boom-bap.mp3) | Hip-hop Boom Bap | Both, 8 bars | Lo-fi Tape |
| [Drum & bass, 172 BPM](https://github.com/siriz/BeatMix/raw/main/docs/media/demo-drum-and-bass.mp3) | Drum & Bass | Build-up, 12 bars | Vintage Console |

To make one yourself: pick a pattern with the arrows next to the title, type a **Length**,
choose a mode, press **Generate**, then **Export**.

## Features

- **Step sequencer on a timeline** — set a length in minutes:seconds, six time signatures,
  1/8, 1/16 and 1/32 grids, swing, a seconds ruler with a play-position marker, loop on or off.
- **Editing** — click or paint pads, per-step velocity, accent and ghost notes, full keyboard
  control, 100-step undo/redo, track copy and paste.
- **Generate** — builds an arrangement (build-up, variations, fills, ending) from the current
  pattern; seeded, so a result can be re-rolled or reproduced.
- **Sound** — 17 synthesized drum and percussion voices, plus your own samples by drag and drop.
- **Effects** — 21 effects on per-track and master chains, with presets and A/B compare.
  The Master FX panel sits on the right of the screen.
- **Layers** — group tracks, then mute, solo or set gain per layer.
- **AI assist** — builds a prompt you paste into any AI chat, then validates and previews the
  reply before applying it. BeatMix itself never calls an AI service.
- **Save and share** — autosave, a pattern library, JSON import and export, share links,
  WAV and MP3 export.
- **Languages** — English, Japanese and Korean, switchable without a reload.

## Using it with an AI chat

BeatMix has no AI built in and sends nothing anywhere. Instead, the **AI** tab of the right
panel turns any chat assistant you already use (ChatGPT, Claude, Gemini, Copilot and so on)
into a drum programmer, by copy and paste:

1. **Build the prompt.** Pick what you want (a full beat, selected parts, an extra layer, a
   variation, or effect ideas) and a genre template or your own mood description. BeatMix
   writes a prompt that contains your tempo, grid, tracks and current pattern, and the
   exact reply format it expects.
2. **Paste it into an AI chat** and copy the reply.
3. **Paste the reply back.** BeatMix checks it (wrong track names, wrong step counts and
   out-of-range values are reported or repaired), lets you **preview** it without changing
   your pattern, and then applies it as a replacement, as a new layer, or only into empty
   tracks. One Undo takes it back.

![The AI tab: prompt builder on top, reply box below](docs/media/screenshot-ai.png)

The reply is plain JSON that is validated, never executed. A one-bar reply looks like this
(`.` off, `x` hit, `X` accent, `o` soft):

```json
{
  "format": "beatmix-ai",
  "version": 1,
  "mode": "full",
  "bpm": 90,
  "tracks": [
    { "id": "kick",     "steps": "X.....x...X....." },
    { "id": "snare",    "steps": "....X..o....X..." },
    { "id": "hhclosed", "steps": "x.o.x.o.x.o.x.o." }
  ]
}
```

## Effects and presets

Every track has its own effect chain and the mix has a master chain: compressor, EQ,
reverb, delay, bitcrusher, pitch shift and more, 21 in total. Presets fill a chain in one
click, and A/B lets you compare two versions.

![The Presets tab of the right panel](docs/media/screenshot-presets.png)

## Download (Windows)

Get `BeatMix-v<version>-windows-x64.zip` from the
[latest release](https://github.com/siriz/BeatMix/releases/latest), unzip it and run
`BeatMix.exe`. Nothing is installed and no internet connection is used. It needs Windows 10
or 11.

The desktop version is the same web app inside
[TauriWebview](https://github.com/siriz/tauri_webview), a small WebView2 window with a local
web server. Window size and port are in `config.ini`; F11 toggles full screen.

## Run it from source

ES modules, `fetch` and AudioWorklet need an `http://` origin, so serve the folder
instead of opening `index.html` from disk:

```sh
npx --yes serve -l 5173 --no-clipboard .
```

Then open <http://localhost:5173>. The first click enables audio.

Developed and tested in Chromium. Firefox and Safari have not been verified.

## Samples

Recorded drum samples are not part of this repository; without them every track uses its
synthesized voice. See [drum-assets/README.md](drum-assets/README.md) to add them.

## Development

There is no build and no dependency to install. Checks are Playwright scripts in
[tools/](tools/) that drive the running app; [CLAUDE.md](CLAUDE.md) lists them and how to
run them. The specification and design notes are in Korean:
[.vscode/guide.md](.vscode/guide.md) and [design.md](design.md).

## Credits and licenses

- BeatMix source code: [MIT](LICENSE).
- The Windows package uses the prebuilt [TauriWebview](https://github.com/siriz/tauri_webview)
  shell (MIT). `node tools/make-desktop.cjs <version>` rebuilds the package into `build/`.
- MP3 export uses [lamejs](https://github.com/zhuker/lamejs) (LGPL), unmodified and loaded
  only when MP3 export is chosen. See [vendor/lamejs/](vendor/lamejs/).

Generated by HWANG, Powered by AI.
