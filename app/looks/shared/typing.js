// Typing helpers for the whole-desktop edition, standing in for Windows' own: Win+. or Win+; (emoji, symbols, kaomoji), Win+V (clipboard
// history) and Win+H (voice typing). Explorer starts Windows' panels for those, so with no Explorer the keys do nothing (tests\sandbox\checks\
// inputs.ps1); the shell core sends them here instead (Keys.cs: {ev:'keys', action: emoji|clipboard|dictate, target, caret?}).
//   The panel (#type3d): one piece of the bar's glass with four tabs, Emoji, Symbols, Kaomoji and Clipboard, a search line that is always
//   ready to type in, and what you pick typed into the app you were in (the shell core gives it the keyboard back and types it: Typing.cs).
//   It opens by the text cursor when the app says where that is, else above the bar. Emoji: recently used first, groups to jump to, a skin
//   tone kept with your settings (prefs.emojiTone, prefs.recentEmoji). Clipboard: what you copied (ClipHistory.cs: text, pictures, files),
//   newest first; pick one to paste it, pin what you want to keep, remove one, or clear all but the pinned. Arrow keys move, Enter picks,
//   Tab changes tab, Delete removes a clipboard item, Escape closes. With Windows' clipboard history switched off it says so, with a button.
//   Voice typing (#dict3d): a small pill above the bar while Tiffany types what you say into the app you were in (live.mjs dictation: no
//   wake word; "press enter" makes a new line, "stop typing", Win+H again or Stop ends it, as does a minute of quiet). Her ears start for
//   it if they were off, and go off again after.
// It lives on the bar's own window when the bar has one (barwin.js: in front of apps; the panel takes the keyboard, the pill does not), else on
// the main screen. Nothing here shows in the Alongside edition: it waits for the host's {t:'shell'}.
// Motion: the panel rises from where it opens on a spring and lands (a hint of squash), its tabs, search line and contents following one
// after another; the tab light stretches as it runs to the next tab (its front edge first, the back one catching up) and a new tab's
// contents slide in from that side; the selection is a piece of glass with mass that stretches along the way it moves; an emoji lifts
// under the pointer, dips when pressed (the ones round it are nudged aside and spring back) and squashes then shoots up as it is sent;
// clipboard cards glide into their new places (known by their key, so only new ones rise in), a removed one is thrown off and the rest
// close up, a pin drops in and its card gives under it; a soft light follows the hand over a card. Voice typing's pill lands with a
// little squash, grows and shrinks with what it says on a spring, and its microphone glows once for each thing heard. Refinement pass 4.
// Nothing runs while nothing changes. Less motion: things are just there.
import { el, host, on, emit, ico, rest } from './link.js' /* rest: where the bar stands in its place, even while it is hidden (bar3d.js) */
import { calm, feel, flip, placesBy, Spring, loop, go, press } from './motion.js'
import { glassLayer } from './glassart.js' /* ink blooming inside their clear glass */

const TONES = ['', '\u{1F3FB}', '\u{1F3FC}', '\u{1F3FD}', '\u{1F3FE}', '\u{1F3FF}'], TONE_NAMES = ['No skin tone', 'Light skin tone', 'Medium-light skin tone', 'Medium skin tone', 'Medium-dark skin tone', 'Dark skin tone']
const GROUP_ICONS = { Smileys: '😀', People: '👋', 'Animals and nature': '🐻', 'Food and drink': '🍔', 'Travel and places': '✈️', Activities: '⚽', Objects: '💡', Symbols: '❤️', Flags: '🏁' }
// symbols Windows' panel has, each with the words to find it by
const SYMBOLS = [
  ['Punctuation', '– en dash|— em dash|… ellipsis dots|« quote angle left|» quote angle right|‘ quote single left|’ quote single right apostrophe|“ quote double left|” quote double right|¡ exclamation inverted|¿ question inverted|§ section|¶ paragraph pilcrow|† dagger|‡ double dagger|• bullet|· middle dot|′ prime minute|″ double prime second|‰ per mille|№ number numero|※ reference mark'],
  ['Currency', '€ euro|£ pound sterling|¥ yen yuan|¢ cent|₹ rupee|₽ rouble ruble|₩ won|₪ shekel|₺ lira|₦ naira|₱ peso|₫ dong|₴ hryvnia|₿ bitcoin|$ dollar|¤ currency'],
  ['Maths', '± plus minus|× times multiply|÷ divide|≠ not equal|≈ about approximately|≤ less or equal|≥ greater or equal|∞ infinity|√ square root|∑ sum sigma|∏ product|∫ integral|∂ partial|∆ delta increment|∇ nabla|∈ element of|∉ not element|∩ intersection|∪ union|⊂ subset|⊃ superset|∅ empty set|∀ for all|∃ exists|¬ not|∧ and|∨ or|⊕ xor circled plus|° degree|µ micro|π pi|¹ superscript one|² squared superscript two|³ cubed superscript three|¼ quarter|½ half|¾ three quarters|⅓ third|⅔ two thirds|‱ per ten thousand'],
  ['Arrows', '← arrow left|↑ arrow up|→ arrow right|↓ arrow down|↔ arrow left right|↕ arrow up down|⇐ double arrow left|⇒ double arrow right implies|⇔ double arrow both iff|↖ arrow up left|↗ arrow up right|↘ arrow down right|↙ arrow down left|↩ arrow return|↪ arrow hook|⟶ long arrow right|⟵ long arrow left|➜ heavy arrow right|⤴ arrow curve up|⤵ arrow curve down|↺ anticlockwise|↻ clockwise'],
  ['Letters', 'á a acute|à a grave|â a circumflex|ä a umlaut|ã a tilde|å a ring|æ ae|ç c cedilla|é e acute|è e grave|ê e circumflex|ë e umlaut|í i acute|ì i grave|î i circumflex|ï i umlaut|ñ n tilde|ó o acute|ò o grave|ô o circumflex|ö o umlaut|õ o tilde|ø o slash|œ oe|ß sharp s eszett|ú u acute|ù u grave|û u circumflex|ü u umlaut|ý y acute|ÿ y umlaut|ð eth|þ thorn|ł l stroke|ś s acute|ž z caron|č c caron|š s caron|ğ g breve|ı dotless i'],
  ['Greek', 'α alpha|β beta|γ gamma|δ delta|ε epsilon|ζ zeta|η eta|θ theta|ι iota|κ kappa|λ lambda|μ mu|ν nu|ξ xi|ο omicron|ρ rho|σ sigma|τ tau|υ upsilon|φ phi|χ chi|ψ psi|ω omega|Γ capital gamma|Δ capital delta|Θ capital theta|Λ capital lambda|Ξ capital xi|Π capital pi|Σ capital sigma|Φ capital phi|Ψ capital psi|Ω capital omega ohm'],
  ['Shapes and signs', '© copyright|® registered|™ trade mark|℗ sound recording|℠ service mark|✓ tick check|✗ cross|★ star black|☆ star white|■ square black|□ square white|▪ small square|● circle black|○ circle white|◆ diamond black|◇ diamond white|▲ triangle up|▼ triangle down|◀ triangle left|▶ triangle right|♠ spade|♣ club|♥ heart|♦ diamond suit|♪ note music|♫ notes music|☀ sun|☁ cloud|☂ umbrella|☎ phone telephone|✉ envelope mail|✂ scissors|⌘ command|⌥ option|⇧ shift|⌫ backspace|⏎ return enter|⚠ warning|☐ ballot box|☑ ballot box checked'],
].map(([name, list]) => ({ name, list: list.split('|').map(s => { const i = s.indexOf(' '); return { e: s.slice(0, i), name: s.slice(i + 1) } }) }))
const KAOMOJI = [['Happy', '(◕‿◕)|happy smile|(^_^)|happy|(^▽^)|laugh|ヽ(•‿•)ノ|yay cheer|(*^‿^*)|blush shy|(✿◠‿◠)|flower happy|(ノ◕ヮ◕)ノ*:・ﾟ✧|sparkle magic|(•‿•)|smile|＼(^o^)／|joy'],
  ['Love', '(づ｡◕‿‿◕｡)づ|hug|(♥ω♥*)|love heart eyes|(´∀｀)♡|love|( ˘ ³˘)♥|kiss'],
  ['Sad and cross', '(｡•́︿•̀｡)|sad|(T_T)|cry|ಥ_ಥ|crying tears|(>_<)|frustrated|(ಠ_ಠ)|disapproval look|(╯°□°)╯︵ ┻━┻|table flip angry|┬─┬ノ( º _ ºノ)|table back calm|(ง\'̀-\'́)ง|fight'],
  ['Others', '¯\\_(ツ)_/¯|shrug|( ͡° ͜ʖ ͡°)|lenny face|ʕ•ᴥ•ʔ|bear|(ᵔᴥᵔ)|cute bear|(⊙_⊙)|shocked surprised|(¬‿¬)|smirk|(⌐■_■)|cool sunglasses deal with it|(☞ﾟヮﾟ)☞|you point|☜(ﾟヮﾟ☜)|me point|✌(◕‿-)✌|peace wink|(っ˘ڡ˘ς)|yummy food|(￣ω￣)|smug|༼ つ ◕_◕ ༽つ|give gimme|(－_－) zzZ|sleep tired']]
  .map(([name, s]) => { const p = s.split('|'), list = []; for (let i = 0; i < p.length; i += 2) list.push({ e: p[i], name: p[i + 1] }); return { name, list } })
const TABS = [['emoji', 'Emoji'], ['symbols', 'Symbols'], ['kaomoji', 'Kaomoji'], ['clip', 'Clipboard']]
const G = { find: ['M7 2.6a4.4 4.4 0 1 1 0 8.8 4.4 4.4 0 0 1 0-8.8z', 'M10.3 10.3L13.6 13.6'], pin: ['M6 2.5h4M8 2.5v4.2M5 6.7h6l-1 3H6z', 'M8 9.7V14'], x: ['M4.5 4.5l7 7M11.5 4.5l-7 7'], mic: ['M8 2.2a2 2 0 0 1 2 2v3.6a2 2 0 0 1-4 0V4.2a2 2 0 0 1 2-2z', 'M4.4 7.6a3.6 3.6 0 0 0 7.2 0M8 11.2v2.6'], files: ['M2 4.6c0-.6.4-1 1-1h3.2l1.5 1.6H13c.6 0 1 .4 1 1v5.9c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1z'] }
const words = s => s.toLowerCase().split(/[\s,]+/).filter(Boolean)
/* a light moving from [a0, a1] to [b0, b1] (its two ends, px) the way a stretchy thing with mass does: the end in front is on a quick spring,
   the one behind on a slower one, so it stretches as it sets off and gathers up as it lands, a hair past its place. Keyframes, a frame
   every 1/60 s, for element.animate (linear between them): the graphics card plays it and it ends by itself */
const stretches = new Map()
function stretchWay(a0, a1, b0, b1) {
  const key = [a0, a1, b0, b1].join(); let r = stretches.get(key); if (r) return r
  const right = b0 > a0, fast = [760, 44], slow = [330, 29], s = [{ x: 0, v: 0, k: right ? slow : fast }, { x: 0, v: 0, k: right ? fast : slow }], frames = [], dt = 1 / 240
  for (let i = 0, t = 0; t < 1.5; i++, t += dt) {
    if (i % 4 === 0) { const l = a0 + (b0 - a0) * s[0].x, w = Math.max(2, a1 + (b1 - a1) * s[1].x - l); frames.push({ transform: `translateX(${l.toFixed(1)}px)`, width: w.toFixed(1) + 'px' }); if (t > .05 && s.every(q => Math.abs(1 - q.x) < .002 && Math.abs(q.v) < .02)) break }
    for (const q of s) { q.v += (q.k[0] * (1 - q.x) - q.k[1] * q.v) * dt; q.x += q.v * dt }
  }
  frames[frames.length - 1] = { transform: `translateX(${b0}px)`, width: (b1 - b0) + 'px' }
  r = { frames, duration: Math.round((frames.length - 1) / 60 * 1000) }; if (stretches.size > 40) stretches.clear(); stretches.set(key, r); return r
}

export function typing({ S, engine, toast = () => {} }) {
  let cache = null, uid = 0, shell = false, made = false, seq = 0, open = null, tab = 'emoji', target = 0, caret = null, data = null, sel = -1, items = [], clip = { on: true, items: [] }
  const waiting = new Map()
  const ask = (what, o = {}) => new Promise(ok => { const id = 'typing:' + ++seq; waiting.set(id, ok); host({ t: 'shell.do', id, do: what, ...o }); setTimeout(() => { if (waiting.delete(id)) ok({ ok: false, error: 'The desktop\'s shell did not answer.' }) }, 8000) })
  on('shell.re', m => { const f = waiting.get(m.id); if (f) { waiting.delete(m.id); f(m) } })
  on('shell', m => { if (S.screen || m.barwin && !S.barwin) return; /* with the bar on its own window, that page shows these (barwin.js) */ shell = true; if (!made) { made = true; document.head.append(el('link', { rel: 'stylesheet', href: new URL('./typing.css', import.meta.url).href })); setTimeout(load, 2500) } })
  on('shell.ev', m => {
    if (!shell || S.screen) return; const d = m.data ?? {}
    if (m.ev === 'keys' && (d.action === 'emoji' || d.action === 'clipboard')) { const want = d.action === 'emoji' ? (tab === 'clip' ? 'emoji' : tab) : 'clip'; if (open && tab === want) close(); else show(want, d.target, d.caret) }
    else if (m.ev === 'keys' && d.action === 'dictate') dictate(d.target)
    else if (m.ev === 'clip.changed' && open && tab === 'clip') clipLoad()
  })

  // ---- the panel
  const find = el('input', { id: 'tfind', type: 'search', placeholder: 'Search emoji', 'aria-label': 'Search', autocomplete: 'off', spellcheck: false })
  const toneBtn = el('button', { class: 'tytone', type: 'button', 'aria-haspopup': 'true', title: 'Skin tone', 'aria-label': 'Skin tone', onclick: () => tones() })
  const tabs = el('div', { class: 'tytabs', role: 'tablist' }, el('i', { class: 'tyline', 'aria-hidden': 'true' }), TABS.map(([k, n]) => el('button', { class: 'tytab', type: 'button', role: 'tab', 'data-tab': k, 'aria-selected': 'false', onclick: () => to(k) }, n)))
  const body = el('div', { class: 'tybody', role: 'listbox', tabindex: '-1' })
  const foot = el('div', { class: 'tyfoot' })
  const pane = el('div', { id: 'type3d', class: 'typane', role: 'dialog', 'aria-label': 'Emoji and clipboard', hidden: true },
    tabs, el('label', { class: 'tysearch' }, ico(...G.find), find, toneBtn), body, foot)
  glassLayer(pane, 'ink', { radius: 20 }) /* the glass (glassart.js): clear, a slight tint, drops of ink blooming in it; painted while it is drawn unseen (tywarm), before it first opens */
  const tysel = el('i', { class: 'tysel', 'aria-hidden': 'true' }), glide = new Spring([0, 0, 0, 0], 620, 44); let selOn = false
  const glider = loop(dt => { const busy = glide.step(dt); paintSel(); return busy })
  /* the glass has mass: moving fast it stretches along the way it goes and thins across it (a little), and lands back to its shape */
  const paintSel = () => { const [x, y, w, h] = glide.x, [vx, vy] = glide.v, sx = Math.min(.1, Math.abs(vx) / 16000), sy = Math.min(.1, Math.abs(vy) / 16000); tysel.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)` + (sx + sy > .004 ? ` scale(${(1 + sx - sy * .5).toFixed(3)},${(1 + sy - sx * .5).toFixed(3)})` : ''); tysel.style.width = w.toFixed(1) + 'px'; tysel.style.height = h.toFixed(1) + 'px' }

  const prefs = () => S.prefs ?? {}
  const tone = () => Math.max(0, Math.min(5, prefs().emojiTone | 0))
  const withTone = (e, t = tone()) => { if (!t) return e; const c = [...e]; return c[0] + TONES[t] + c.slice(c[1] === '\uFE0F' ? 2 : 1).join('') }
  const appName = () => { const a = window.__bar3d?.apps?.()?.apps?.find(x => +x.hwnd === +target); return a?.name || a?.title || '' }

  // the emoji list (emoji-data.js, 92 KB): read once, a moment after the desktop starts, so the first Win+. is as quick as the next
  let loading = null
  const load = () => loading ??= import('./emoji-data.js').then(m => { data = m.GROUPS.map(g => ({ name: g.name, list: g.list.split('\n').map(l => { const [e, name, kw, tn] = l.split('|'); return { e, name, kw, tone: tn === '1' } }) })); warm() }, e => { data = []; toast('The emoji could not be loaded: ' + e.message) })
  /* the emoji tab made and drawn once, unseen (clear, out of the bar's zone, for three frames), so the first Win+. needn't wait for it */
  function warm() {
    if (open || !shell || !data?.length) return; if (!pane.isConnected) document.body.append(pane)
    const was = tab; tab = 'emoji'; find.value = ''; pane.classList.add('tywarm'); pane.hidden = false; paint(true)
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => { pane.classList.remove('tywarm'); if (!open) { pane.hidden = true; tab = was } })))
  }
  async function show(which, t, c) {
    if (!shell) return
    target = +t || 0; caret = c ?? null
    if (!pane.isConnected) document.body.append(pane)
    if (which === 'emoji' && !data) await load()
    const first = !open; open = true; tab = which; find.value = ''; pane.classList.remove('tywarm')
    pane.hidden = false; paint(true); place(); if (first) rise()
    find.focus({ preventScroll: true }); emit({ t: 'typing.open', tab })
    if (tab === 'clip') clipLoad()
  }
  function close(why) {
    if (!open) return; open = null; pane.hidden = true; toneMenu?.remove(); toneMenu = null; glider.stop(); selOn = false
    if (pane.contains(document.activeElement)) document.activeElement.blur()
    if (data && (!cache || cache.tone !== tone())) setTimeout(warm, 250) /* not made yet (it was open when they would have been), or a new skin tone: now, not on the next Win+. */
    emit({ t: 'typing.closed', why })
  }
  /* it rises from where it opens, lands with a hint of squash (wider for a moment, as a thing set down), and what is in it follows: the
     tabs, then the search line, then the first of its contents, each a moment after the one before */
  function rise() {
    if (calm()) return; const up = pane.classList.contains('tydown') ? -16 : 16
    go(pane, [{ opacity: 0, transform: `translateY(${up}px) scale(.955,.93)` }, { opacity: 1, transform: 'none' }], 'land', { v0: 1.5 })
    const parts = [tabs, pane.querySelector('.tysearch'), ...[...body.children].filter(n => n !== tysel && n.offsetHeight < 700).slice(0, 3)] /* not the long grid of every emoji: it would be one huge moving picture */
    parts.forEach((n, i) => go(n, [{ opacity: 0, transform: `translateY(${up * .5}px)` }, { opacity: 1, transform: 'none' }], 'pane', { delay: 30 + i * 26, fill: 'backwards' }))
  }
  // by the text cursor when the core knew where it was (screen pixels), else above the bar in the middle
  function place() {
    const w = pane.offsetWidth, h = pane.offsetHeight, dpr = devicePixelRatio || 1, A = rest(document.getElementById('ask')), K = rest(document.getElementById('shelf3d'))
    const low = !A?.height || A.top > innerHeight / 2, top = Math.min(A?.height ? A.top : innerHeight - 40, K?.height ? K.top - 31 /* the keys' lift */ : Infinity) - 16 /* where the bar and its keys begin */
    let x, y, down = false
    if (caret && caret.x >= 0 && caret.y >= 0 && caret.x / dpr < innerWidth && caret.y / dpr < innerHeight) {
      const cx = caret.x / dpr, cy = caret.y / dpr, ch = (caret.h || 18) / dpr; x = cx - 28; y = cy + ch + 10; down = true
      if (y + h > innerHeight - 12 || (low && y + h > top)) { y = cy - h - 10; down = false }
    } else if (low) { x = (innerWidth - w) / 2; y = top - h }
    else { x = (innerWidth - w) / 2; y = A.bottom + 14; down = true } /* a look with the bar at the top (Day): below it */
    pane.style.left = Math.round(Math.max(12, Math.min(innerWidth - w - 12, x))) + 'px'; pane.style.top = Math.round(Math.max(12, Math.min(innerHeight - h - 12, y))) + 'px'
    pane.classList.toggle('tydown', down)
  }
  function to(k) {
    if (tab === k) return; const side = Math.sign(TABS.findIndex(([x]) => x === k) - TABS.findIndex(([x]) => x === tab))
    tab = k; find.value = ''; paint(true); emit({ t: 'typing.tab', tab }); if (k === 'clip') clipLoad(); find.focus({ preventScroll: true })
    /* the new tab's contents come in from its side, carried a little past and settling; the old ones are simply gone */
    for (const a of body.getAnimations()) if (a.id === 'ty:turn') a.cancel()
    go(body, [{ opacity: .2, translate: `${side * 22}px 0` }, { opacity: 1, translate: '0 0' }], 'pane', { v0: 1, id: 'ty:turn' })
  }
  function line() {
    const b = tabs.querySelector(`[data-tab="${tab}"]`), L = tabs.querySelector('.tyline'); for (const x of tabs.querySelectorAll('.tytab')) x.setAttribute('aria-selected', String(x === b))
    if (!b) return; const to = [b.offsetLeft + 10, b.offsetWidth - 20], was = L.dataset.at ? L.dataset.at.split(',').map(Number) : null
    L.style.transform = `translateX(${to[0]}px)`; L.style.width = to[1] + 'px'; L.dataset.at = to.join(',')
    if (was && !calm() && (was[0] !== to[0] || was[1] !== to[1])) { /* its front edge runs ahead and the back one catches up: stretched by the way it goes, then the right length */
      for (const a of L.getAnimations()) a.cancel()
      const f = stretchWay(was[0], was[0] + was[1], to[0], to[0] + to[1]); L.animate(f.frames, { duration: f.duration, easing: 'linear' })
      L.animate([{ boxShadow: `0 0 18px color-mix(in srgb,var(--tq) 95%,transparent),0 0 2px #fff inset` }, {}], { duration: 420, easing: 'ease-out' }) /* and it glows brighter as it lands */
    }
  }

  // what the body shows: a grid of characters (emoji, symbols, kaomoji) or the clipboard's cards; items: what Enter and the arrows reach
  function paint(jump) {
    find.placeholder = { emoji: 'Search emoji', symbols: 'Search symbols', kaomoji: 'Search kaomoji', clip: 'Search what you copied' }[tab]
    toneBtn.hidden = tab !== 'emoji'; toneBtn.textContent = withTone('✋'); pane.dataset.tab = tab; line()
    const q = words(find.value), was = tab === 'clip' && !jump ? placesBy(body.querySelectorAll('.tycard'), n => n.dataset.key) : null
    items = []; const out = []
    if (tab === 'clip') out.push(...clipCards(q))
    else {
      const groups = tab === 'emoji' ? data ?? [] : tab === 'symbols' ? SYMBOLS : KAOMOJI, big = tab === 'kaomoji'
      const hit = x => q.every(w => x.name.includes(w) || (x.kw && x.kw.split(',').some(k => k.startsWith(w))) || x.e === find.value.trim())
      if (!q.length && tab === 'emoji') {
        const recent = (prefs().recentEmoji ?? []).slice(0, 16)
        out.push(el('div', { class: 'tyjump', role: 'group', 'aria-label': 'Groups' }, groups.map((g, i) => el('button', { type: 'button', class: 'tyj', title: g.name, 'aria-label': g.name, onclick: () => body.querySelector(`[data-g="${i}"]`)?.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }) }, GROUP_ICONS[g.name] ?? g.list[0]?.e))))
        if (recent.length) out.push(el('div', { class: 'tyhead' }, 'Recently used'), grid(recent.map(e => ({ e, name: 'recent', recent: true })), false))
      }
      let n = 0
      if (!q.length && tab === 'emoji') { /* every emoji: made once and kept (until the tone changes), so opening never makes 1,900 buttons again */
        if (!cache || cache.tone !== tone() || cache.data !== data) { const keep = items; items = []; const nodes = []; groups.forEach((g, i) => nodes.push(el('div', { class: 'tyhead', 'data-g': i }, g.name), grid(g.list, false))); cache = { tone: tone(), data, nodes, items }; items = keep }
        out.push(...cache.nodes); items.push(...cache.items); n = cache.items.length
      } else groups.forEach((g, i) => { const l = q.length ? g.list.filter(hit) : g.list; if (!l.length) return; n += l.length; out.push(el('div', { class: 'tyhead', 'data-g': i }, g.name), grid(l, big)) })
      if (q.length && !n) out.push(el('div', { class: 'tynone' }, el('b', {}, 'Nothing called “' + find.value.trim() + '”'), el('p', {}, 'Try another word, or another tab.'), el('div', { class: 'tychoices' }, TABS.filter(([k]) => k !== tab).map(([k, name]) => el('button', { class: 'btn', type: 'button', onclick: () => { const v = find.value; to(k); find.value = v; paint(true) } }, name)))))
    }
    body.replaceChildren(tysel, ...out); body.scrollTop = 0; sel = items.length && (q.length || tab === 'clip') ? 0 : -1; mark(true)
    if (was) flip(was, body.querySelectorAll('.tycard'), { limit: body.getBoundingClientRect().bottom, stagger: 12, rise: 8, key: n => n.dataset.key }) /* by their keys: the ones still there glide to their new places, only new ones rise in */
    foot.replaceChildren(el('span', { class: 'tycut' }, tab === 'clip' && !clip.on ? 'Esc closes' : [tab === 'clip' ? 'Enter pastes it' : 'Enter types it', appName() ? ' into ' + appName() : '', ' · Esc closes'].join('')),
      ...(tab === 'clip' && clip.on && clip.items.some(x => !x.pinned) ? [el('button', { class: 'btn small', type: 'button', 'data-k': 'clear', onclick: () => clearAll() }, 'Clear all')] : []))
  }
  function grid(list, big) {
    return el('div', { class: 'tygrid' + (big ? ' tykao' : ''), role: 'group' }, list.map(x => {
      const shown = tab === 'emoji' && x.tone ? withTone(x.e) : x.e
      const b = el('button', { class: 'tych', type: 'button', role: 'option', id: 'tych' + ++uid, title: x.recent ? '' : x.name, 'aria-label': x.recent ? shown : x.name, onclick: () => send(shown, b), onpointerenter: () => { sel = items.findIndex(y => y.n === b); mark() } }, shown)
      items.push({ n: b, go: () => send(shown, b) }); return b
    }))
  }
  function mark(jump) {
    for (const x of body.querySelectorAll('.on')) x.classList.remove('on')
    const it = items[sel]; tysel.classList.toggle('on', !!it)
    if (!it) { selOn = false; glider.stop(); find.removeAttribute('aria-activedescendant'); return }
    it.n.classList.add('on'); find.setAttribute('aria-activedescendant', it.n.id); it.n.scrollIntoView?.({ block: 'nearest' })
    const r = it.n.getBoundingClientRect(), o = body.getBoundingClientRect(), to = [r.left - o.left + body.scrollLeft, r.top - o.top + body.scrollTop, r.width, r.height], at = jump || !selOn || calm(); selOn = true
    glide.set(to, at); if (at) { glider.stop(); paintSel() } else glider.go()
  }
  // the arrows in a grid go by rows: as many as fit across
  const across = () => { const it = items[sel]; if (!it) return 1; const g = it.n.parentElement; return Math.max(1, getComputedStyle(g).gridTemplateColumns.split(' ').length) }
  find.addEventListener('input', () => paint(true))
  pane.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (toneMenu) { toneMenu.remove(); toneMenu = null; return } close('escape'); return }
    if (e.key === 'Tab') { e.preventDefault(); const i = TABS.findIndex(([k]) => k === tab); to(TABS[(i + (e.shiftKey ? TABS.length - 1 : 1)) % TABS.length][0]); return }
    const card = tab === 'clip', d = e.key === 'ArrowRight' && !card ? 1 : e.key === 'ArrowLeft' && !card ? -1 : e.key === 'ArrowDown' ? (card ? 1 : across()) : e.key === 'ArrowUp' ? -(card ? 1 : across()) : 0
    if (d && (!find.value || e.key === 'ArrowDown' || e.key === 'ArrowUp' || sel >= 0)) { e.preventDefault(); if (items.length) { sel = sel < 0 ? 0 : Math.max(0, Math.min(items.length - 1, sel + d)); mark() } return }
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (sel >= 0) items[sel]?.go(); return }
    if (e.key === 'Delete' && card && sel >= 0 && document.activeElement === find && !find.value) { e.preventDefault(); items[sel]?.del?.(); return }
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && e.target !== find) find.focus()
  })
  pane.addEventListener('mousedown', e => { if (e.target !== find && e.button === 0) e.preventDefault() }) /* a click keeps the typing in the search line */
  press(pane, '.tytab,.tyact,.tyj,.tytn,.tytone,.btn', .94) /* the small buttons give under the finger and spring back past their place */
  /* an emoji pressed: it dips (its own stylesheet), and the ones round it are nudged away from it and spring back, as if the glass gave */
  pane.addEventListener('pointerdown', e => {
    const b = e.target.closest?.('.tych'); if (!b || e.button || calm()) return; const g = b.parentElement, all = g.children, i = [...all].indexOf(b), n = Math.max(1, getComputedStyle(g).gridTemplateColumns.split(' ').length)
    for (const [dr, dc] of [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]) {
      const c = i % n + dc, j = i + dr * n + dc; if (c < 0 || c >= n || j < 0 || j >= all.length) continue
      const f = dr && dc ? 1.2 : 2, x = dc * f, y = dr * f
      go(all[j], [{ translate: '0 0' }, { translate: `${x}px ${y}px`, offset: .22 }, { translate: '0 0' }], 'drop', { id: 'ty:nudge' })
    }
  })
  /* a soft light follows the hand over a clipboard card (only while the hand moves: nothing runs otherwise) */
  body.addEventListener('pointermove', e => { const c = e.target.closest?.('.tycard'); if (!c) return; const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left).toFixed(0) + 'px'); c.style.setProperty('--my', (e.clientY - r.top).toFixed(0) + 'px') }, { passive: true })
  addEventListener('pointerdown', e => { if (open && !pane.contains(e.target) && !toneMenu?.contains(e.target)) close('away') }, true)
  addEventListener('blur', e => { if (e.target === window && open) setTimeout(() => { if (open && !document.hasFocus()) close('away') }, 150) })

  // a pick: it pops, the panel goes (the keyboard goes back to the app), and the core types it there
  async function send(text, b) {
    if (tab === 'emoji') { const r = [text, ...(prefs().recentEmoji ?? []).filter(x => x !== text)].slice(0, 30); S.prefs = { ...prefs(), recentEmoji: r }; engine({ t: 'prefs', prefs: { recentEmoji: r } }) } /* kept with your settings, newest first */
    if (b && !calm()) { /* a copy of it squashes as if pressed flat, then shoots up, stretching, and fades: sent */
      const f = el('span', { class: 'typop', 'aria-hidden': 'true' }, text), r = b.getBoundingClientRect(); f.style.left = r.left + r.width / 2 + 'px'; f.style.top = r.top + r.height / 2 + 'px'; document.body.append(f)
      f.animate([{ transform: 'translate(-50%,-50%) scale(1.15)', opacity: 1 }, { offset: .16, transform: 'translate(-50%,-42%) scale(1.42,.86)', opacity: 1, easing: 'cubic-bezier(.2,.9,.3,1)' }, { offset: .5, transform: 'translate(-50%,-92%) scale(1.5,1.75)', opacity: .85 }, { transform: 'translate(-50%,-130%) scale(1.9)', opacity: 0 }], { duration: 440, easing: 'cubic-bezier(.3,.6,.4,1)' }).onfinish = () => f.remove()
    }
    const t = target; close('picked')
    const a = await ask('type.text', { text, target: t }); emit({ t: 'typing.sent', text, ok: a.ok && a.data?.typed !== false })
    if (!a.ok || a.data?.typed === false) toast('That could not be typed: ' + (a.data?.why ?? a.error ?? 'no answer'))
  }

  // ---- skin tones: six to tap, kept with your settings
  let toneMenu = null
  function tones() {
    if (toneMenu) { toneMenu.remove(); toneMenu = null; return }
    toneMenu = el('div', { class: 'tytones', role: 'menu', 'aria-label': 'Skin tone' }, TONES.map((_, i) => el('button', { type: 'button', role: 'menuitemradio', 'aria-checked': String(i === tone()), class: 'tytn' + (i === tone() ? ' on' : ''), title: TONE_NAMES[i], 'aria-label': TONE_NAMES[i], onclick: () => { S.prefs = { ...prefs(), emojiTone: i }; engine({ t: 'prefs', prefs: { emojiTone: i } }); toneMenu.remove(); toneMenu = null; paint(true); find.focus({ preventScroll: true }) } }, withTone('✋', i))))
    pane.append(toneMenu)
    if (!calm()) { const e = feel('key'); go(toneMenu, [{ opacity: 0, transform: 'translateY(-6px) scale(.86)' }, { opacity: 1, transform: 'none' }], 'key'); [...toneMenu.children].forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(6px) scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: e.duration, easing: e.easing, delay: 30 + i * 18, fill: 'backwards' })) } /* it springs open from the tone button, the hands dropping in one after another */
  }

  // ---- clipboard history (ClipHistory.cs)
  async function clipLoad() { const r = await ask('clip.list'); if (!r.ok) { clip = { on: true, items: [], error: r.error }; } else clip = r.data; if (open && tab === 'clip') paint() }
  function clipCards(q) {
    if (clip.error) return [el('div', { class: 'tynone' }, el('b', {}, 'The clipboard history did not answer'), el('p', {}, clip.error))]
    if (!clip.on) return [el('div', { class: 'tynone' }, el('b', {}, 'Clipboard history is off'), el('p', {}, 'Turn it on and what you copy is kept here, to paste again later. Pinned items stay until you unpin them.'), el('div', { class: 'tychoices' }, el('button', { class: 'btn main', type: 'button', 'data-k': 'clip-on', onclick: () => ask('clip.on', { on: true }).then(clipLoad) }, 'Turn on'), el('button', { class: 'btn', type: 'button', onclick: () => close('no') }, 'Not now')))]
    const l = clip.items.filter(x => q.every(w => (x.text + ' ' + (x.files ?? []).join(' ') + (x.kind === 'image' ? ' picture image' : '')).toLowerCase().includes(w)))
    if (!l.length) return [el('div', { class: 'tynone' }, el('b', {}, q.length ? 'Nothing you copied says “' + find.value.trim() + '”' : 'Nothing copied yet'), el('p', {}, q.length ? 'Try another word.' : 'Copy something (Ctrl+C) and it shows here, newest first.'))]
    return l.map(x => {
      const i = items.length, what = x.kind === 'image' ? el('img', { class: 'typic', src: x.thumb, alt: 'A picture, ' + x.w + ' by ' + x.h }) : x.kind === 'files' ? el('div', { class: 'tyfiles' }, ico(...G.files), el('span', {}, x.text)) : el('div', { class: 'tytext' }, x.text + (x.long ? '…' : ''))
      const card = el('div', { class: 'tycard' + (x.pinned ? ' pinned' : ''), role: 'option', id: 'tycard' + i, 'data-key': x.key, onpointerenter: () => { sel = i; mark() }, onclick: e => { if (!e.target.closest('.tyact')) paste(x) } },
        what, el('div', { class: 'tymeta' }, el('small', {}, [x.kind === 'image' ? x.w + ' × ' + x.h : x.kind === 'files' ? (x.files?.length ?? 0) + (x.files?.length === 1 ? ' file' : ' files') : null, x.from, ago(x.at)].filter(Boolean).join(' · ')),
          el('button', { class: 'tyact typinb' + (x.pinned ? ' on' : ''), type: 'button', title: x.pinned ? 'Unpin' : 'Pin', 'aria-label': x.pinned ? 'Unpin' : 'Pin', 'aria-pressed': String(!!x.pinned), onclick: () => pin(x, card) }, ico(...G.pin)),
          el('button', { class: 'tyact', type: 'button', title: 'Remove', 'aria-label': 'Remove', onclick: () => remove(x, card) }, ico(...G.x))))
      items.push({ n: card, go: () => paste(x), del: () => remove(x, card) }); return card
    })
  }
  const ago = t => { const m = (Date.now() - t) / 6e4; return m < 1 ? 'just now' : m < 60 ? Math.round(m) + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }) }
  async function paste(x) {
    const t = target; close('picked')
    const a = await ask('clip.paste', { key: x.key, target: t }), d = a.data ?? {}; emit({ t: 'typing.pasted', key: x.key, ok: a.ok && d.copied !== false && d.typed !== false })
    if (!a.ok || d.copied === false) toast('That could not be pasted: ' + (d.why ?? a.error ?? 'no answer'))
    else if (d.typed === false) toast('It is on the clipboard: paste it with Ctrl+V. (' + (d.why ?? 'the app did not take it') + ')')
  }
  async function pin(x, card) {
    const r = await ask('clip.pin', { key: x.key, on: !x.pinned }); if (!r.ok || r.data?.why) return toast(r.data?.why ?? r.error)
    x.pinned = r.data.pinned; const b = card.querySelector('.typinb'); card.classList.toggle('pinned', x.pinned); b.classList.toggle('on', x.pinned); b.setAttribute('aria-pressed', String(x.pinned)); b.title = b.ariaLabel = x.pinned ? 'Unpin' : 'Pin'
    if (x.pinned && !calm()) { const e = feel('drop'); b.firstChild.animate([{ transform: 'translateY(-7px) rotate(-28deg)' }, { transform: 'none' }], { duration: e.duration, easing: e.easing }); go(card, [{ scale: '1' }, { scale: '.982', offset: .2 }, { scale: '1' }], 'snap', { delay: 60, fill: 'backwards' }); go(card, [{ boxShadow: 'inset 0 0 0 1px color-mix(in srgb,var(--tq) 85%,transparent),inset 3px 0 0 color-mix(in srgb,var(--tq) 95%,transparent),0 0 22px -6px var(--tq)' }, {}], 'glide', { duration: 520, easing: 'ease-out', delay: 60 }) } /* the pin is pushed in: the card gives under it and its edge lights */
  }
  async function remove(x, card) {
    const r = await ask('clip.remove', { key: x.key }); if (!r.ok) return toast(r.error)
    const done = () => { clip.items = clip.items.filter(y => y.key !== x.key); paint() }
    if (calm()) return done(); card.style.pointerEvents = 'none' /* thrown off to the side (speeding up, tipping a little); then it is gone and the rest glide up into its room on a spring (paint: by their keys) */
    card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(46px) rotate(2.5deg) scale(.96)' }], { duration: 200, easing: 'cubic-bezier(.55,0,.85,.4)', fill: 'forwards' }).onfinish = done
  }
  async function clearAll() { const r = await ask('clip.clear'); if (!r.ok) return toast(r.error); await clipLoad(); find.focus({ preventScroll: true }) }

  // ---- voice typing (Win+H): a pill on the bar's window that never takes the keyboard; her ears do the listening (live.mjs)
  let dict = null, quiet = 0
  const pill = el('div', { id: 'dict3d', class: 'typill', role: 'status', 'aria-live': 'polite', hidden: true },
    el('span', { class: 'tymic' }, ico(...G.mic), el('i', { class: 'tybars', 'aria-hidden': 'true' }, el('b'), el('b'), el('b'))), el('span', { class: 'tysay tycut' }, ''), el('button', { class: 'btn small', type: 'button', 'data-k': 'dict-stop', onclick: () => dictStop('button') }, 'Stop'))
  glassLayer(pill, 'ink', { seed: 4, edge: 10, opacity: .72 }) /* its own drops of ink */
  /* what it says changes: the pill grows or shrinks to it on a spring (from the middle: it stands centred), the new words slide in */
  const say = t => {
    const s = pill.querySelector('.tysay'); if (s.textContent === t) return; const w0 = pill.hidden ? 0 : pill.offsetWidth; s.textContent = t
    for (const a of pill.getAnimations()) if (a.id === 'ty:w') a.cancel(); if (!w0 || calm()) return; const w1 = pill.offsetWidth /* from where it had got to, to its new natural width */
    if (Math.abs(w1 - w0) > 2) go(pill, [{ width: w0 + 'px' }, { width: w1 + 'px' }], 'glide', { id: 'ty:w' })
    go(s, [{ opacity: .35, translate: '8px 0' }, { opacity: 1, translate: '0 0' }], 'glide', { id: 'ty:say' })
  }
  function dictate(t) {
    if (!shell) return; if (dict) return dictStop('key')
    target = +t || 0; dict = { at: Date.now(), heard: false, ears: !!S.voice /* her ears already listening */ }; if (!pill.isConnected) document.body.append(pill); document.body.classList.add('tydict')
    pill.hidden = true; say('Starting… speak, and Tiffany types it' + (appName() ? ' into ' + appName() : '')); pill.hidden = false; pill.classList.remove('heard')
    if (!calm()) { go(pill, [{ opacity: 0, transform: 'translateY(16px) scale(.86,.8)' }, { opacity: 1, transform: 'none' }], 'drop', { v0: 1 }); go(pill.querySelector('.tymic'), [{ transform: 'scale(.6)' }, { transform: 'none' }], 'pop', { delay: 70, fill: 'backwards' }) } /* it lands with a little squash, then the microphone pops in */
    placePill(); const m = { t: 'typing.dictate', on: true }; S.desk ? S.desk('emit', m) : emit(m)
    clearTimeout(quiet); quiet = setTimeout(() => { if (dict && !dict.ears) say('Tiffany’s ears did not start. Set up voice in Settings, Voice, then try again.') }, 9000)
  }
  function dictStop(why) {
    if (!dict) return; dict = null; clearTimeout(quiet); document.body.classList.remove('tydict'); const m = { t: 'typing.dictate', on: false }; S.desk ? S.desk('emit', m) : emit(m)
    if (calm()) pill.hidden = true; else { for (const a of pill.getAnimations()) if (a.id === 'ty:w') a.cancel(); pill.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px) scale(.92,.86)' }], { duration: 180, easing: 'cubic-bezier(.55,0,.85,.4)' }).onfinish = () => { if (!dict) pill.hidden = true } } /* it drops away, speeding up */
    emit({ t: 'typing.dictating', on: false, why })
  }
  const later = () => { clearTimeout(quiet); quiet = setTimeout(() => dictStop('quiet'), 60000) } /* a minute with nothing said ends it, as Windows' does */
  function placePill() { const A = rest(document.getElementById('ask')), K = rest(document.getElementById('shelf3d')), low = !A?.height || A.top > innerHeight / 2; pill.style.top = Math.round(low ? Math.min(A?.height ? A.top : innerHeight - 40, K?.height ? K.top - 31 : Infinity) - 16 - pill.offsetHeight : A.bottom + 14) + 'px' }
  const listening = () => { say('Listening · say it and it is typed' + (appName() ? ' into ' + appName() : '') + '. “Stop typing” ends it.'); later() }
  on('dictate', m => { if (!shell || !dict) return; if (m.on) { dict.started = true; if (dict.ears) listening(); else say('Starting Tiffany’s ears…') } else dictStop('said') })
  on('ears', () => { if (!shell || !dict || dict.ears) return; dict.ears = true; if (dict.started) listening() }) /* her ears have started listening */
  on('heard', m => { if (!shell || !dict || !m.text) return; dict.heard = true; say(m.text.slice(-90)); pill.classList.remove('heard'); void pill.offsetWidth; pill.classList.add('heard'); go(pill.querySelector('.tymic'), [{ boxShadow: 'inset 0 0 0 1px color-mix(in srgb,var(--tq) 95%,#fff),0 0 18px color-mix(in srgb,var(--tq) 80%,transparent)', scale: '1.06' }, { boxShadow: 'inset 0 0 0 1px color-mix(in srgb,var(--tq) 60%,transparent)', scale: '1' }], 'glide', { duration: 520, easing: 'ease-out' }); later() }) /* the bars jump once for what was heard and the microphone glows, then rest */
  // the desktop's side (its own page, or this one with no bar window): her ears on for it (and off again after, if they were off), dictation on
  let ownEars = false
  on('typing.dictate', m => {
    if (S.barwin) return
    if (m.on) { if (!S.voice && window.__voice) { ownEars = true; window.__voice(true) } engine({ t: 'dictate', on: true }) }
    else { engine({ t: 'dictate', on: false }); if (ownEars) { ownEars = false; window.__voice?.(false) } }
  })

  window.__typing = { open: () => open ? tab : null, keys: () => !!open, show, close, dictating: () => !!dict, dictStop, items: () => items.map(x => x.n.id), sel: () => sel, target: () => target }
}
