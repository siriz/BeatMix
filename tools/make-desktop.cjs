// Packages BeatMix as a Windows desktop app: the prebuilt TauriWebview shell
// (https://github.com/siriz/tauri_webview — a WebView2 window + embedded local web server that
// serves the html/ folder next to the exe) with the BeatMix files as its html/ content.
//
//   node tools/make-desktop.cjs [version]        e.g. node tools/make-desktop.cjs 1.0.0
//
// Output: build/BeatMix-v<version>-windows-x64/ and the same folder zipped. Windows only
// (uses the system tar.exe to read/write zip). Drum samples are not packaged (see drum-assets/README.md).
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const SHELL_VERSION = '0.2.16';
const SHELL_URL = `https://github.com/siriz/tauri_webview/releases/download/v${SHELL_VERSION}/tauriwebview-v${SHELL_VERSION}-windows-x64.zip`;
const SHELL_LICENSE_URL = `https://raw.githubusercontent.com/siriz/tauri_webview/v${SHELL_VERSION}/LICENSE`;
const PORT = 8173; // also the localStorage origin (http://localhost:8173): changing it starts users with an empty library

const ROOT = path.join(__dirname, '..');
const BUILD = path.join(ROOT, 'build');
const CACHE = path.join(BUILD, 'cache');
const version = (process.argv[2] || '1.0.0').replace(/^v/, '');
const NAME = `BeatMix-v${version}-windows-x64`;
const OUT = path.join(BUILD, NAME);
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');

async function download(url, file) {
  if (fs.existsSync(file)) return;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed (${res.status}): ${url}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

const CONFIG = `[window]
# Window size in pixels. 1440 or wider keeps the Master FX panel docked on the right.
width=1760
height=980
center=true
always_on_top=false
resizable=true

[app]
name=BeatMix
version=${version}

# Port of the local web server (http://localhost:<port>). Your saved patterns belong to this
# address: if you change the port, export them first (Library > Export) and import them again.
port=${PORT}

# Only one BeatMix window at a time
single_instance=true
`;

const README = `BeatMix ${version} for Windows
==============================

Run BeatMix.exe. Nothing is installed and no internet connection is used.

- Requires Windows 10 or 11 (uses the WebView2 runtime that ships with Windows).
- The first click in the window turns audio on.
- F11 toggles full screen, F5 reloads.
- Your patterns are saved automatically on this PC. Use Export to keep copies as files.
- Keep BeatMix.exe, config.ini and the html folder together.

Optional drum samples: see html/drum-assets/README.md. Without them every track
uses its built-in synthesized sound.

Project page: https://github.com/siriz/BeatMix

Licenses
- BeatMix: MIT (LICENSE.txt)
- Desktop shell: TauriWebview ${SHELL_VERSION}, MIT (LICENSE-TauriWebview.txt)
  https://github.com/siriz/tauri_webview
- MP3 encoder: lamejs, LGPL (html/vendor/lamejs)
`;

(async () => {
  fs.mkdirSync(CACHE, { recursive: true });
  const shellZip = path.join(CACHE, `tauriwebview-v${SHELL_VERSION}.zip`);
  const shellLicense = path.join(CACHE, `tauriwebview-v${SHELL_VERSION}-LICENSE.txt`);
  await download(SHELL_URL, shellZip);
  await download(SHELL_LICENSE_URL, shellLicense);

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  // shell: only the exe is taken from the TauriWebview package
  const shellDir = path.join(CACHE, 'shell');
  fs.rmSync(shellDir, { recursive: true, force: true });
  fs.mkdirSync(shellDir);
  execFileSync(TAR, ['-xf', shellZip, '-C', shellDir, 'tauriwebview.exe']);
  fs.copyFileSync(path.join(shellDir, 'tauriwebview.exe'), path.join(OUT, 'BeatMix.exe'));

  // app files → html/
  const html = path.join(OUT, 'html');
  fs.mkdirSync(path.join(html, 'drum-assets'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'index.html'), path.join(html, 'index.html'));
  for (const dir of ['css', 'js', 'vendor']) fs.cpSync(path.join(ROOT, dir), path.join(html, dir), { recursive: true });
  fs.copyFileSync(path.join(ROOT, 'drum-assets', 'README.md'), path.join(html, 'drum-assets', 'README.md'));

  fs.writeFileSync(path.join(OUT, 'config.ini'), CONFIG.replace(/\n/g, '\r\n'));
  fs.writeFileSync(path.join(OUT, 'README.txt'), README.replace(/\n/g, '\r\n'));
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(OUT, 'LICENSE.txt'));
  fs.copyFileSync(shellLicense, path.join(OUT, 'LICENSE-TauriWebview.txt'));

  const zip = path.join(BUILD, `${NAME}.zip`);
  fs.rmSync(zip, { force: true });
  execFileSync(TAR, ['-a', '-c', '-f', zip, '-C', BUILD, NAME]);

  const count = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0);
  console.log(`${path.relative(ROOT, OUT)}  (${count(OUT)} files)`);
  console.log(`${path.relative(ROOT, zip)}  ${(fs.statSync(zip).size / 1048576).toFixed(2)} MB`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
