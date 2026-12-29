// The web studio's one real sample: a landing page for Workstation itself, as the list of web_* tool calls Tiffany makes to build it (played by the
// stand-in Claude through the real bridge in tests/web-studio-page-test.mjs). Its pictures are drawn here as SVG: a 3D desktop with floating
// windows over Tiffany, who is the ring of cubes from the home screen (never a figure).
const f2 = n => Math.round(n * 10) / 10
/* one small cube, seen from above at an angle: top, left and right faces */
function cube(x, y, s, h, glow = 1) {
  const k = .866 * s, P = a => a.map(([u, v]) => `${f2(u)},${f2(v)}`).join(' ')
  return `<g opacity="${f2(.55 + .45 * glow)}"><polygon points="${P([[x, y - s], [x + k, y - s / 2], [x, y], [x - k, y - s / 2]])}" fill="hsl(${h} 95% 78%)"/><polygon points="${P([[x - k, y - s / 2], [x, y], [x, y + s], [x - k, y + s / 2]])}" fill="hsl(${h} 85% 52%)"/><polygon points="${P([[x, y], [x + k, y - s / 2], [x + k, y + s / 2], [x, y + s]])}" fill="hsl(${h + 10} 80% 34%)"/></g>`
}
/* Tiffany: cubes round an ellipse, the far ones small and dim, drawn back to front */
function ring(cx, cy, rx, ry, n, s0, s1) { return Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, d = (Math.sin(a) + 1) / 2; return { y: cy + ry * Math.sin(a), d, x: cx + rx * Math.cos(a), h: 186 + 22 * Math.cos(a) } }).sort((p, q) => p.y - q.y).map(p => cube(p.x, p.y, s0 + (s1 - s0) * p.d, p.h, p.d)).join('') }
const win = (x, y, w, h, title, body, tilt) => `<g transform="translate(${x} ${y}) skewY(${tilt})"><rect width="${w}" height="${h}" rx="14" fill="#0d1524" fill-opacity=".88" stroke="#4fd1ff" stroke-opacity=".35"/><rect width="${w}" height="26" rx="14" fill="#14203a"/><circle cx="16" cy="13" r="4" fill="#ff6a6a"/><circle cx="30" cy="13" r="4" fill="#f5c46a"/><circle cx="44" cy="13" r="4" fill="#35d399"/><text x="60" y="17.5" font-family="Bahnschrift, Segoe UI, sans-serif" font-size="11" fill="#93a0b8">${title}</text>${body}</g>`
export const DESKTOP_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 540" width="720" height="540"><defs><radialGradient id="glow" cx="50%" cy="60%" r="50%"><stop offset="0" stop-color="#4fd1ff" stop-opacity=".45"/><stop offset=".55" stop-color="#4fd1ff" stop-opacity=".08"/><stop offset="1" stop-color="#4fd1ff" stop-opacity="0"/></radialGradient><linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1730"/><stop offset="1" stop-color="#05070c" stop-opacity="0"/></linearGradient><linearGradient id="bar" x1="0" x2="1"><stop offset="0" stop-color="#4fd1ff"/><stop offset="1" stop-color="#35d399"/></linearGradient></defs>`
  + `<polygon points="40,380 680,380 720,540 0,540" fill="url(#floor)"/>` + Array.from({ length: 9 }, (_, i) => `<line x1="${f2(80 + i * 70)}" y1="380" x2="${f2(-200 + i * 140)}" y2="540" stroke="#4fd1ff" stroke-opacity=".12"/>`).join('') + Array.from({ length: 4 }, (_, i) => `<line x1="0" y1="${400 + i * i * 12}" x2="720" y2="${400 + i * i * 12}" stroke="#4fd1ff" stroke-opacity=".08"/>`).join('')
  + `<ellipse cx="360" cy="400" rx="300" ry="120" fill="url(#glow)"/>`
  + win(40, 70, 230, 150, 'Video', `<rect x="16" y="44" width="198" height="60" rx="6" fill="#16233f"/><rect x="16" y="114" width="70" height="10" rx="3" fill="#5b9bff"/><rect x="90" y="114" width="60" height="10" rx="3" fill="#b98cff"/><rect x="154" y="114" width="60" height="10" rx="3" fill="#5b9bff"/><rect x="16" y="130" width="198" height="8" rx="3" fill="#35d399" fill-opacity=".6"/><path d="M104 62l20 12-20 12z" fill="#eef3fb" fill-opacity=".8"/>`, 6)
  + win(450, 60, 230, 160, 'Web', `<rect x="16" y="42" width="198" height="14" rx="4" fill="#16233f"/><rect x="16" y="64" width="120" height="12" rx="4" fill="url(#bar)"/><rect x="16" y="82" width="160" height="6" rx="3" fill="#93a0b8" fill-opacity=".5"/><rect x="16" y="94" width="140" height="6" rx="3" fill="#93a0b8" fill-opacity=".5"/><rect x="16" y="112" width="60" height="34" rx="6" fill="#16233f"/><rect x="85" y="112" width="60" height="34" rx="6" fill="#16233f"/><rect x="154" y="112" width="60" height="34" rx="6" fill="#16233f" stroke="#4fd1ff" stroke-opacity=".6"/>`, -6)
  + win(255, 18, 210, 120, 'Tiffany', `<text x="16" y="56" font-family="Segoe UI, sans-serif" font-size="12" fill="#eef3fb">Adding a pricing table…</text><rect x="16" y="68" width="150" height="7" rx="3" fill="#93a0b8" fill-opacity=".45"/><rect x="16" y="82" width="110" height="7" rx="3" fill="#93a0b8" fill-opacity=".45"/><circle cx="182" cy="98" r="9" fill="#35d399" fill-opacity=".85"/><path d="M178 98l3 3 6-6" stroke="#05070c" stroke-width="2" fill="none"/>`, 0)
  + ring(360, 330, 170, 52, 18, 9, 19) + `</svg>\n`
export const RING_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 440" width="440" height="440"><defs><radialGradient id="g" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#4fd1ff" stop-opacity=".35"/><stop offset=".6" stop-color="#4fd1ff" stop-opacity=".06"/><stop offset="1" stop-color="#4fd1ff" stop-opacity="0"/></radialGradient></defs><circle cx="220" cy="220" r="210" fill="url(#g)"/><ellipse cx="220" cy="232" rx="150" ry="150" fill="none" stroke="#4fd1ff" stroke-opacity=".12" stroke-width="1.5"/>` + ring(220, 220, 150, 70, 16, 12, 24) + `</svg>\n`
export const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#05070c"/>${cube(16, 15, 9, 192)}</svg>\n`

const icon = d => `<svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
/// exportTo: the folder the finished site is saved in
export function workstationSample({ exportTo }) {
  return [
    { tool: 'web_state', args: {} },
    { tool: 'web_new', args: { name: 'Workstation', title: 'Workstation: a living 3D desktop for Windows, with Tiffany built in', description: 'Workstation turns Windows into a living 3D desktop with Tiffany, an AI assistant, built in. Talk or tap; she opens files, runs games and builds things in front of you.', prompt: 'A landing page for Workstation, my app: a living 3D desktop for Windows with Tiffany, an AI assistant, built in.', caption: 'Starting a landing page for Workstation…' } },
    { tool: 'web_style', args: { colours: { bg: '#05070c', surface: '#0c111b', text: '#eef3fb', muted: '#93a0b8', accent: '#4fd1ff', accent2: '#35d399', onAccent: '#03141c', line: 'rgba(140, 200, 255, 0.12)' }, fonts: { head: 'geometric', body: 'text' }, spacing: { radius: '14px', max: '74rem' }, css: 'body { background: radial-gradient(60% 40% at 75% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 70%), var(--bg); }\n::selection { background: color-mix(in srgb, var(--accent) 35%, transparent); }', caption: 'Setting the look: OLED black, ice blue and mint, in Bahnschrift…' } },
    { tool: 'web_file', args: { path: 'images/desktop.svg', text: DESKTOP_SVG, caption: 'Drawing the 3D desktop for the hero…' } },
    { tool: 'web_file', args: { path: 'images/ring.svg', text: RING_SVG, caption: 'Drawing Tiffany’s ring of cubes…' } },
    { tool: 'web_file', args: { path: 'favicon.svg', text: FAVICON_SVG, caption: 'Making a little cube for the browser tab…' } },
    { tool: 'web_section', args: { op: 'add', id: 'top', name: 'Navigation', tag: 'header', caption: 'Adding the navigation bar with a download button…', html: `<nav class="wrap bar" aria-label="Main">
  <a class="logo" href="#top"><span class="mark" aria-hidden="true"></span>Workstation</a>
  <ul>
    <li><a href="#tiffany">Tiffany</a></li>
    <li><a href="#features">Features</a></li>
    <li><a href="#studio">Studio</a></li>
  </ul>
  <a class="btn" href="#download">Download</a>
</nav>`, css: `#top { padding-block: 1rem; position: sticky; top: 0; z-index: 10; background: color-mix(in srgb, var(--bg) 78%, transparent); backdrop-filter: blur(14px); border-bottom: 1px solid var(--line); }
#top .bar { display: flex; align-items: center; gap: 1.6rem; }
#top .logo { display: flex; align-items: center; gap: 0.6rem; font: 600 1.15rem var(--font-head); letter-spacing: 0.02em; color: var(--text); text-decoration: none; }
#top .mark { width: 0.8rem; height: 0.8rem; border-radius: 3px; transform: rotate(45deg); background: var(--accent); box-shadow: 0 0 14px var(--accent); }
#top ul { display: flex; gap: 1.5rem; list-style: none; margin: 0 0 0 auto; padding: 0; }
#top ul a { color: var(--muted); text-decoration: none; font-weight: 500; }
#top ul a:hover { color: var(--text); }
#top .btn { padding: 0.55em 1.1em; }
@media (max-width: 640px) { #top ul { display: none; } #top .btn { margin-left: auto; } }` } },
    { tool: 'web_section', args: { op: 'add', id: 'hero', name: 'Hero', caption: 'Adding the hero: the big promise and the 3D desktop…', html: `<div class="wrap split">
  <div>
    <span class="eyebrow">For Windows 11 · Version 0.2</span>
    <h1>Your desktop, alive.</h1>
    <p class="lede">Workstation turns Windows into a living 3D desktop, with Tiffany, an AI assistant, built right in. Talk to her or tap. She opens your files, starts your games and builds things in front of you.</p>
    <div class="actions">
      <a class="btn" href="#download">Download for Windows</a>
      <a class="btn ghost" href="#tiffany">Meet Tiffany</a>
    </div>
    <ul class="facts">
      <li>Free to try</li>
      <li>Runs on your PC</li>
      <li>Talk or tap</li>
    </ul>
  </div>
  <img src="images/desktop.svg" alt="Floating windows above a glowing ring of cubes on a dark 3D desktop" width="720" height="540">
</div>`, css: `#hero { padding-top: clamp(3rem, 8vw, 6.5rem); overflow: hidden; }
#hero .split { display: grid; grid-template-columns: 1fr 1.1fr; gap: clamp(2rem, 5vw, 4rem); align-items: center; }
#hero h1 { font-size: clamp(2.8rem, 7vw, 5.4rem); letter-spacing: -0.03em; background: linear-gradient(180deg, var(--text) 30%, color-mix(in srgb, var(--accent) 60%, var(--text))); -webkit-background-clip: text; background-clip: text; color: transparent; }
#hero .lede { font-size: 1.2rem; color: var(--muted); max-width: 33rem; }
#hero .actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin: 1.8rem 0 1.4rem; }
#hero .btn:not(.ghost) { box-shadow: 0 0 30px color-mix(in srgb, var(--accent) 40%, transparent); }
#hero .facts { display: flex; flex-wrap: wrap; gap: 0.5rem 1.4rem; list-style: none; padding: 0; margin: 0; color: var(--muted); font-size: 0.92rem; }
#hero .facts li::before { content: ""; display: inline-block; width: 0.45rem; height: 0.45rem; margin-right: 0.5rem; border-radius: 2px; transform: rotate(45deg); background: var(--accent-2); }
#hero img { width: 100%; filter: drop-shadow(0 30px 70px rgba(79, 209, 255, 0.18)); }
@media (max-width: 860px) { #hero .split { grid-template-columns: 1fr; } }` } },
    { tool: 'web_section', args: { op: 'add', id: 'tiffany', name: 'Meet Tiffany', caption: 'Introducing Tiffany beside her ring of cubes…', html: `<div class="wrap split">
  <img src="images/ring.svg" alt="Tiffany, a ring of glowing cubes" width="440" height="440">
  <div>
    <span class="eyebrow">Meet Tiffany</span>
    <h2>An assistant that lives on your desktop</h2>
    <p>Tiffany is the ring of cubes on your home screen. Ask out loud or type, and she gets on with it: finding a file, catching you up on Discord, tidying your PC or starting a game.</p>
    <p class="muted">Every question she asks comes with answers you can tap, and you can always see what she is doing and stop her.</p>
  </div>
</div>`, css: `#tiffany .split { display: grid; grid-template-columns: 0.85fr 1.15fr; gap: clamp(2rem, 6vw, 5rem); align-items: center; }
#tiffany img { width: min(100%, 26rem); margin-inline: auto; }
#tiffany p { font-size: 1.1rem; max-width: 36rem; }
@media (max-width: 760px) { #tiffany .split { grid-template-columns: 1fr; } #tiffany img { width: 70%; } }` } },
    { tool: 'web_section', args: { op: 'add', id: 'features', name: 'Features', caption: 'Adding six feature cards in a grid…', html: `<div class="wrap">
  <h2>Everything on one living screen</h2>
  <p class="muted intro">Workstation keeps what you use within reach, in a desktop that feels like a place.</p>
  <div class="grid">
    <article class="card">${icon('M4 11l12-7 12 7-12 7zM4 11v10l12 7 12-7V11M16 18v10')}<h3>A living 3D desktop</h3><p class="muted">Pick a look, from calm and minimal to full sci-fi, with windows floating in a real 3D scene.</p></article>
    <article class="card">${icon('M16 4a4 4 0 0 1 4 4v8a4 4 0 0 1-8 0V8a4 4 0 0 1 4-4zM8 15a8 8 0 0 0 16 0M16 23v5')}<h3>Talk or tap</h3><p class="muted">Tiffany listens when you want her to and answers in her own voice. Every choice is a button too.</p></article>
    <article class="card">${icon('M7 12h18a4 4 0 0 1 4 4l-1 6a3 3 0 0 1-5 1l-2-2h-10l-2 2a3 3 0 0 1-5-1l-1-6a4 4 0 0 1 4-4zM11 15v4M9 17h4')}<h3>Game mode</h3><p class="muted">One Steam, and you pick who plays, like a console. Your games sit in one place.</p></article>
    <article class="card">${icon('M14 4a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM21 21l7 7M10 14h8M14 10v8')}<h3>Scan and optimise</h3><p class="muted">What slows your PC and what fills it, with fixes you approve one tap at a time.</p></article>
    <article class="card">${icon('M4 8h24v16H4zM4 13h24M9 18h6')}<h3>Her own browser</h3><p class="muted">Tiffany researches in a private browser of her own, never your signed-in one, and you can watch.</p></article>
    <article class="card">${icon('M4 6h10v20H4zM18 6h10v9H18zM18 19h10v7H18z')}<h3>Your apps, docked</h3><p class="muted">Discord, Spotify and your browser sit beside the desktop, with Tiffany ready to help in each.</p></article>
  </div>
</div>`, css: `#features .intro { max-width: 38rem; font-size: 1.1rem; margin-bottom: 2.4rem; }
#features .grid { --min: 18rem; }
#features .card { transition: border-color 0.2s, transform 0.2s; }
#features .card:hover { border-color: color-mix(in srgb, var(--accent) 45%, transparent); transform: translateY(-3px); }
#features svg { color: var(--accent); margin-bottom: 1rem; }
#features .card:nth-child(even) svg { color: var(--accent-2); }
#features h3 { margin-bottom: 0.4rem; }
#features p { margin: 0; }` } },
    { tool: 'web_section', args: { op: 'add', id: 'studio', name: 'Studio', caption: 'Adding the Studio band: five apps she builds in…', html: `<div class="wrap band">
  <div>
    <span class="eyebrow">Studio</span>
    <h2>Watch her make things</h2>
    <p>In Studio, Tiffany works in real apps while you watch. She edits pictures, cuts video, builds 3D scenes in Blender, makes games in Godot and builds websites section by section, like this one.</p>
  </div>
  <ul class="apps">
    <li style="--h: #ff7a9c">Photo</li>
    <li style="--h: #a98bff">Video</li>
    <li style="--h: #ffa04d">3D</li>
    <li style="--h: #5fa8ff">Games</li>
    <li style="--h: #4fd1ff">Web</li>
  </ul>
</div>`, css: `#studio .band { display: grid; grid-template-columns: 1.2fr 1fr; gap: 2.5rem; align-items: center; padding: clamp(2rem, 5vw, 3.5rem); border-radius: calc(var(--radius) * 2); background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 10%, var(--surface)), var(--surface)); border: 1px solid var(--line); }
#studio p { color: var(--muted); font-size: 1.1rem; margin: 0; }
#studio .apps { display: flex; flex-wrap: wrap; gap: 0.7rem; list-style: none; padding: 0; margin: 0; justify-content: center; }
#studio .apps li { padding: 0.7rem 1.2rem; border-radius: 99px; font: 600 1rem var(--font-head); color: var(--text); background: color-mix(in srgb, var(--h) 14%, transparent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--h) 55%, transparent), 0 0 22px color-mix(in srgb, var(--h) 20%, transparent); }
@media (max-width: 760px) { #studio .band { grid-template-columns: 1fr; } }` } },
    { tool: 'web_section', args: { op: 'add', id: 'how', name: 'How it works', caption: 'Laying out three steps to get started…', html: `<div class="wrap">
  <h2>Up and running in minutes</h2>
  <ol class="steps">
    <li><b>1</b><h3>Install</h3><p class="muted">Run the installer. Workstation starts with Windows, ready when you are.</p></li>
    <li><b>2</b><h3>Say hello</h3><p class="muted">Tiffany guides you through the setup out loud. Talk to her, or tap the answers.</p></li>
    <li><b>3</b><h3>Ask for anything</h3><p class="muted">Open a file, start a game, tidy the PC or make something new.</p></li>
  </ol>
</div>`, css: `#how .steps { list-style: none; padding: 0; margin: 2.2rem 0 0; display: grid; gap: 1.4rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); counter-reset: s; }
#how li { position: relative; padding: 1.6rem 1.4rem 1.4rem; border-top: 2px solid var(--line); }
#how li b { display: grid; place-items: center; width: 2.4rem; height: 2.4rem; margin-bottom: 1rem; border-radius: 10px; font: 700 1.1rem var(--font-head); color: var(--on-accent); background: var(--accent); box-shadow: 0 0 22px color-mix(in srgb, var(--accent) 45%, transparent); }
#how li:nth-child(2) b { background: var(--accent-2); }
#how p { margin: 0; }` } },
    { tool: 'web_section', args: { op: 'add', id: 'download', name: 'Download', caption: 'Adding the download band at the end…', html: `<div class="wrap cta">
  <h2>Bring your desktop to life</h2>
  <p>Free to try on Windows 11, 64-bit.</p>
  <a class="btn" href="#download">Download Workstation</a>
</div>`, css: `#download .cta { text-align: center; padding: clamp(3rem, 7vw, 5rem) var(--gutter); border-radius: calc(var(--radius) * 2); background: radial-gradient(90% 120% at 50% 0%, color-mix(in srgb, var(--accent) 28%, var(--surface)), var(--surface) 70%); border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent); }
#download h2 { font-size: clamp(2rem, 4.5vw, 3.2rem); }
#download p { color: var(--muted); font-size: 1.15rem; margin-bottom: 1.8rem; }
#download .btn { font-size: 1.1rem; padding: 0.95em 1.6em; box-shadow: 0 0 36px color-mix(in srgb, var(--accent) 45%, transparent); }` } },
    { tool: 'web_section', args: { op: 'add', id: 'footer', name: 'Footer', tag: 'footer', caption: 'Finishing with the footer…', html: `<div class="wrap row">
  <p>© <span data-year>2026</span> Workstation. Built by Tiffany in the Web studio.</p>
  <p><a href="#top">Back to top</a></p>
</div>`, css: `#footer { padding-block: 2.2rem; border-top: 1px solid var(--line); color: var(--muted); font-size: 0.92rem; }
#footer .row { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 1rem; }
#footer p { margin: 0; }` } },
    { tool: 'web_file', args: { path: 'script.js', text: '/* Workstation landing page: the year in the footer. */\nfor (const n of document.querySelectorAll(\'[data-year]\')) n.textContent = new Date().getFullYear()\n', caption: 'Writing a small script for the footer year…' } },
    { tool: 'web_preview_shot', args: { device: 'desktop' } },
    { tool: 'web_preview_shot', args: { device: 'phone' } },
    { tool: 'web_export', args: { path: exportTo } },
  ]
}
