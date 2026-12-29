// The web studio's starting points: the theme every site begins with, the base styles under every section, the font stacks (system fonts only,
// so a site works offline with nothing fetched), and five templates. A template is a theme, some sections (id, name, tag, html, css) and a few files
// (pictures drawn as SVG). Section CSS is scoped under the section's id; everything uses the theme's variables, so web_style restyles it all.

export const FONTS = {
  modern: '"Segoe UI Variable Display", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif',
  text: '"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif',
  geometric: 'Bahnschrift, "DIN Alternate", "Segoe UI", system-ui, sans-serif',
  serif: '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, Cambria, "Times New Roman", serif',
  classic: 'Georgia, Cambria, "Times New Roman", serif',
  rounded: '"Segoe UI Variable Display", ui-rounded, "SF Pro Rounded", "Segoe UI", system-ui, sans-serif',
  mono: '"Cascadia Code", "Cascadia Mono", Consolas, ui-monospace, "SF Mono", Menlo, monospace',
}

export const THEME = {
  '--bg': '#0b0d12', '--surface': '#141821', '--text': '#eef1f6', '--muted': '#9aa3b2', '--accent': '#5b9bff', '--accent-2': '#35d399', '--on-accent': '#06101f', '--line': 'rgba(255, 255, 255, 0.1)',
  '--font-head': FONTS.modern, '--font-body': FONTS.text, '--font-mono': FONTS.mono,
  '--radius': '12px', '--space': 'clamp(3.5rem, 8vw, 6.5rem)', '--gutter': 'clamp(1.1rem, 4vw, 2rem)', '--max': '72rem',
}

export const BASE = `*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; scroll-behavior: smooth; }
body { margin: 0; background: var(--bg); color: var(--text); font: 400 1.0625rem/1.6 var(--font-body); -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
h1, h2, h3, h4 { font-family: var(--font-head); line-height: 1.12; letter-spacing: -0.02em; margin: 0 0 0.5em; text-wrap: balance; }
h1 { font-size: clamp(2.4rem, 5.6vw, 4.4rem); }
h2 { font-size: clamp(1.8rem, 3.6vw, 2.8rem); }
h3 { font-size: 1.25rem; }
p { margin: 0 0 1em; text-wrap: pretty; }
img, svg, video { max-width: 100%; height: auto; display: block; }
a { color: var(--accent); }
section, header, footer { padding-block: var(--space); }
.wrap { width: min(100% - 2 * var(--gutter), var(--max)); margin-inline: auto; }
.btn { display: inline-flex; align-items: center; gap: 0.5em; padding: 0.8em 1.3em; border-radius: var(--radius); background: var(--accent); color: var(--on-accent); font-weight: 600; text-decoration: none; border: 1px solid transparent; transition: transform 0.15s, filter 0.15s; }
.btn:hover { filter: brightness(1.08); transform: translateY(-1px); }
.btn.ghost { background: transparent; color: var(--text); border-color: var(--line); }
.eyebrow { display: inline-block; font: 600 0.78rem/1 var(--font-body); letter-spacing: 0.14em; text-transform: uppercase; color: var(--accent); margin-bottom: 1rem; }
.muted { color: var(--muted); }
.grid { display: grid; gap: clamp(1rem, 2.5vw, 1.75rem); grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--min, 16rem)), 1fr)); }
.card { background: var(--surface); border: 1px solid var(--line); border-radius: calc(var(--radius) * 1.6); padding: clamp(1.25rem, 3vw, 2rem); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } *, *::before, *::after { transition: none !important; animation: none !important; } }`

const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>\n`

/* ---- 1. landing page: a product launch */
const landing = {
  name: 'Landing page', does: 'A product launch: hero, features, pricing, questions and a sign-up band.',
  title: 'Brightside: plan your week in five calm minutes', description: 'Brightside turns a messy to-do list into a calm, realistic week. Free for one person.',
  theme: { '--bg': '#0a0c14', '--surface': '#121626', '--text': '#eef1fb', '--muted': '#98a1bd', '--accent': '#7c9cff', '--accent-2': '#ffb86b', '--on-accent': '#0a0c14', '--line': 'rgba(160, 175, 255, 0.14)' },
  css: '',
  sections: [
    { id: 'top', name: 'Navigation', tag: 'header', html: `<nav class="wrap bar" aria-label="Main">
  <a class="logo" href="#top"><span class="dot" aria-hidden="true"></span>Brightside</a>
  <ul>
    <li><a href="#features">Features</a></li>
    <li><a href="#pricing">Pricing</a></li>
    <li><a href="#faq">Questions</a></li>
  </ul>
  <a class="btn" href="#start">Try it free</a>
</nav>`, css: `#top { padding-block: 1.1rem; position: sticky; top: 0; z-index: 5; background: color-mix(in srgb, var(--bg) 82%, transparent); backdrop-filter: blur(12px); border-bottom: 1px solid var(--line); }
#top .bar { display: flex; align-items: center; gap: 1.5rem; }
#top .logo { display: flex; align-items: center; gap: 0.55rem; font: 700 1.15rem var(--font-head); color: var(--text); text-decoration: none; }
#top .dot { width: 0.9rem; height: 0.9rem; border-radius: 50%; background: linear-gradient(135deg, var(--accent), var(--accent-2)); }
#top ul { display: flex; gap: 1.4rem; list-style: none; margin: 0 0 0 auto; padding: 0; }
#top ul a { color: var(--muted); text-decoration: none; font-weight: 500; }
#top ul a:hover { color: var(--text); }
#top .btn { padding: 0.6em 1.05em; }
@media (max-width: 640px) { #top ul { display: none; } #top .btn { margin-left: auto; } }` },
    { id: 'hero', name: 'Hero', html: `<div class="wrap split">
  <div>
    <span class="eyebrow">New: weekly review</span>
    <h1>Plan your week in five calm minutes</h1>
    <p class="lede">Brightside turns a messy to-do list into a realistic week, with room left over for the things that matter.</p>
    <div class="actions">
      <a class="btn" href="#start">Start free</a>
      <a class="btn ghost" href="#features">See how it works</a>
    </div>
    <p class="small muted">Free for one person. No card needed.</p>
  </div>
  <img src="images/hero.svg" alt="A week laid out as tidy coloured blocks" width="560" height="440">
</div>`, css: `#hero { padding-top: clamp(3rem, 7vw, 6rem); }
#hero .split { display: grid; grid-template-columns: 1.05fr 1fr; gap: clamp(2rem, 5vw, 4rem); align-items: center; }
#hero .lede { font-size: 1.2rem; color: var(--muted); max-width: 34rem; }
#hero .actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin: 1.8rem 0 1rem; }
#hero .small { font-size: 0.9rem; }
#hero img { width: 100%; filter: drop-shadow(0 30px 60px rgba(0, 0, 0, 0.45)); }
@media (max-width: 820px) { #hero .split { grid-template-columns: 1fr; } }` },
    { id: 'features', name: 'Features', html: `<div class="wrap">
  <h2>Everything in its place</h2>
  <p class="muted intro">Three small habits, done for you, that make a week feel lighter.</p>
  <div class="grid">
    <article class="card">
      <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><rect x="4" y="6" width="32" height="28" rx="6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M4 15h32M13 4v6M27 4v6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
      <h3>A week that fits</h3>
      <p class="muted">Tasks are sized and placed around your meetings, so the plan is one you can actually keep.</p>
    </article>
    <article class="card">
      <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><circle cx="20" cy="20" r="15" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M20 11v9l6 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
      <h3>Focus blocks</h3>
      <p class="muted">Quiet time for deep work is kept free, and nudged back if something else tries to take it.</p>
    </article>
    <article class="card">
      <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M8 21l7 7 17-17" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <h3>A Friday review</h3>
      <p class="muted">Five questions on Friday close the week properly and set up the next one.</p>
    </article>
  </div>
</div>`, css: `#features .intro { max-width: 36rem; margin-bottom: 2.2rem; }
#features svg { color: var(--accent); margin-bottom: 1rem; }
#features .card:nth-child(2) svg { color: var(--accent-2); }` },
    { id: 'pricing', name: 'Pricing', html: `<div class="wrap">
  <h2>Simple prices</h2>
  <p class="muted intro">Start free. Upgrade when your team joins you.</p>
  <div class="grid plans">
    <article class="card plan">
      <h3>Solo</h3>
      <p class="price">£0</p>
      <ul><li>Your own weekly plan</li><li>Focus blocks</li><li>Friday review</li></ul>
      <a class="btn ghost" href="#start">Start free</a>
    </article>
    <article class="card plan best">
      <span class="tag">Most popular</span>
      <h3>Plus</h3>
      <p class="price">£6<small>/month</small></p>
      <ul><li>Everything in Solo</li><li>Calendar sync</li><li>Habits and streaks</li></ul>
      <a class="btn" href="#start">Try Plus free</a>
    </article>
    <article class="card plan">
      <h3>Team</h3>
      <p class="price">£5<small>/person</small></p>
      <ul><li>Everything in Plus</li><li>Shared team weeks</li><li>Admin and billing</li></ul>
      <a class="btn ghost" href="#start">Talk to us</a>
    </article>
  </div>
</div>`, css: `#pricing .intro { margin-bottom: 2.2rem; }
#pricing .plan { position: relative; display: flex; flex-direction: column; }
#pricing .price { font: 700 2.6rem/1 var(--font-head); margin: 0.3rem 0 1.2rem; }
#pricing .price small { font-size: 1rem; font-weight: 500; color: var(--muted); }
#pricing ul { list-style: none; padding: 0; margin: 0 0 1.6rem; display: grid; gap: 0.55rem; flex: 1; }
#pricing li::before { content: "✓"; color: var(--accent-2); font-weight: 700; margin-right: 0.6rem; }
#pricing .best { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent), 0 24px 60px color-mix(in srgb, var(--accent) 22%, transparent); }
#pricing .tag { position: absolute; top: -0.8rem; left: 1.5rem; background: var(--accent); color: var(--on-accent); font-size: 0.75rem; font-weight: 700; padding: 0.3rem 0.7rem; border-radius: 99px; }
#pricing .btn { justify-content: center; }` },
    { id: 'faq', name: 'Questions', html: `<div class="wrap narrow">
  <h2>Questions</h2>
  <details open><summary>Is it really free?</summary><p>Yes. Solo is free for as long as you like. Plus and Team add sharing and sync.</p></details>
  <details><summary>Does it work with my calendar?</summary><p>Plus connects to Google, Outlook and Apple calendars, and keeps your meetings in view.</p></details>
  <details><summary>Can I bring my old to-do list?</summary><p>Paste it in. Brightside sorts it into tasks and suggests where each one goes.</p></details>
  <details><summary>Where is my data kept?</summary><p>In the UK and the EU, encrypted at rest. You can export or delete it at any time.</p></details>
</div>`, css: `#faq .narrow { max-width: 46rem; }
#faq details { border-bottom: 1px solid var(--line); padding: 1.1rem 0; }
#faq summary { cursor: pointer; font: 600 1.1rem var(--font-head); list-style: none; display: flex; justify-content: space-between; gap: 1rem; }
#faq summary::after { content: "+"; color: var(--accent); font-size: 1.4rem; line-height: 1; }
#faq details[open] summary::after { content: "–"; }
#faq details p { color: var(--muted); margin: 0.8rem 0 0; }` },
    { id: 'start', name: 'Sign-up band', html: `<div class="wrap band">
  <h2>Give next week a head start</h2>
  <p>It takes five minutes. Your Friday self will thank you.</p>
  <a class="btn" href="#top">Start free</a>
</div>`, css: `#start .band { text-align: center; padding: clamp(2.5rem, 6vw, 4.5rem) var(--gutter); border-radius: calc(var(--radius) * 2); background: radial-gradient(120% 140% at 50% 0%, color-mix(in srgb, var(--accent) 35%, var(--surface)), var(--surface)); border: 1px solid var(--line); }
#start p { color: var(--muted); font-size: 1.15rem; margin-bottom: 1.6rem; }` },
    { id: 'footer', name: 'Footer', tag: 'footer', html: `<div class="wrap row">
  <p>© 2027 Brightside Ltd. Made in Manchester.</p>
  <p><a href="#top">Back to top</a></p>
</div>`, css: `#footer { padding-block: 2.2rem; border-top: 1px solid var(--line); color: var(--muted); font-size: 0.92rem; }
#footer .row { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 1rem; }
#footer p { margin: 0; }` },
  ],
  files: {
    'images/hero.svg': svg(560, 440, `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c9cff"/><stop offset="1" stop-color="#ffb86b"/></linearGradient></defs><rect x="10" y="10" width="540" height="420" rx="28" fill="#121626" stroke="#2a3150"/><g font-family="Segoe UI, sans-serif" font-size="14" fill="#98a1bd"><text x="56" y="60">Mon</text><text x="156" y="60">Tue</text><text x="256" y="60">Wed</text><text x="356" y="60">Thu</text><text x="456" y="60">Fri</text></g><g opacity=".95"><rect x="44" y="80" width="80" height="70" rx="12" fill="url(#g)"/><rect x="44" y="160" width="80" height="120" rx="12" fill="#2b3566"/><rect x="144" y="80" width="80" height="150" rx="12" fill="#7c9cff"/><rect x="144" y="240" width="80" height="60" rx="12" fill="#2b3566"/><rect x="244" y="80" width="80" height="60" rx="12" fill="#2b3566"/><rect x="244" y="150" width="80" height="170" rx="12" fill="url(#g)"/><rect x="344" y="80" width="80" height="110" rx="12" fill="#ffb86b"/><rect x="344" y="200" width="80" height="80" rx="12" fill="#2b3566"/><rect x="444" y="80" width="80" height="90" rx="12" fill="#2b3566"/><rect x="444" y="180" width="80" height="140" rx="12" fill="#7c9cff" opacity=".8"/></g><rect x="44" y="350" width="480" height="44" rx="14" fill="#0a0c14" stroke="#2a3150"/><circle cx="72" cy="372" r="8" fill="#35d399"/><rect x="92" y="366" width="220" height="12" rx="6" fill="#2b3566"/>`),
  },
}

/* ---- 2. portfolio: a designer's work */
const portfolio = {
  name: 'Portfolio', does: 'A designer or maker: a big hello, selected work, about and contact.',
  title: 'Mara Ellison: designer and illustrator', description: 'Brand identities, editorial illustration and packaging by Mara Ellison, based in Bristol.',
  theme: { '--bg': '#f6f3ee', '--surface': '#ffffff', '--text': '#1d1b18', '--muted': '#6c665d', '--accent': '#d4552b', '--accent-2': '#2f6f62', '--on-accent': '#ffffff', '--line': 'rgba(29, 27, 24, 0.12)', '--font-head': FONTS.serif, '--radius': '6px' },
  css: '',
  sections: [
    { id: 'top', name: 'Navigation', tag: 'header', html: `<nav class="wrap bar" aria-label="Main">
  <a class="name" href="#top">Mara Ellison</a>
  <a href="#work">Work</a>
  <a href="#about">About</a>
  <a href="#contact">Contact</a>
</nav>`, css: `#top { padding-block: 1.4rem; }
#top .bar { display: flex; gap: 1.6rem; align-items: baseline; }
#top a { color: var(--text); text-decoration: none; font-weight: 500; }
#top .name { font: 600 1.2rem var(--font-head); margin-right: auto; }
#top a:not(.name):hover { color: var(--accent); }` },
    { id: 'hello', name: 'Hello', html: `<div class="wrap">
  <p class="eyebrow">Designer and illustrator, Bristol</p>
  <h1>I make brands that feel <em>hand-made</em>, and pictures that tell the story.</h1>
  <p class="lede">Ten years of identities, editorial illustration and packaging for independent shops, publishers and charities.</p>
</div>`, css: `#hello { padding-block: clamp(4rem, 10vw, 8rem) clamp(2rem, 5vw, 4rem); }
#hello h1 { max-width: 18ch; font-weight: 500; font-size: clamp(2.4rem, 6vw, 4.8rem); }
#hello em { color: var(--accent); }
#hello .lede { font-size: 1.2rem; color: var(--muted); max-width: 38rem; }` },
    { id: 'work', name: 'Selected work', html: `<div class="wrap">
  <h2>Selected work</h2>
  <div class="grid">
    <a class="item" href="#contact"><img src="images/work-1.svg" alt="Bold orange packaging for a coffee roaster" width="600" height="450"><h3>Harbour Coffee</h3><p class="muted">Identity and packaging</p></a>
    <a class="item" href="#contact"><img src="images/work-2.svg" alt="Green illustrated book covers" width="600" height="450"><h3>Fernleaf Books</h3><p class="muted">Cover illustration</p></a>
    <a class="item" href="#contact"><img src="images/work-3.svg" alt="A geometric poster series in blue" width="600" height="450"><h3>City Lights Festival</h3><p class="muted">Poster series</p></a>
    <a class="item" href="#contact"><img src="images/work-4.svg" alt="A friendly charity logo on tote bags" width="600" height="450"><h3>Open Door</h3><p class="muted">Charity rebrand</p></a>
  </div>
</div>`, css: `#work .grid { --min: 20rem; }
#work .item { color: var(--text); text-decoration: none; }
#work img { width: 100%; border-radius: var(--radius); margin-bottom: 1rem; transition: transform 0.3s; }
#work .item:hover img { transform: translateY(-4px); }
#work h3 { margin-bottom: 0.2rem; }` },
    { id: 'about', name: 'About', html: `<div class="wrap split">
  <img src="images/portrait.svg" alt="An illustrated portrait of Mara" width="420" height="480">
  <div>
    <h2>About</h2>
    <p>I studied illustration at Falmouth and spent five years at a branding studio in London before going independent in 2019.</p>
    <p>I work best with small teams who care about craft: a few weeks of listening and sketching, then a clear, confident result.</p>
    <p class="muted">Clients include Fernleaf Books, the Watershed, Bristol Food Network and a lot of very good bakeries.</p>
  </div>
</div>`, css: `#about { background: var(--surface); }
#about .split { display: grid; grid-template-columns: 0.8fr 1.2fr; gap: clamp(2rem, 6vw, 5rem); align-items: center; }
#about img { width: 100%; border-radius: var(--radius); }
@media (max-width: 760px) { #about .split { grid-template-columns: 1fr; } }` },
    { id: 'contact', name: 'Contact', html: `<div class="wrap">
  <h2>Have a project in mind?</h2>
  <p class="lede">I take on a few new projects each season. Tell me about yours.</p>
  <a class="btn" href="mailto:hello@maraellison.co.uk">hello@maraellison.co.uk</a>
</div>`, css: `#contact { text-align: center; }
#contact .lede { color: var(--muted); font-size: 1.15rem; margin-bottom: 1.8rem; }` },
    { id: 'footer', name: 'Footer', tag: 'footer', html: `<div class="wrap"><p>© 2027 Mara Ellison · Instagram · Dribbble</p></div>`, css: `#footer { padding-block: 2rem; color: var(--muted); font-size: 0.9rem; border-top: 1px solid var(--line); }
#footer p { margin: 0; }` },
  ],
  files: {
    'images/work-1.svg': svg(600, 450, `<rect width="600" height="450" fill="#f0a35e"/><rect x="190" y="70" width="220" height="320" rx="18" fill="#d4552b"/><rect x="190" y="70" width="220" height="70" rx="18" fill="#1d1b18"/><circle cx="300" cy="250" r="62" fill="#f6f3ee"/><path d="M270 250c20-30 40-30 60 0" stroke="#1d1b18" stroke-width="8" fill="none" stroke-linecap="round"/>`),
    'images/work-2.svg': svg(600, 450, `<rect width="600" height="450" fill="#cfe3d6"/><rect x="120" y="80" width="160" height="290" rx="6" fill="#2f6f62"/><rect x="320" y="80" width="160" height="290" rx="6" fill="#f6f3ee"/><path d="M200 300c-40-60 0-140 0-160 0 20 40 100 0 160z" fill="#cfe3d6"/><path d="M400 300c-40-60 0-140 0-160 0 20 40 100 0 160z" fill="#2f6f62"/>`),
    'images/work-3.svg': svg(600, 450, `<rect width="600" height="450" fill="#1f2a55"/><circle cx="220" cy="200" r="110" fill="#5b7cfa"/><rect x="300" y="120" width="160" height="160" fill="#f6c453"/><path d="M120 380h360" stroke="#f6f3ee" stroke-width="10"/>`),
    'images/work-4.svg': svg(600, 450, `<rect width="600" height="450" fill="#f6e6dc"/><path d="M200 120h200l-30 260H230z" fill="#e7c9b4"/><path d="M250 120c0-40 100-40 100 0" stroke="#e7c9b4" stroke-width="12" fill="none"/><rect x="262" y="200" width="76" height="100" rx="8" fill="#d4552b"/><circle cx="322" cy="252" r="6" fill="#f6e6dc"/>`),
    'images/portrait.svg': svg(420, 480, `<rect width="420" height="480" fill="#e9dfd2"/><circle cx="210" cy="200" r="92" fill="#c98b6b"/><path d="M110 190c0-90 200-110 200 0 0-60-60-40-100-40s-100-10-100 40z" fill="#2c2420"/><path d="M60 480c20-120 280-120 300 0z" fill="#2f6f62"/><circle cx="178" cy="206" r="7" fill="#2c2420"/><circle cx="242" cy="206" r="7" fill="#2c2420"/><path d="M186 246c14 12 34 12 48 0" stroke="#2c2420" stroke-width="5" fill="none" stroke-linecap="round"/>`),
  },
}

/* ---- 3. small business: a neighbourhood bakery */
const business = {
  name: 'Small business', does: 'A local shop or café: what you offer, your story, opening hours, where to find you and reviews.',
  title: 'Hearth & Crumb: a neighbourhood bakery in York', description: 'Sourdough, buns and good coffee, baked every morning on Gillygate, York. Open Tuesday to Sunday.',
  theme: { '--bg': '#fbf6ef', '--surface': '#ffffff', '--text': '#2b2118', '--muted': '#7a6a5a', '--accent': '#b5532f', '--accent-2': '#e9b44c', '--on-accent': '#ffffff', '--line': 'rgba(43, 33, 24, 0.12)', '--font-head': FONTS.classic, '--radius': '14px' },
  css: '',
  sections: [
    { id: 'top', name: 'Navigation', tag: 'header', html: `<nav class="wrap bar" aria-label="Main">
  <a class="logo" href="#top">Hearth <span>&amp;</span> Crumb</a>
  <a href="#menu">Menu</a>
  <a href="#visit">Visit</a>
  <a class="btn" href="tel:+441904000000">Call to order</a>
</nav>`, css: `#top { padding-block: 1.2rem; }
#top .bar { display: flex; align-items: center; gap: 1.4rem; }
#top a { color: var(--text); text-decoration: none; font-weight: 500; }
#top .logo { font: 700 1.35rem var(--font-head); margin-right: auto; }
#top .logo span { color: var(--accent); }
#top .btn { color: var(--on-accent); padding: 0.6em 1em; }
@media (max-width: 560px) { #top .bar > a:not(.logo):not(.btn) { display: none; } }` },
    { id: 'hero', name: 'Hero', html: `<div class="wrap split">
  <div>
    <h1>Bread worth getting up for</h1>
    <p class="lede">Slow sourdough, cardamom buns and proper coffee, baked every morning on Gillygate since 2016.</p>
    <a class="btn" href="#visit">Find us</a>
  </div>
  <img src="images/loaf.svg" alt="A round sourdough loaf with a golden crust" width="480" height="400">
</div>`, css: `#hero .split { display: grid; grid-template-columns: 1.1fr 1fr; gap: 3rem; align-items: center; }
#hero .lede { font-size: 1.2rem; color: var(--muted); max-width: 32rem; margin-bottom: 1.6rem; }
#hero img { width: 100%; }
@media (max-width: 760px) { #hero .split { grid-template-columns: 1fr; } }` },
    { id: 'menu', name: 'Menu', html: `<div class="wrap">
  <h2>Baked today</h2>
  <div class="grid">
    <article class="card"><h3>Country sourdough</h3><p class="muted">Two-day ferment, a dark crust and an open crumb.</p><p class="price">£4.80</p></article>
    <article class="card"><h3>Cardamom bun</h3><p class="muted">Swedish-style knots, rolled in sugar and spice.</p><p class="price">£3.20</p></article>
    <article class="card"><h3>Seeded rye</h3><p class="muted">Dense and nutty, with sunflower and pumpkin seeds.</p><p class="price">£5.20</p></article>
    <article class="card"><h3>Flat white</h3><p class="muted">Roasted by our friends at Harbour Coffee.</p><p class="price">£3.40</p></article>
  </div>
</div>`, css: `#menu .grid { --min: 14rem; }
#menu .card { display: flex; flex-direction: column; }
#menu .card p.muted { flex: 1; }
#menu .price { font: 700 1.3rem var(--font-head); color: var(--accent); margin: 0; }` },
    { id: 'story', name: 'Our story', html: `<div class="wrap narrow">
  <h2>Our story</h2>
  <p>Hearth &amp; Crumb started with one oven, one starter called Doris and a queue of neighbours who kept coming back.</p>
  <p>We still mix by hand, buy flour from a mill in North Yorkshire, and give what is left at closing to the food bank on Monkgate.</p>
</div>`, css: `#story { background: var(--surface); }
#story .narrow { max-width: 44rem; text-align: center; font-size: 1.15rem; }` },
    { id: 'visit', name: 'Visit', html: `<div class="wrap split">
  <div>
    <h2>Visit us</h2>
    <p>14 Gillygate, York YO31 7EQ</p>
    <table>
      <tr><th>Tuesday to Friday</th><td>7.30am to 3pm</td></tr>
      <tr><th>Saturday</th><td>8am to 4pm</td></tr>
      <tr><th>Sunday</th><td>9am to 1pm</td></tr>
      <tr><th>Monday</th><td>Closed</td></tr>
    </table>
  </div>
  <img src="images/map.svg" alt="A simple map showing the bakery near the Minster" width="480" height="340">
</div>`, css: `#visit .split { display: grid; grid-template-columns: 1fr 1fr; gap: 3rem; align-items: center; }
#visit table { border-collapse: collapse; width: 100%; max-width: 26rem; }
#visit th, #visit td { text-align: left; padding: 0.55rem 0; border-bottom: 1px solid var(--line); }
#visit th { font-weight: 500; }
#visit td { color: var(--muted); text-align: right; }
#visit img { width: 100%; border-radius: var(--radius); }
@media (max-width: 760px) { #visit .split { grid-template-columns: 1fr; } }` },
    { id: 'reviews', name: 'Reviews', html: `<div class="wrap">
  <h2>Kind words</h2>
  <div class="grid">
    <blockquote class="card">“The best sourdough in York, and I have tried them all.”<cite>Priya, Clifton</cite></blockquote>
    <blockquote class="card">“Saturday is not Saturday without a cardamom bun.”<cite>Tom, Bootham</cite></blockquote>
    <blockquote class="card">“Friendly, quick, and the coffee is excellent.”<cite>Helen, on Google</cite></blockquote>
  </div>
</div>`, css: `#reviews blockquote { margin: 0; font: 400 1.15rem/1.5 var(--font-head); }
#reviews cite { display: block; margin-top: 1rem; font: 500 0.9rem var(--font-body); font-style: normal; color: var(--muted); }` },
    { id: 'footer', name: 'Footer', tag: 'footer', html: `<div class="wrap"><p>© 2027 Hearth &amp; Crumb · 14 Gillygate, York · 01904 000000</p></div>`, css: `#footer { padding-block: 2rem; background: var(--text); color: var(--bg); font-size: 0.92rem; }
#footer p { margin: 0; }` },
  ],
  files: {
    'images/loaf.svg': svg(480, 400, `<ellipse cx="240" cy="330" rx="200" ry="30" fill="#ead9c4"/><path d="M60 280c0-120 80-190 180-190s180 70 180 190c0 30-80 50-180 50S60 310 60 280z" fill="#c9793f"/><path d="M60 280c0-120 80-190 180-190s180 70 180 190" fill="none" stroke="#9c5426" stroke-width="6"/><path d="M150 170c40 30 60 80 60 130M240 140c20 40 20 100 10 160M330 170c-40 30-50 80-50 130" stroke="#f3d3a6" stroke-width="10" stroke-linecap="round" fill="none"/>`),
    'images/map.svg': svg(480, 340, `<rect width="480" height="340" fill="#efe5d6"/><path d="M0 220C120 200 200 260 480 210" stroke="#a9c7d8" stroke-width="26" fill="none"/><path d="M60 0v340M0 90h480M300 0l-60 340" stroke="#fff" stroke-width="12"/><rect x="330" y="40" width="90" height="60" rx="6" fill="#d8c8b0"/><text x="338" y="76" font-family="Georgia" font-size="14" fill="#7a6a5a">Minster</text><circle cx="262" cy="120" r="16" fill="#b5532f"/><circle cx="262" cy="120" r="6" fill="#fff"/>`),
  },
}

/* ---- 4. event: a one-day conference */
const event = {
  name: 'Event', does: 'A conference, gig or meet-up: the date and place, the schedule, the speakers and tickets.',
  title: 'Render North 2027: a day for digital makers, Leeds', description: 'Talks, workshops and good company for people who make things on screens. 14 May 2027 at Leeds Corn Exchange.',
  theme: { '--bg': '#100a1c', '--surface': '#1b1230', '--text': '#f4efff', '--muted': '#b1a6cc', '--accent': '#c77dff', '--accent-2': '#5ef2c6', '--on-accent': '#12081f', '--line': 'rgba(199, 125, 255, 0.18)', '--font-head': FONTS.geometric },
  css: '',
  sections: [
    { id: 'hero', name: 'Hero', html: `<div class="wrap">
  <p class="eyebrow">14 May 2027 · Leeds Corn Exchange</p>
  <h1>Render North</h1>
  <p class="lede">A day of talks, workshops and good company for people who make things on screens.</p>
  <div class="actions"><a class="btn" href="#tickets">Get tickets</a><a class="btn ghost" href="#schedule">See the day</a></div>
</div>`, css: `#hero { padding-block: clamp(5rem, 12vw, 9rem); background: radial-gradient(80% 90% at 85% 10%, color-mix(in srgb, var(--accent) 40%, transparent), transparent), radial-gradient(60% 70% at 0% 100%, color-mix(in srgb, var(--accent-2) 22%, transparent), transparent); }
#hero h1 { font-size: clamp(3.2rem, 10vw, 7rem); text-transform: uppercase; letter-spacing: 0.01em; }
#hero .lede { font-size: 1.25rem; color: var(--muted); max-width: 34rem; }
#hero .actions { display: flex; gap: 0.75rem; flex-wrap: wrap; margin-top: 2rem; }` },
    { id: 'numbers', name: 'In numbers', html: `<div class="wrap grid">
  <div><b>24</b><span>talks</span></div>
  <div><b>8</b><span>workshops</span></div>
  <div><b>600</b><span>makers</span></div>
  <div><b>1</b><span>very long lunch</span></div>
</div>`, css: `#numbers { padding-block: 2.5rem; border-block: 1px solid var(--line); }
#numbers .grid { --min: 9rem; text-align: center; }
#numbers b { display: block; font: 700 2.8rem/1 var(--font-head); color: var(--accent-2); }
#numbers span { color: var(--muted); }` },
    { id: 'schedule', name: 'Schedule', html: `<div class="wrap narrow">
  <h2>The day</h2>
  <ol>
    <li><time>9.00</time><div><h3>Doors and coffee</h3><p>Badges, pastries and the first hello.</p></div></li>
    <li><time>9.45</time><div><h3>Opening talk: making for people</h3><p>Why the best work starts with someone, not something.</p></div></li>
    <li><time>11.00</time><div><h3>Workshops</h3><p>Motion, type, sound and small games, in four rooms.</p></div></li>
    <li><time>13.00</time><div><h3>Lunch in the market</h3><p>Street food from Kirkgate, on us.</p></div></li>
    <li><time>14.30</time><div><h3>Afternoon talks</h3><p>Twelve short talks, ten minutes each, no slides over forty.</p></div></li>
    <li><time>18.00</time><div><h3>Social</h3><p>Music, a quiz and a very silly prize.</p></div></li>
  </ol>
</div>`, css: `#schedule .narrow { max-width: 48rem; }
#schedule ol { list-style: none; padding: 0; margin: 2rem 0 0; }
#schedule li { display: grid; grid-template-columns: 5rem 1fr; gap: 1.2rem; padding: 1.2rem 0; border-bottom: 1px solid var(--line); }
#schedule time { font: 700 1.1rem var(--font-head); color: var(--accent); }
#schedule h3 { margin-bottom: 0.25rem; }
#schedule p { margin: 0; color: var(--muted); }` },
    { id: 'speakers', name: 'Speakers', html: `<div class="wrap">
  <h2>Speakers</h2>
  <div class="grid">
    <article class="card"><span class="face" style="--h: 280">AK</span><h3>Amira Khan</h3><p class="muted">Motion designer, BBC</p></article>
    <article class="card"><span class="face" style="--h: 160">JO</span><h3>Joe Okoro</h3><p class="muted">Indie game maker</p></article>
    <article class="card"><span class="face" style="--h: 20">SL</span><h3>Sophie Lund</h3><p class="muted">Type designer</p></article>
    <article class="card"><span class="face" style="--h: 210">RB</span><h3>Rhys Bevan</h3><p class="muted">Sound and music for apps</p></article>
  </div>
</div>`, css: `#speakers .grid { --min: 13rem; }
#speakers .card { text-align: center; }
#speakers .face { display: grid; place-items: center; width: 5.5rem; height: 5.5rem; margin: 0 auto 1rem; border-radius: 50%; font: 700 1.6rem var(--font-head); color: #fff; background: linear-gradient(135deg, hsl(var(--h) 70% 58%), hsl(calc(var(--h) + 50) 70% 40%)); }
#speakers h3 { margin-bottom: 0.2rem; }
#speakers p { margin: 0; }` },
    { id: 'tickets', name: 'Tickets', html: `<div class="wrap">
  <h2>Tickets</h2>
  <div class="grid">
    <article class="card"><h3>Day ticket</h3><p class="price">£89</p><p class="muted">Talks, workshops, lunch and the social.</p><a class="btn" href="#tickets">Book a place</a></article>
    <article class="card"><h3>Student</h3><p class="price">£25</p><p class="muted">Everything, with a valid student card.</p><a class="btn ghost" href="#tickets">Book a place</a></article>
  </div>
</div>`, css: `#tickets .grid { --min: 18rem; max-width: 50rem; }
#tickets .price { font: 700 2.4rem/1 var(--font-head); margin: 0.4rem 0 0.8rem; }` },
    { id: 'footer', name: 'Footer', tag: 'footer', html: `<div class="wrap"><p>Render North · Leeds Corn Exchange, Call Lane, LS1 7BR · hello@rendernorth.uk</p></div>`, css: `#footer { padding-block: 2rem; color: var(--muted); border-top: 1px solid var(--line); font-size: 0.92rem; }
#footer p { margin: 0; }` },
  ],
  files: {},
}

/* ---- 5. link in bio: one column of links */
const links = {
  name: 'Link in bio', does: 'One page with your picture, a few words and the links people need, like a link-in-bio page.',
  title: 'Ada Okafor: photographer', description: 'Photographs of people and places. Prints, workshops and bookings.',
  theme: { '--bg': '#0f1115', '--surface': '#1a1d24', '--text': '#f5f5f7', '--muted': '#a1a5b0', '--accent': '#ff8a65', '--accent-2': '#ffd166', '--on-accent': '#1a0f0a', '--line': 'rgba(255, 255, 255, 0.1)', '--font-head': FONTS.rounded, '--radius': '18px', '--max': '30rem', '--space': '1.6rem' },
  css: `body { background: radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--accent) 26%, var(--bg)), var(--bg) 60%) fixed; }`,
  sections: [
    { id: 'me', name: 'Profile', html: `<div class="wrap">
  <img class="face" src="images/avatar.svg" alt="Ada, smiling, with a camera" width="120" height="120">
  <h1>Ada Okafor</h1>
  <p class="muted">Photographs of people and places, from Glasgow.</p>
</div>`, css: `#me { padding-top: 4rem; text-align: center; }
#me .face { width: 7.5rem; height: 7.5rem; margin: 0 auto 1.2rem; border-radius: 50%; box-shadow: 0 0 0 4px var(--bg), 0 0 0 6px var(--accent); }
#me h1 { font-size: 2rem; margin-bottom: 0.3rem; }` },
    { id: 'links', name: 'Links', html: `<div class="wrap">
  <ul>
    <li><a href="#links">Book a portrait session</a></li>
    <li><a href="#links">Prints shop</a></li>
    <li><a href="#links">Street photography workshop, June</a></li>
    <li><a href="#links">My latest zine: Tenements</a></li>
    <li><a href="mailto:hello@adaokafor.com">Email me</a></li>
  </ul>
</div>`, css: `#links ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.8rem; }
#links a { display: block; padding: 1rem 1.2rem; text-align: center; border-radius: var(--radius); background: var(--surface); border: 1px solid var(--line); color: var(--text); text-decoration: none; font-weight: 600; transition: transform 0.15s, border-color 0.15s; }
#links a:hover { transform: translateY(-2px); border-color: var(--accent); }
#links li:first-child a { background: var(--accent); color: var(--on-accent); border-color: transparent; }` },
    { id: 'footer', name: 'Footer', tag: 'footer', html: `<div class="wrap"><p>Instagram · Flickr · © 2027 Ada Okafor</p></div>`, css: `#footer { text-align: center; color: var(--muted); font-size: 0.85rem; padding-bottom: 3rem; }
#footer p { margin: 0; }` },
  ],
  files: {
    'images/avatar.svg': svg(120, 120, `<defs><linearGradient id="a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8a65"/><stop offset="1" stop-color="#ffd166"/></linearGradient></defs><rect width="120" height="120" fill="url(#a)"/><circle cx="60" cy="50" r="22" fill="#5a3a2a"/><path d="M38 46c0-24 44-26 44 0-6-10-38-10-44 0z" fill="#1d1410"/><path d="M18 120c6-30 78-30 84 0z" fill="#1a1d24"/><rect x="44" y="84" width="32" height="20" rx="4" fill="#0f1115"/><circle cx="60" cy="94" r="6" fill="#a1a5b0"/>`),
  },
}

export const TEMPLATES = { landing, portfolio, business, event, links }
