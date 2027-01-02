/* Spotify or Apple Music beside the typing bar (st.app says which; with Apple Music the large one has the controls and Search only). One shape that grows in steps, each morphing smoothly into the next:
   small   the resting pill (268 by 50): the round cover spinning slowly while it plays, the song and artist, the little equaliser,
           a thin progress line, lit by the cover's colour. With nothing playing it shows Spotify's mark and "Play something": pressing
           it starts Spotify hidden in the background. Where the pill would sit on a button, it rests as just its round cover instead.
   medium  rest the mouse on it: cover, song, artist, equaliser, like, previous, play, next, expand, plus volume and Jiggle.
   large   the expand button: Spotify's phone Now Playing screen, about the size of a phone. The cover's colours wash it; below the
           controls, a row for devices, DJ and volume, then Up next, Library, Search and Recent (scroll down, as on the phone).
           Esc or a click outside shrinks it back to medium, then small.
   Play, skip and volume work through Windows' own media controls with no sign-in; the library, search, queue and devices need Spotify's
   sign-in (spot.mjs). It always sits just left of the typing bar and never on a button. */
import { engine, host, on, el, rest } from './link.js'

const NS = 'http://www.w3.org/2000/svg'
const ICON = {
  prev: 'M7 6h2v12H7zM10.5 12 19 6v12z',
  next: 'M15 6h2v12h-2zM13.5 12 5 18V6z',
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z',
  heart: 'M12 20.3 10.6 19C5.6 14.5 2.5 11.7 2.5 8.3 2.5 5.6 4.6 3.5 7.3 3.5c1.6 0 3.1.7 4.1 1.9 1-1.2 2.5-1.9 4.1-1.9 2.7 0 4.8 2.1 4.8 4.8 0 3.4-3.1 6.2-8.1 10.7z',
  heartO: 'M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z',
  vol: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.3 8.6a4.8 4.8 0 0 1 0 6.8l-1-1a3.4 3.4 0 0 0 0-4.8zM17.6 6.3a8 8 0 0 1 0 11.4l-1-1a6.6 6.6 0 0 0 0-9.4z',
  mute: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15 9.6l1-1 2.4 2.4 2.4-2.4 1 1-2.4 2.4 2.4 2.4-1 1-2.4-2.4-2.4 2.4-1-1 2.4-2.4z',
  shuffle: 'M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z',
  repeat: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z',
  repeat1: 'M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4zm-4-2V9h-1l-2 1v1h1.5v4H13z',
  up: 'M7.4 15.4 12 10.8l4.6 4.6L18 14l-6-6-6 6z',
  down: 'M7.4 8.6 12 13.2l4.6-4.6L18 10l-6 6-6-6z',
  back: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z',
  qadd: 'M14 10H2v2h12v-2zm0-4H2v2h12V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM2 16h8v-2H2v2z',
  qok: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  dev: 'M4 6h18V4H4c-1.1 0-2 .9-2 2v11H0v3h14v-3H4V6zm19 2h-6c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h6c.55 0 1-.45 1-1V9c0-.55-.45-1-1-1zm-1 9h-4v-7h4v7z',
  find: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
}
/* Spotify's icon, as Spotify draws it: never stretched, never recoloured other than Spotify Green, no effects on it */
const MARK = 'M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z'
const svg = (d, cls) => { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); p.setAttribute('d', d); s.append(p); return s }
const NOTE = 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z' /* Apple Music: a plain note, not Apple's own logo */
const mark = cls => svg(MARK, 'mark' + (cls ? ' ' + cls : ''))
const time = s => !(s >= 0) ? '0:00' : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')

/* the sizes. The shape's bottom-right corner stays just left of the bar; it grows to the left and up, never over the bar.
   The large one is laid out at 380 by 800 (a phone on a 2560 by 1440 screen) and scaled with the screen. */
const SMALL = { w: 268, h: 50 }, DISC = 50, MED = { w: 440, h: 108 }, PHONE = { w: 380, h: 800, r: 40 }, GAP = 14

export function pill(S) {
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./pill.css', import.meta.url).href }))
  const send = o => engine(o)
  const keep = p => { S.prefs = { ...S.prefs, ...p }; engine({ t: 'prefs', prefs: p }) }
  const btn = (cls, label, d, fn) => el('button', { class: 'pb ' + cls, type: 'button', 'aria-label': label, title: label, onclick: e => { e.stopPropagation(); fn(e) } }, svg(d))
  const setIcon = (b, d) => b.replaceChildren(svg(d))

  /* ---- what is playing (Windows' media controls, through the engine) */
  const st = { app: 'spotify', canShuffle: true, canRepeat: true, canSeek: true, hidden: false, on: false, title: '', artist: '', playing: false, pos: 0, dur: 0, at: 0, vol: null, mute: false, linked: false, full: false, liked: null, shuffle: false, repeat: 'off',
    here: true, size: 'small', rest: 'small', sheet: false, hover: false, focus: false, linger: false, waking: false, device: null, bands: [0, 0, 0, 0], open: false }
  const apple = () => st.app === 'apple', NAME = () => apple() ? 'Apple Music' : 'Spotify', ready = () => apple() || st.full
  const posNow = () => Math.min(st.dur || 1e9, st.pos + (st.playing ? (performance.now() - st.at) / 1000 : 0))
  const cover = cls => { const i = el('img', { class: 'pa ' + cls, alt: '', draggable: 'false' }); return i }
  const covers = [], titles = [], whos = [], eqs = [], lines = []
  const eqEl = () => { const e = el('div', { class: 'eq', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'), el('i')); eqs.push(e); return e }
  const lineEl = () => { const l = el('div', { class: 'pl-line' }, el('i')); lines.push(l); return l }
  const textEl = (tc, wc) => { const t = el('b', { class: tc }), w = el('span', { class: wc }); titles.push(t); whos.push(w); return [t, w] }
  const coverEl = (cls, round) => { const i = cover(cls); covers.push(i); return el('div', { class: 'pcov ' + cls + (round ? ' round' : '') }, i, el('div', { class: 'pa0' }, mark())) }

  /* ---- the round cover alone: where the small pill would sit on a button */
  const dc = el('div', { class: 'lyr pdisc', 'aria-hidden': 'true' }, coverEl('dsc', true))

  /* ---- small: the original pill */
  const sm = el('div', { class: 'lyr psm' }, coverEl('smc', true), el('div', { class: 'ptx' }, ...textEl('pt', 'pw')), eqEl(), lineEl())

  /* ---- one tap to the other app: its mark is on the button. What is playing pauses, and the choice is kept (Settings has it too) */
  const swaps = [], swapB = () => { const b = btn('swap', 'Switch to Apple Music', NOTE, swapApp); swaps.push(b); return b }
  function swapApp() {
    const to = apple() ? 'spotify' : 'apple'; send({ t: 'music.app', to }); keep({ musicApp: to })
    Object.assign(st, { app: to, on: false, playing: false, waking: false, title: '', artist: '', pos: 0, dur: 0, liked: null, vol: null, hidden: false, window: false, device: null }); for (const i of covers) i.removeAttribute('src'); box.style.removeProperty('--pa'); box.classList.add('noart'); dress(); paint(); tick()
  }

  /* ---- medium: the pill with its buttons, volume and Jiggle */
  const doLike = b => { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); send({ t: 'spotify.like' }) }
  const doPlay = () => { if (!st.on) { st.waking = true; paint(); send({ t: 'spotify.start' }); return } st.pos = posNow(); st.at = performance.now(); st.playing = !st.playing; paint(); send({ t: 'media.do', what: 'toggle' }) }
  const mLike = btn('like', 'Like', ICON.heartO, () => doLike(mLike))
  const mPrev = btn('prev', 'Previous', ICON.prev, () => send({ t: 'media.do', what: 'prev' }))
  const mPlay = btn('play', 'Play', ICON.play, doPlay)
  const mNext = btn('next', 'Next', ICON.next, () => send({ t: 'media.do', what: 'next' }))
  const mOpen = btn('grow', 'Open the player', ICON.up, () => sheet(true))
  const mute = btn('mute', 'Mute', ICON.vol, () => send({ t: 'media.do', what: 'mute' }))
  const vol = el('input', { type: 'range', min: 0, max: 100, step: 1, class: 'rng', 'aria-label': 'Spotify volume' })
  const jig = el('input', { type: 'range', min: 0, max: 200, step: 5, class: 'rng', 'aria-label': 'Jiggle: how hard the shape dances' }), jigV = el('output', {}, '100%')
  const md = el('div', { class: 'lyr pmd' },
    el('div', { class: 'pmrow' }, coverEl('mdc', true), el('div', { class: 'ptx' }, ...textEl('pt', 'pw')), eqEl(), el('div', { class: 'pbtns' }, mLike, mPrev, mPlay, mNext, mOpen)),
    el('div', { class: 'pmrow2' }, mute, vol, el('span', { class: 'jl' }, 'Jiggle'), jig, jigV, swapB()), lineEl())

  /* ---- large: the phone */
  const bLike = btn('like sbig', 'Like', ICON.heartO, () => doLike(bLike))
  const nowT = el('span', { class: 'stm' }, '0:00'), endT = el('span', { class: 'stm' }, '0:00'), fill = el('i'), knob = el('b')
  const seek = el('div', { class: 'sseek', role: 'slider', 'aria-label': 'Position', tabindex: '0', 'aria-valuemin': '0' }, fill, knob)
  const bShuf = btn('smode', 'Shuffle', ICON.shuffle, () => { st.shuffle = !st.shuffle; paint(); send({ t: 'spotify.mode', shuffle: st.shuffle }) })
  const bPrev = btn('prev', 'Previous', ICON.prev, () => send({ t: 'media.do', what: 'prev' }))
  const bPlay = btn('play sbig', 'Play', ICON.play, doPlay)
  const bNext = btn('next', 'Next', ICON.next, () => send({ t: 'media.do', what: 'next' }))
  const bRep = btn('smode', 'Repeat', ICON.repeat, () => { st.repeat = { off: 'context', context: 'track', track: 'off' }[st.repeat] ?? 'off'; paint(); send({ t: 'spotify.mode', repeat: st.repeat }) })
  const bMute = btn('mute', 'Mute', ICON.vol, () => send({ t: 'media.do', what: 'mute' }))
  const bVol = el('input', { type: 'range', min: 0, max: 100, step: 1, class: 'rng', 'aria-label': 'Spotify volume' })
  const dj = el('button', { class: 'dj', type: 'button', 'aria-label': 'Spotify DJ', title: "Spotify's AI DJ", onclick: e => { e.stopPropagation(); dj.classList.add('sgo'); setTimeout(() => dj.classList.remove('sgo'), 900); send({ t: 'spotify.dj' }) } }, el('span', {}, 'DJ'))
  const devM = el('div', { class: 'devm', role: 'menu' })
  const devB = el('button', { class: 'devb', type: 'button', title: 'Play on another device', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: e => { e.stopPropagation(); devices(!devM.classList.contains('on')) } }, svg(ICON.dev), el('span', {}, 'This PC'))
  const opn = el('button', { class: 'devb opn', type: 'button', title: 'Open the Apple Music app', onclick: e => { e.stopPropagation(); send({ t: 'apple.open' }) } }, el('span', {}, 'Open Apple Music'))
  const hid = el('button', { class: 'devb opn hid', type: 'button', title: 'Hide the Apple Music window. The music plays on; Open brings it back', onclick: e => { e.stopPropagation(); send({ t: 'apple.hide' }) } }, el('span', {}, 'Hide'))
  const close = btn('shrink', 'Close the player', ICON.down, () => sheet(false))
  const TABS = [['queue', 'Up next'], ['library', 'Library'], ['search', 'Search'], ['recent', 'Recent']]
  const tabs = el('div', { class: 'stabs', role: 'tablist' }, ...TABS.map(([k, n]) => el('button', { type: 'button', role: 'tab', 'data-k': k, onclick: e => { e.stopPropagation(); tab(k, true) } }, n)))
  const findIn = el('input', { type: 'search', class: 'sfind', placeholder: 'Songs, artists, albums, playlists', 'aria-label': 'Search Spotify', spellcheck: 'false', autocomplete: 'off' })
  const findBox = el('label', { class: 'sfindbox', hidden: true }, svg(ICON.find), findIn)
  const rows = el('div', { class: 'srows', role: 'list' })
  const connect = el('div', { class: 'sconn', hidden: true }, mark(), el('p', {}, ''), el('button', { type: 'button', class: 'sgo', onclick: e => { e.stopPropagation(); send({ t: 'spotify.login' }) } }, 'Connect Spotify'))
  const [bTitle, bWho] = textEl('stt', 'sw')
  const body = el('div', { class: 'phbody' },
    el('div', { class: 'phtop' }, swapB(), el('span', { class: 'brand' }, mark(), el('span', {}, 'Now playing')), close) /* the close sits on the right, where the expand button was */,
    el('div', { class: 'phart' }, ...(() => { const c = coverEl('big', false); return [...c.childNodes] })()),
    el('div', { class: 'phmeta' }, el('div', { class: 'phtx' }, bTitle, bWho), bLike),
    seek, el('div', { class: 'phtimes' }, nowT, endT),
    el('div', { class: 'phctl' }, bShuf, bPrev, bPlay, bNext, bRep),
    el('div', { class: 'phrow' }, devB, opn, hid, dj, el('span', { class: 'phvol' }, bMute, bVol)),
    tabs, findBox, rows, connect)
  const big = el('div', { class: 'lyr pbig', role: 'dialog', 'aria-label': 'Spotify player', tabindex: '-1' }, el('div', { class: 'phbg', 'aria-hidden': 'true' }), body, devM)

  const card = el('div', { class: 'pcard' }, dc, sm, md, big)
  const box = el('div', { id: 'pill', role: 'region', 'aria-label': 'Spotify', class: 's-small', tabindex: '0', title: 'Spotify', hidden: true }, card)
  document.body.append(box)
  const cur = { tab: 'queue', view: 'queue', lists: {}, song: '', q: '' }

  /* the other app came into use: its name, mark, colour and tabs */
  function dress() {
    const n = NAME(); box.classList.toggle('apple', apple()); box.setAttribute('aria-label', n); box.title = n; big.setAttribute('aria-label', n + ' player'); findIn.setAttribute('aria-label', 'Search ' + n); findIn.placeholder = apple() ? 'Songs, artists, albums' : 'Songs, artists, albums, playlists'
    for (const v of [vol, bVol]) v.setAttribute('aria-label', n + ' volume'); for (const p of box.querySelectorAll('.mark path')) p.setAttribute('d', apple() ? NOTE : MARK)
    for (const b of swaps) { setIcon(b, apple() ? MARK : NOTE); b.title = 'Switch to ' + (apple() ? 'Spotify' : 'Apple Music'); b.setAttribute('aria-label', b.title) }
    for (const b of tabs.children) b.hidden = apple() && b.dataset.k !== 'search'
    devices(false); cur.lists = {}; cur.q = findIn.value = ''; rows.replaceChildren(); tab(apple() ? 'search' : 'queue')
  }
  function paint() {
    const t = st.on ? st.title || NAME() : st.waking ? 'Starting ' + NAME() : 'Play something', w = st.on ? st.artist || '' : st.waking ? 'Hidden, in the background' : NAME()
    for (const n of titles) n.textContent = t; for (const n of whos) n.textContent = w
    if (!st.on && !st.waking) { bTitle.textContent = NAME(); bWho.textContent = 'Nothing playing. Press play' }
    for (const b of [mPlay, bPlay]) { setIcon(b, st.playing ? ICON.pause : ICON.play); b.setAttribute('aria-label', st.playing ? 'Pause' : 'Play'); b.title = st.playing ? 'Pause' : st.on ? 'Play' : 'Play (starts ' + NAME() + ' in the background)' }
    box.classList.toggle('playing', st.playing); box.classList.toggle('paused', !st.playing); box.classList.toggle('waking', st.waking); box.classList.toggle('idle', !st.on)
    for (const b of [mLike, bLike]) { b.classList.toggle('on', st.liked === true); setIcon(b, st.liked ? ICON.heart : ICON.heartO); b.setAttribute('aria-pressed', String(st.liked === true)); b.title = st.liked ? 'In your Liked Songs' : 'Like' }
    for (const b of [mPrev, mNext, bPrev, bNext, mLike, bLike]) b.disabled = !st.on
    bShuf.disabled = apple() && !(st.on && st.canShuffle); bRep.disabled = apple() && !(st.on && st.canRepeat); box.classList.toggle('noseek', apple() && !st.canSeek); box.classList.toggle('away', st.on ? st.hidden : !st.window) /* no Hide when its window is not on screen */
    bShuf.classList.toggle('on', !!st.shuffle); bShuf.setAttribute('aria-pressed', String(!!st.shuffle))
    setIcon(bRep, st.repeat === 'track' ? ICON.repeat1 : ICON.repeat); bRep.classList.toggle('on', st.repeat !== 'off'); bRep.title = { off: 'Repeat', context: 'Repeat: on', track: 'Repeat: this song' }[st.repeat] ?? 'Repeat'
    for (const [m, v] of [[mute, vol], [bMute, bVol]]) { setIcon(m, st.mute || st.vol === 0 ? ICON.mute : ICON.vol); m.disabled = v.disabled = st.vol == null; if (document.activeElement !== v && st.vol != null) v.value = Math.round(st.vol * 100); v.style.setProperty('--f', v.value + '%') }
    const j = S.prefs?.jiggle ?? 1; if (document.activeElement !== jig) jig.value = Math.round(j * 100); jig.style.setProperty('--f', jig.value / 2 + '%'); jigV.textContent = Math.round(j * 100) + '%'
    box.classList.toggle('nolink', !apple() && !st.linked)
    devB.lastChild.textContent = st.device && !st.device.here ? st.device.name : 'This PC'; devB.classList.toggle('away', !!st.device && !st.device.here)
    const need = !ready(); connect.hidden = !need; tabs.hidden = need; rows.hidden = need; findBox.hidden = need || cur.tab !== 'search'
    connect.children[1].textContent = st.linked ? 'Sign in to Spotify once more to add your library, search and queue.' : 'Connect Spotify for your library, search and queue.'
    connect.lastChild.textContent = st.linked ? 'Sign in' : 'Connect'
    gone(); size()
  }
  function tick() {
    const p = posNow(), f = st.dur > 0 ? Math.min(1, p / st.dur) : 0
    for (const l of lines) l.firstChild.style.transform = `scaleX(${f})`
    if (!seek.classList.contains('drag')) { fill.style.transform = `scaleX(${f})`; knob.style.left = (f * 100) + '%'; nowT.textContent = time(p) }
    endT.textContent = '-' + time(Math.max(0, st.dur - p)); seek.setAttribute('aria-valuenow', String(Math.round(p))); seek.setAttribute('aria-valuemax', String(Math.round(st.dur)))
  }
  /* the cover's own colour lights the pill and washes the phone */
  const tint = () => { try { const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = 20; x.drawImage(covers[0], 0, 0, 20, 20); const d = x.getImageData(0, 0, 20, 20).data; let best = null, bs = -1
    for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), s = mx ? (mx - mn) / mx : 0, score = s * s * (mx / 255) * (mx > 50 ? 1 : .2); if (score > bs) { bs = score; best = [r, g, b] } }
    if (best) { const mx = Math.max(...best) || 1, k = Math.max(1, 200 / mx); box.style.setProperty('--pa', best.map(v => Math.min(255, Math.round(v * k))).join(',')) } } catch { } }
  covers[0].onload = tint
  on('media', m => {
    if (m.art) for (const i of covers) i.src = m.art
    const wasOn = st.on, wasFull = st.full, wasApp = st.app; if (m.has) { st.has = m.has; box.classList.toggle('one', !!m.has.spotify !== !!m.has.apple) } /* only one of the two on this PC: nothing of the other shows */ st.app = m.app === 'apple' ? 'apple' : 'spotify'; st.canShuffle = m.canShuffle !== false; st.canRepeat = m.canRepeat !== false; st.canSeek = m.canSeek !== false; st.hidden = !!m.hidden; st.window = !!m.window
    Object.assign(st, { on: !!m.on, title: m.title ?? '', artist: m.artist ?? '', playing: !!m.playing, pos: +m.pos || 0, dur: +m.dur || 0, at: performance.now(), vol: m.vol ?? null, mute: !!m.mute, linked: !!m.linked, full: !!m.full, liked: m.liked ?? null })
    if (m.on && m.shuffle != null) st.shuffle = !!m.shuffle
    if (m.on && m.repeat != null) st.repeat = m.repeat === 'list' ? 'context' : m.repeat === 'track' ? 'track' : 'off'
    if (m.on) st.waking = false
    if (st.app !== wasApp) dress()
    if (!m.on) { for (const i of covers) i.removeAttribute('src'); box.style.removeProperty('--pa') }
    box.classList.toggle('noart', !covers[0].getAttribute('src')); paint(); tick()
    if (st.sheet && st.full && !wasFull && !apple()) { cur.lists = {}; tab(cur.tab) } /* just signed in: fill the tab */
    if (st.sheet && st.full && !apple() && cur.tab === 'queue' && m.on && wasOn && st.title !== cur.song) { cur.song = st.title; ask('queue') } /* the song changed: so did what is up next */
    loop()
  })
  on('prefs', () => paint())
  on('spotify.waking', m => { st.waking = !!m.on && !st.on; paint() })
  on('spotify.need', m => {
    if (m.why === 'key') return askKey()
    if (m.why === 'scope') st.full = false
    if (!st.sheet) sheet(true); paint()
    connect.classList.remove('nudge'); void connect.offsetWidth; connect.classList.add('nudge'); connect.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  })
  on('spotify.go', m => { if (m.url) host({ t: 'site', url: m.url }) })
  on('spotify.linked', m => { if (m.ok) setTimeout(() => host({ t: 'site', on: false }), 1400) })
  async function askKey() {
    const { askText } = await import('./dialog.js')
    const v = await askText({ title: 'Connect Spotify', text: 'Your library, search, queue, Like and DJ need your own free Spotify app key. Make one at developer.spotify.com (Create app, Web API, redirect address http://127.0.0.1:47930/spotify), then paste its Client ID here.', value: '', ok: 'Connect' })
    if (v) send({ t: 'spotify.key', client: String(v).trim() })
  }

  /* ---- controls */
  let vt = 0
  for (const v of [vol, bVol]) v.oninput = () => { st.vol = +v.value / 100; for (const [m, w] of [[mute, vol], [bMute, bVol]]) { if (w !== v) w.value = v.value; w.style.setProperty('--f', v.value + '%'); setIcon(m, st.vol === 0 ? ICON.mute : ICON.vol) } clearTimeout(vt); vt = setTimeout(() => send({ t: 'media.do', what: 'vol', v: st.vol }), 40) }
  jig.oninput = () => { const v = +jig.value / 100; jig.style.setProperty('--f', jig.value / 2 + '%'); jigV.textContent = Math.round(v * 100) + '%'; S.prefs = { ...S.prefs, jiggle: v } }
  jig.onchange = () => keep({ jiggle: +jig.value / 100 })
  const frac = e => { const r = seek.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) }
  const seekTo = e => { if (!(st.dur > 0)) return; st.pos = frac(e) * st.dur; st.at = performance.now(); tick(); send({ t: 'media.do', what: 'seek', v: Math.round(st.pos * 10) / 10 }) }
  seek.addEventListener('pointerdown', e => { e.stopPropagation(); seek.setPointerCapture(e.pointerId); seek.classList.add('drag')
    const mv = ev => { const f = frac(ev); fill.style.transform = `scaleX(${f})`; knob.style.left = f * 100 + '%'; nowT.textContent = time(f * st.dur) }; mv(e)
    seek.addEventListener('pointermove', mv); seek.addEventListener('pointerup', ev => { seek.removeEventListener('pointermove', mv); seek.classList.remove('drag'); seekTo(ev) }, { once: true }) })
  seek.addEventListener('keydown', e => { if (apple() && !st.canSeek) return; if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); st.pos = Math.max(0, posNow() + (e.key === 'ArrowRight' ? 5 : -5)); st.at = performance.now(); tick(); send({ t: 'media.do', what: 'seek', v: st.pos }) } })
  box.addEventListener('wheel', e => { if (st.vol == null || st.size === 'small' || st.size === 'disc' || e.target.closest('.phbody,.devm')) return; e.preventDefault(); st.vol = Math.max(0, Math.min(1, st.vol - Math.sign(e.deltaY) * .05)); for (const v of [vol, bVol]) { v.value = Math.round(st.vol * 100); v.style.setProperty('--f', v.value + '%') } send({ t: 'media.do', what: 'vol', v: st.vol }) }, { passive: false })
  /* the small pill with nothing playing: pressing it starts Spotify hidden; while playing, pressing it opens the medium one at once */
  card.addEventListener('click', e => { if (e.target.closest('button,input,.sseek,.phbody')) return; if (st.size === 'small' || st.size === 'disc') { if (!st.on) doPlay(); else { clearTimeout(ht); st.hover = true; size() } } })

  /* ---- the tabs: Up next, Library (Liked Songs and playlists), Search, Recently played. Tapping a row plays it. */
  const ART = new Map()
  const pic = (u, round) => { const i = el('img', { class: 'ri' + (round ? ' round' : ''), alt: '', draggable: 'false' }); if (u) { i.dataset.src = u; if (ART.has(u)) i.src = ART.get(u) } return i }
  on('spotify.art', m => { for (const u in m.art ?? {}) ART.set(u, m.art[u]); if (ART.size > 500) for (const k of [...ART.keys()].slice(0, 100)) ART.delete(k); for (const i of rows.querySelectorAll('img[data-src]')) if (!i.getAttribute('src') && ART.has(i.dataset.src)) i.src = ART.get(i.dataset.src) })
  /* a song or episode can also go to the end of Up next: the button that shows on hover, a right-click, or Q */
  const canQ = (it, extra) => /^spotify:(track|episode):/.test(it.uri ?? '') && !extra?.noq && extra?.right === undefined
  const qwait = new Map()
  const toQueue = (it, r) => { if (r.classList.contains('qing')) return; r.classList.remove('qd'); r.classList.add('qing'); qwait.set(it.uri, r); send({ t: 'spotify.queue', uri: it.uri }); setTimeout(() => { if (qwait.get(it.uri) === r) { qwait.delete(it.uri); r.classList.remove('qing') } }, 8000) }
  const row = (it, fn, extra) => { const q = canQ(it, extra), r = el('button', { class: 'srow' + (q ? ' canq' : ''), type: 'button', role: 'listitem', title: it.name + (it.sub ? ' · ' + it.sub : ''), onclick: e => { e.stopPropagation(); rows.querySelectorAll('.srow.snow').forEach(r => r.classList.remove('snow')); e.currentTarget.classList.add('snow'); fn() },
    oncontextmenu: q ? e => { e.preventDefault(); e.stopPropagation(); toQueue(it, r) } : null, onkeydown: q ? e => { if (e.key === 'q' || e.key === 'Q') { e.preventDefault(); toQueue(it, r) } } : null },
    extra?.tile ?? pic(it.img, it.round), el('span', { class: 'rt' }, el('b', {}, it.name), el('small', {}, it.sub || '')),
    el('span', { class: 'rd' }, q ? [el('span', { class: 'rdur' }, it.dur ? time(it.dur) : ''), el('span', { class: 'qadd', role: 'button', 'aria-label': 'Add to queue', title: 'Add to queue', onclick: e => { e.stopPropagation(); toQueue(it, r) } }, svg(ICON.qadd), svg(ICON.qok, 'qok'))] : extra?.right ?? (it.dur ? time(it.dur) : ''))); return r }
  on('spotify.queued', m => { const r = qwait.get(m.uri); qwait.delete(m.uri); if (r) { r.classList.remove('qing'); if (!m.fail) { r.classList.add('qd'); setTimeout(() => r.classList.remove('qd'), 1800) } } if (m.fail) return; delete cur.lists.queue; if (st.sheet && cur.view === 'queue') setTimeout(() => ask('queue'), 400) })
  const head = t => el('div', { class: 'rh' }, t)
  const note = t => el('div', { class: 'rn' }, t)
  const ghosts = () => rows.replaceChildren(...Array.from({ length: 5 }, () => el('div', { class: 'srow ghost', 'aria-hidden': 'true' }, el('i'), el('span', { class: 'rt' }, el('b'), el('small')))))
  function ask(what, extra = {}) { cur.view = what; if (cur.lists[what] && extra.fresh === false) return draw(cur.lists[what]); if (cur.lists[what] && (what !== 'search' || cur.lists[what].q === extra.q)) draw(cur.lists[what]); else ghosts(); send({ t: 'spotify.list', what, ...extra }) }
  /* tapping a tab scrolls the list up into view, as on the phone */
  const toList = () => { const top = tabs.offsetTop - 8; if (body.scrollTop < top - 4) body.scrollTo({ top, behavior: S.prefs?.calm ? 'auto' : 'smooth' }) }
  function tab(k, tapped) {
    cur.tab = k; for (const b of tabs.children) { const on = b.dataset.k === k; b.setAttribute('aria-selected', String(on)); b.classList.toggle('on', on) }
    findBox.hidden = !ready() || k !== 'search'
    if (!ready()) return
    if (tapped) toList()
    if (k === 'search') { if (cur.q) ask('search', { q: cur.q }); else { cur.view = 'search'; rows.replaceChildren(note(FIND())) } if (tapped) setTimeout(() => findIn.focus({ preventScroll: true }), 60); return }
    ask(k)
  }
  const FIND = () => apple() ? 'Find a song, artist or album. Tapping one opens it in Apple Music.' : 'Find a song, artist, album or playlist.'
  let ft = 0
  findIn.addEventListener('input', () => { clearTimeout(ft); const q = findIn.value.trim(); cur.q = q; ft = setTimeout(() => { if (cur.tab !== 'search') return; if (!q) return rows.replaceChildren(note(FIND())); ask('search', { q }) }, 320) })
  findIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(ft); if (cur.q) ask('search', { q: cur.q }) } })
  on('spotify.list', m => {
    if ((m.app === 'apple') !== apple()) return /* asked before the app changed */
    if (m.what === 'devices') return drawDevices(m)
    if (m.what === 'search' && m.q !== cur.q) return /* an older search answered late */
    cur.lists[m.what] = m; if (m.what === cur.view) draw(m)
  })
  function draw(m) {
    if (m.need) return
    if (m.fail) return rows.replaceChildren(note(m.what === 'playlist' ? 'Spotify only shows the songs of playlists you made or help make. Tap the playlist to play it.' : NAME() + ' did not answer just now. Try again in a moment.'))
    const L = [], uris = l => l.map(x => x.uri)
    if (m.what === 'queue') {
      if (m.now) L.push(head('Now playing'), row(m.now, () => { }, { right: el('span', { class: 'eqs' }, el('i'), el('i'), el('i')) }))
      L.push(head('Up next')); if (!m.items.length) L.push(note('Nothing queued. Spotify plays on from where this song is from.'))
      m.items.forEach((it, i) => L.push(row(it, () => send({ t: 'spotify.play', skip: i + 1 }), { noq: true })))
    } else if (m.what === 'library') {
      L.push(row({ name: 'Liked Songs', sub: (m.liked?.total ?? 0) + ' songs' }, () => ask('liked'), { tile: el('i', { class: 'ri liked' }, svg(ICON.heart)), right: svg(ICON.back, 'schev') }))
      if (m.items.length) L.push(head('Playlists')); else L.push(note('No playlists yet.'))
      m.items.forEach(it => L.push(row(it, () => send({ t: 'spotify.play', uri: it.uri, ctx: true }), { right: '' })))
    } else if (m.what === 'liked') {
      L.push(el('button', { class: 'rback', type: 'button', onclick: e => { e.stopPropagation(); ask('library', { fresh: false }) } }, svg(ICON.back), 'Library'), head('Liked Songs'))
      const l = m.items; l.forEach(it => L.push(row(it, () => send({ t: 'spotify.play', uri: it.uri, uris: uris(l) }))))
      if (!l.length) L.push(note('Songs you like show up here.'))
    } else if (m.what === 'recent') {
      if (!m.items.length) L.push(note('Nothing played lately.'))
      m.items.forEach(it => L.push(row(it, () => send({ t: 'spotify.play', uri: it.uri, from: it.from || undefined }))))
    } else if (m.what === 'search') {
      if (m.items.length) L.push(head('Songs')); m.items.forEach(it => L.push(row(it, () => send({ t: 'spotify.play', uri: it.uri }))))
      const more = [...(m.artists ?? []), ...(m.albums ?? []), ...(m.lists ?? [])]; if (more.length) L.push(head(apple() ? 'Artists and albums' : 'Artists, albums and playlists'))
      more.forEach(it => L.push(row(it, () => send({ t: 'spotify.play', uri: it.uri, ctx: true }), { right: '' })))
      if (!m.items.length && !more.length) L.push(note('Nothing found for "' + m.q + '".'))
    }
    rows.replaceChildren(...L)
  }
  /* ---- Spotify Connect: which device plays */
  function devices(open) { devM.classList.toggle('on', open); devB.setAttribute('aria-expanded', String(open)); if (!open) return
    devM.style.top = Math.round(devB.getBoundingClientRect().bottom - big.getBoundingClientRect().top) / (parseFloat(getComputedStyle(big).zoom) || 1) + 6 + 'px'
    if (!st.linked) { devM.replaceChildren(note('Connect Spotify to switch devices.')); return }
    devM.replaceChildren(note('Looking for devices')); send({ t: 'spotify.list', what: 'devices' }) }
  function drawDevices(m) {
    if (!devM.classList.contains('on')) return
    if (m.need) return devM.replaceChildren(note('Connect Spotify to switch devices.'))
    const l = m.items ?? []; if (!l.length) return devM.replaceChildren(note('No devices awake. Open Spotify on a phone or speaker first.'))
    devM.replaceChildren(head('Play on'), ...l.map(d => el('button', { type: 'button', role: 'menuitem', class: 'dv' + (d.on ? ' on' : ''), disabled: d.locked, onclick: e => { e.stopPropagation(); devices(false); st.device = d; paint(); send({ t: 'spotify.transfer', id: d.id }) } },
      svg(ICON.dev), el('span', {}, el('b', {}, d.here ? 'This PC' : d.name), el('small', {}, d.on ? 'Playing here' : d.type)))))
  }
  on('spotify.player', m => { if (m.none) return; st.device = m.device; if (m.shuffle != null) st.shuffle = m.shuffle; if (m.repeat) st.repeat = m.repeat; paint() })

  /* ---- which size: large when opened; medium while the mouse rests on it (a quarter second, so passing over does nothing) and a
     moment after it leaves; else small (or the round cover, where the pill would sit on a button) */
  let ht = 0, lt0 = 0
  box.addEventListener('pointerenter', () => { clearTimeout(ht); ht = setTimeout(() => { st.hover = true; size() }, st.size === 'medium' || st.size === 'large' ? 0 : 250) })
  const typing = () => box.contains(document.activeElement) && document.activeElement.matches('input,textarea')
  box.addEventListener('pointerleave', () => { clearTimeout(ht); ht = setTimeout(() => { st.hover = false; if (st.sheet && !typing()) sheet(false); size() }, 3000) }) /* back to small 3 s after the mouse moves off it, the full player too */
  addEventListener('blur', () => { if (st.sheet) sheet(false); else if (st.hover || st.focus) { st.hover = false; st.focus = false; size() } }) /* a click in another window (an app): it closes, as a click outside it here does */
  /* and if the "mouse left" news never comes (on the whole-desktop edition's see-through bar window the mouse can leave straight onto an app),
     3 s with no movement over it shrinks it too; never while you type in it or the full player is open */
  let idle = 0; const still = () => { clearTimeout(idle); idle = setTimeout(() => { if (typing() || !(st.hover || st.focus || st.sheet)) return; if (st.sheet) { if (box.matches(':hover')) return still(); sheet(false) } st.hover = false; st.focus = false; if (box.contains(document.activeElement)) document.activeElement.blur(); size() }, 3000) } /* the full player stays while the mouse is still over it */
  for (const k of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'pointerenter']) box.addEventListener(k, still, { passive: true })
  box.addEventListener('focusin', () => { st.focus = true; size() }); box.addEventListener('focusout', e => { if (!box.contains(e.relatedTarget)) { st.focus = false; size() } })
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === box) { e.preventDefault(); sheet(true) } })
  function sheet(o) {
    if (st.sheet === o) return; st.sheet = o; st.open = o; devices(false)
    if (o) { cur.song = st.title; body.scrollTop = 0; tab(cur.tab); if (st.full && !apple()) send({ t: 'spotify.player' }); setTimeout(() => { if (st.sheet && !big.contains(document.activeElement)) big.focus({ preventScroll: true }) }, 380) }
    else { st.focus = false; if (box.contains(document.activeElement)) document.activeElement.blur(); st.linger = true; clearTimeout(lt0); lt0 = setTimeout(() => { st.linger = false; size() }, 520) } /* back to medium first, then small */
    size(); loop()
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && st.sheet) { e.stopPropagation(); e.preventDefault(); if (devM.classList.contains('on')) devices(false); else sheet(false) } }, true)
  addEventListener('pointerdown', e => { if (st.sheet && !box.contains(e.target)) sheet(false); else if (devM.classList.contains('on') && !devM.contains(e.target) && !devB.contains(e.target)) devices(false) }, true)
  function size() {
    const want = st.sheet ? 'large' : st.hover || st.focus || st.linger ? 'medium' : st.rest
    if (want !== st.size) { st.size = want; box.classList.remove('s-disc', 's-small', 's-medium', 's-large'); box.classList.add('s-' + want); box.setAttribute('aria-expanded', String(want === 'large')); loop() }
    morph()
  }

  /* ---- where it sits: just left of the typing bar, centred on it. Where the small pill would sit on a button it rests as its round
     cover; where even that would, it moves above the bar's left end; with nowhere free it fades out rather than cover anything. */
  const PRESS = n => !!n.closest?.('button,a[href],input,select,textarea,summary,label,[role=button],[role=tab],[role=switch],[role=slider],[role=menuitem],[role=option],[tabindex]:not([tabindex="-1"]),#labels>*,#nav>*')
  const pressed = (l, t, r, b) => { for (let i = 0; i <= 5; i++) for (let j = 0; j <= 2; j++) { const x = l + (r - l) * i / 5, y = t + (b - t) * j / 2; if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue
    for (const n of document.elementsFromPoint(x, y)) { if (n === box || box.contains(n)) continue; if (n.id === 'scene' || n === document.body || n === document.documentElement) break; if (PRESS(n)) return true } } return false }
  const at = { x: null, y: null, bot: null, mode: '', tucked: false, hidden: false, why: null }
  const barOf = () => { const b = document.getElementById('bar'); if (!b) return null; if (document.body.classList.contains('askshut') && getComputedStyle(b).visibility !== 'hidden') { const k = document.getElementById('shelf3d'), r = k && rest(k), d = k ? parseFloat(getComputedStyle(k).getPropertyValue('--dockin')) || 0 : 0; if (r && r.width > 40) return new DOMRect(r.left, r.top + d, r.width, r.height - d) } /* the glass, below the room the keys rise into (bar3d.css --dockin) */ /* the typing bar put away (bar3d.js): beside the docked app pill, on its middle line; not where the bar is not drawn (the desktop's page of the split) */ const r = rest(b), cs = getComputedStyle(b), B = document.body.classList; if (r.width < 40 || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < .05 && !B.contains('barhide') && !B.contains('barfade')) return null; return r } /* where the bar stands in its place: hidden, it slides away with the pill (bar3d.js) */
  function place() {
    if (box.classList.contains('dragging')) return /* carried (island.js): the hand has it, nothing puts it back mid-drag */
    if (performance.now() < (window.__askGlideTo || 0)) return /* gliding with the app pill (bar3d.js askGlide): it is already on its way to its new place */
    { const F = S.prefs?.pillFree?.spotify, free = !!F && !(S.prefs?.pillDock ?? []).includes('spotify') && !window.__islandHold?.spotify; box.classList.toggle('free', free)
      if (free) { /* a free pill (dragged off the island onto the screen): where it was let go, its centre kept as a share of the screen, always whole on it */
        if (document.body.classList.contains('full3d')) { at.hidden = true; gone(); return }
        const W = innerWidth, H = innerHeight, cx = Math.max(SMALL.w / 2 + 8, Math.min(W - SMALL.w / 2 - 8, F.x * W)), cy = Math.max(SMALL.h / 2 + 8, Math.min(H - SMALL.h / 2 - 8, F.y * H))
        at.hidden = false; at.x = cx + SMALL.w / 2; at.y = cy; at.bot = cy + SMALL.h / 2; at.mode = 'free'; st.rest = 'small'; at.why = { rest: 'small', mode: 'free', bar: null }
        if (at.tucked) { at.tucked = false; box.classList.remove('tucked') }
        box.style.transform = `translate3d(${Math.round(at.x)}px,${Math.round(at.y)}px,0)`; gone(); size(); return } }
    if (window.__islandHold?.spotify) { at.hidden = true; gone(); return } /* docked in the island: the song lives in its notch (island.js), so the pill steps out of sight */
    if ((S.prefs?.pillDock ?? []).includes('spotify')) {
      const shelf = document.getElementById('shelf3d')?.getBoundingClientRect()
      if (shelf?.width) { at.hidden = false; at.x = shelf.left - 10; at.y = shelf.top + shelf.height / 2; at.bot = shelf.bottom; box.style.transform = `translate3d(${Math.round(at.x)}px,${Math.round(at.y)}px,0)`; gone(); size(); return }
    }
    const r = barOf(); if (!r) { at.hidden = true; gone(); return } at.hidden = false
    const P = 6, cy = (r.top + r.bottom) / 2, up = r.top - GAP - SMALL.h / 2
    const C = [{ x: r.left - GAP, y: cy, bot: r.bottom, rest: 'small', mode: 'side' }, { x: r.left - GAP, y: cy, bot: r.bottom, rest: 'disc', mode: 'side' },
      { x: r.left + SMALL.w, y: up, bot: r.top - GAP, rest: 'small', mode: 'above' }, { x: r.left + DISC, y: up, bot: r.top - GAP, rest: 'disc', mode: 'above' }]
    const w = c => c.rest === 'small' ? SMALL.w : DISC
    const free = c => c.x - w(c) >= 6 && !pressed(c.x - w(c) - P, c.y - SMALL.h / 2 - P, c.x + P, c.y + SMALL.h / 2 + P)
    const c = C.find(free)
    at.why = { rest: c?.rest ?? null, mode: c?.mode ?? null, bar: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] }
    const tuck = !c; if (tuck !== at.tucked) { at.tucked = tuck; box.classList.toggle('tucked', tuck) }
    if (!c) { gone(); return }
    const moved = at.x == null || Math.abs(at.x - c.x) > .5 || Math.abs(at.y - c.y) > .5 || at.bot !== c.bot
    at.x = c.x; at.y = c.y; at.bot = c.bot; at.mode = c.mode; st.rest = c.rest
    if (moved) box.style.transform = `translate3d(${Math.round(c.x)}px,${Math.round(c.y)}px,0)`
    gone(); size()
  }
  const gone = () => { box.hidden = false; box.classList.toggle('gone', !st.here || !!S.prefs && S.prefs.spotify === false || !!at.hidden) }
  /* the bar glides when the view changes: follow it frame by frame while it moves (60 a second at most), then back to a slow look */
  let follow = 0, fl = 0
  const chase = until => { cancelAnimationFrame(follow); const go = n => { if (n - fl >= 15.5) { fl = n; place() } follow = n < until ? requestAnimationFrame(go) : 0 }; follow = requestAnimationFrame(go) }
  const watchBar = () => { const b = document.getElementById('bar'); if (!b || b.__pillWatch) return; b.__pillWatch = 1; b.addEventListener('transitionrun', () => chase(performance.now() + 750)); new ResizeObserver(() => place()).observe(b) }
  addEventListener('resize', () => place())
  setInterval(() => { if (document.hidden) return; watchBar(); if (!st.sheet || at.x == null) place() }, 500)

  /* the shape: width, height, roundness and where its corner sits, on a spring; at most 60 frames a second, and nothing runs once settled */
  const SH = { w: SMALL.w, h: SMALL.h, r: SMALL.h / 2, b: SMALL.h / 2, x: 0 }, V = { w: 0, h: 0, r: 0, b: 0, x: 0 }, T = { ...SH }
  let mraf = 0, mlast = 0, mdraw = 0
  function target() {
    const H = innerHeight, half = (at.bot ?? H - 26) - (at.y ?? H - 56)
    if (st.size === 'large') {
      const free = at.mode === 'free', y = at.y ?? H, k = Math.max(.62, Math.min(1.25, H / 1440, free ? (H - 16) / PHONE.h : ((at.bot ?? H) - 20) / PHONE.h)), w = PHONE.w * k, h = PHONE.h * k, x = Math.max(0, w + 8 - (at.x ?? w))
      card.style.setProperty('--k', k.toFixed(4)); return { w, h, r: PHONE.r * k, b: free ? Math.max(8 - y, Math.min(Math.max(half, h + 8 - y), H - 8 - y)) : half, x: -x } } /* a free pill high on the screen opens downwards: the player is never cut off by the screen's top edge */
    if (st.size === 'medium') { const x = Math.max(0, MED.w + 8 - (at.x ?? MED.w)), b = at.mode === 'free' ? Math.max(half, MED.h + 8 - (at.y ?? H)) : half; return { w: MED.w, h: MED.h, r: 26, b, x: -x } } /* a free pill near the top edge opens downwards, whole on the screen */
    if (st.size === 'disc') return { w: DISC, h: DISC, r: DISC / 2, b: DISC / 2, x: 0 }
    return { w: SMALL.w, h: SMALL.h, r: SMALL.h / 2, b: SMALL.h / 2, x: 0 }
  }
  const drawShape = () => { const s = card.style; s.width = SH.w.toFixed(1) + 'px'; s.height = SH.h.toFixed(1) + 'px'; s.borderRadius = Math.max(0, Math.min(SH.r, SH.w / 2, SH.h / 2)).toFixed(1) + 'px'; s.bottom = (-SH.b).toFixed(1) + 'px'; s.right = SH.x.toFixed(1) + 'px' }
  function morph() {
    Object.assign(T, target())
    if (S.prefs?.calm || document.body.classList.contains('still')) { Object.assign(SH, T); for (const k in V) V[k] = 0; drawShape(); return }
    if (!mraf && Object.keys(SH).some(k => Math.abs(T[k] - SH[k]) > .3)) { mlast = mdraw = performance.now() - 16; mraf = requestAnimationFrame(spring) }
  }
  function spring(n) {
    if (n - mdraw < 15.5) { mraf = requestAnimationFrame(spring); return } /* 60 frames a second at most */
    const dt = Math.min(.034, (n - mlast) / 1000); mlast = n; mdraw = n
    const K = st.size === 'large' ? 190 : 250, C = st.size === 'large' ? 25 : 26; let still = true
    for (const k in SH) { V[k] += ((T[k] - SH[k]) * K - V[k] * C) * dt; SH[k] += V[k] * dt; if (Math.abs(T[k] - SH[k]) > .3 || Math.abs(V[k]) > .3) still = false }
    if (still) { Object.assign(SH, T); for (const k in V) V[k] = 0; drawShape(); mraf = 0; return }
    drawShape(); mraf = requestAnimationFrame(spring)
  }
  drawShape()

  /* ---- several screens: it shows on the one your mouse is on */
  let mouseAt = 0
  addEventListener('pointermove', () => { const n = performance.now(); if (S.screens > 1 && (!st.here || n - mouseAt > 2000)) engine({ t: 'pill.here', s: S.screen || 0 }); mouseAt = n }, { passive: true })
  on('pill.here', m => { st.here = (m.s || 0) === (S.screen || 0); gone() })

  /* ---- the equalisers and the time: 30 frames a second at most, only while music plays and it shows; with nothing playing nothing runs */
  let lraf = 0, lt = 0, tt = 0
  const need = () => !S.lean /* Lean: the music bars rest */ && !document.hidden && !box.classList.contains('gone') && !at.tucked && st.size !== 'disc' && (st.playing || st.bands.some(v => v > .02))
  function loop() { if (!lraf && need()) lraf = requestAnimationFrame(frame) }
  function frame(n) {
    lraf = 0; if (!need()) { tick(); for (const e of eqs) for (const i of e.children) i.style.transform = ''; return } lraf = requestAnimationFrame(frame)
    if (n - lt < 33) return; lt = n
    const k = 1 - Math.exp(-.033 * 14), calm = S.prefs?.calm
    const e = st.size === 'small' ? eqs[0] : st.size === 'medium' ? eqs[1] : null
    if (e) for (let i = 0; i < 4; i++) { const v = st.playing && !calm ? st.bands[i] : 0; e.children[i].style.transform = `scaleY(${(.18 + v * .82).toFixed(3)})` }
    for (let i = 0; i < 4; i++) st.bands[i] *= 1 - k * .35
    if (n - tt > (st.size === 'small' ? 1000 : 250)) { tt = n; tick() }
  }
  document.addEventListener('visibilitychange', loop)
  paint(); place(); tab('queue')
  return window.__pill = {
    /* the beat Spotify is playing, as the shape hears it: four bars from the 24 bands */
    beat(m) { const f = m?.f; if (!Array.isArray(f) || f.length < 24) return; const g = [[0, 4], [4, 10], [10, 17], [17, 24]]; for (let i = 0; i < 4; i++) { let s = 0; for (let j = g[i][0]; j < g[i][1]; j++) s += f[j]; const v = Math.min(1, s / (g[i][1] - g[i][0]) * 1.6); st.bands[i] = Math.max(st.bands[i], v) } loop() },
    spot: () => { const r = barOf(); return r ? { x: r.left - GAP - SMALL.w / 2, y: (r.top + r.bottom) / 2 } : null }, /* the fixed place beside the bar (island.js: a free pill let go near it snaps back there) */
    state: st, send, place, why: () => ({ ...at.why, size: st.size, tucked: at.tucked, running: { morph: !!mraf, eq: !!lraf, follow: !!follow } }), sheet, tab, shape: () => ({ ...SH }),
    hover: on => { st.hover = !!on; size() }, /* for tests: what resting the mouse on it does */
  }
}
