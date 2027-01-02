/* The Spotify (or Apple Music) sheet, compact, for the island's Music tab: what the pill's large player has below its controls.
   A row for the device that plays (Spotify Connect), Spotify's DJ, Like and the volume; then Up next, Library (Liked Songs and
   playlists), Search and Recent, each a short list that scrolls inside. Tapping a row plays it; a song or episode also goes to the end
   of Up next (the button on the right, a right-click, or Q). Not signed in: Connect Spotify (the person's own app key, as the pill asks).
   With Apple Music: Search only (a row opens it in Apple Music), and Open / Hide for its window in place of the devices and DJ.
   It speaks only to the engine (the same messages as the pill: spotify.list, .play, .queue, .transfer, .dj, .like, .login, media.do);
   nothing of it goes to Tiffany or any AI, and Spotify's mark stays beside its data. No lyrics. */
import { engine, on, el } from './link.js'

const NS = 'http://www.w3.org/2000/svg'
export const ICON = {
  heart: 'M12 20.3 10.6 19C5.6 14.5 2.5 11.7 2.5 8.3 2.5 5.6 4.6 3.5 7.3 3.5c1.6 0 3.1.7 4.1 1.9 1-1.2 2.5-1.9 4.1-1.9 2.7 0 4.8 2.1 4.8 4.8 0 3.4-3.1 6.2-8.1 10.7z',
  heartO: 'M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z',
  vol: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15.3 8.6a4.8 4.8 0 0 1 0 6.8l-1-1a3.4 3.4 0 0 0 0-4.8zM17.6 6.3a8 8 0 0 1 0 11.4l-1-1a6.6 6.6 0 0 0 0-9.4z',
  mute: 'M4 9.5h3.5L12 5.5v13l-4.5-4H4zM15 9.6l1-1 2.4 2.4 2.4-2.4 1 1-2.4 2.4 2.4 2.4-1 1-2.4-2.4-2.4 2.4-1-1 2.4-2.4z',
  back: 'M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z',
  qadd: 'M14 10H2v2h12v-2zm0-4H2v2h12V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM2 16h8v-2H2v2z',
  qok: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  dev: 'M4 6h18V4H4c-1.1 0-2 .9-2 2v11H0v3h14v-3H4V6zm19 2h-6c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h6c.55 0 1-.45 1-1V9c0-.55-.45-1-1-1zm-1 9h-4v-7h4v7z',
  find: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
}
/* Spotify's icon, as Spotify draws it: never stretched, never recoloured other than Spotify Green, no effects on it */
export const MARK = 'M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z'
export const NOTE = 'M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z' /* Apple Music: a plain note, not Apple's own logo */
export const svg = (d, cls) => { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); p.setAttribute('d', d); s.append(p); return s }
export const time = s => !(s >= 0) ? '0:00' : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')

/* the sizes, fixed so the island's surface does not jump between tabs: the lists scroll inside */
const CTL = 34, TABS = 30, LIST = 206, GAP = 8, CONN = 104
export const TABLIST = [['queue', 'Up next'], ['library', 'Library'], ['search', 'Search'], ['recent', 'Recent']]

/* o: { calm(), resized(), showing() } */
export function spotifySheet(o = {}) {
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./spotify-sheet.css', import.meta.url).href }))
  const send = m => engine(m)
  const st = { app: 'spotify', on: false, title: '', linked: false, full: false, vol: null, mute: false, liked: null, device: null, dj: false, playing: false }
  const apple = () => st.app === 'apple', NAME = () => apple() ? 'Apple Music' : 'Spotify', ready = () => apple() || st.full
  const cur = { tab: 'queue', view: 'queue', lists: {}, q: '', song: '', devs: false }
  const press = (n, fn) => { n.addEventListener('click', e => { e.stopPropagation(); fn(e) }); return n }
  const bump = n => { if (o.calm?.()) return; n.classList.remove('sspop'); void n.offsetWidth; n.classList.add('sspop') }

  /* ---- the row of controls */
  const devB = press(el('button', { class: 'ssb ssdev', type: 'button', title: 'Play on another device', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, svg(ICON.dev), el('span', {}, 'This PC')), () => devices(!cur.devs))
  const opn = press(el('button', { class: 'ssb ssopn', type: 'button', title: 'Open the Apple Music app' }, el('span', {}, 'Open Apple Music')), () => send({ t: 'apple.open' }))
  const hid = press(el('button', { class: 'ssb ssopn', type: 'button', title: 'Hide the Apple Music window. The music plays on; Open brings it back' }, el('span', {}, 'Hide')), () => send({ t: 'apple.hide' }))
  const dj = press(el('button', { class: 'ssb ssdj', type: 'button', 'aria-label': 'Spotify DJ', 'aria-pressed': 'false', title: "Spotify's AI DJ" }, el('span', {}, 'DJ')), () => {
    if (!st.full) return nudge()
    bump(dj); st.dj = !st.dj
    if (st.dj) send({ t: 'spotify.dj' }); else if (st.playing) send({ t: 'media.do', what: 'toggle' }) /* the lit DJ tapped again: it stops */
    paint()
  })
  const like = press(el('button', { class: 'ssb ssic sslike', type: 'button', 'aria-label': 'Like', title: 'Like' }, svg(ICON.heartO)), () => { if (!st.full) return nudge(); bump(like); st.liked = !st.liked; paint(); send({ t: 'spotify.like' }) })
  const mute = press(el('button', { class: 'ssb ssic', type: 'button', 'aria-label': 'Mute', title: 'Mute' }, svg(ICON.vol)), () => send({ t: 'media.do', what: 'mute' }))
  const vol = el('input', { type: 'range', min: 0, max: 100, step: 1, class: 'ssvol', 'aria-label': 'Spotify volume' })
  let vt = 0
  vol.addEventListener('input', () => { st.vol = +vol.value / 100; vol.style.setProperty('--f', vol.value + '%'); mute.replaceChildren(svg(st.vol === 0 ? ICON.mute : ICON.vol)); clearTimeout(vt); vt = setTimeout(() => send({ t: 'media.do', what: 'vol', v: st.vol }), 40) })
  for (const b of [dj, like]) b.addEventListener('animationend', () => b.classList.remove('sspop'))
  const ctl = el('div', { class: 'ssctl st' }, devB, opn, hid, dj, like, el('span', { class: 'ssvolw' }, mute, vol))

  /* ---- the tabs, with Spotify's mark beside its data */
  const brand = el('span', { class: 'ssbrand', title: 'Music data from Spotify' }, svg(MARK, 'mark'), el('span', {}, 'Spotify'))
  const tabs = el('div', { class: 'sstabs st', role: 'tablist' }, ...TABLIST.map(([k, n]) => press(el('button', { type: 'button', role: 'tab', 'data-k': k }, n), () => tab(k, true))), brand)
  const findIn = el('input', { type: 'search', class: 'ssfind', placeholder: 'Songs, artists, albums, playlists', 'aria-label': 'Search Spotify', spellcheck: 'false', autocomplete: 'off' })
  const findBox = el('label', { class: 'ssfindbox', hidden: true }, svg(ICON.find), findIn)
  const rows = el('div', { class: 'ssrows', role: 'list' })
  const list = el('div', { class: 'sslist st' }, findBox, rows)
  const connect = el('div', { class: 'ssconn st', hidden: true }, svg(MARK, 'mark'), el('p', {}, 'Connect Spotify for your library, search, Up next, Like and DJ. It uses your own free Spotify app key.'), press(el('button', { type: 'button', class: 'ssgo' }, 'Connect Spotify'), () => send({ t: 'spotify.login' })))
  const node = el('div', { class: 'ssheet' }, ctl, tabs, list, connect)
  const nudge = () => { connect.classList.remove('nudge'); if (!o.calm?.()) { void connect.offsetWidth; connect.classList.add('nudge') } }

  function paint() {
    const a = apple(), need = !a && !st.full
    node.classList.toggle('apple', a); node.classList.toggle('nolink', need)
    devB.hidden = dj.hidden = like.hidden = a; opn.hidden = hid.hidden = !a
    devB.querySelector('span').textContent = st.device && !st.device.here ? st.device.name : 'This PC'
    dj.classList.toggle('on', st.dj); dj.setAttribute('aria-pressed', String(st.dj))
    like.classList.toggle('on', !!st.liked); like.replaceChildren(svg(st.liked ? ICON.heart : ICON.heartO)); like.title = st.liked ? 'Liked: tap to remove' : 'Like'; like.setAttribute('aria-label', like.title)
    vol.disabled = st.vol == null; if (st.vol != null && document.activeElement !== vol) { vol.value = Math.round(st.vol * 100); vol.style.setProperty('--f', vol.value + '%') }
    mute.replaceChildren(svg(st.mute || st.vol === 0 ? ICON.mute : ICON.vol)); vol.setAttribute('aria-label', NAME() + ' volume')
    brand.hidden = a
    tabs.hidden = list.hidden = need; connect.hidden = !need
    for (const b of tabs.querySelectorAll('[role=tab]')) b.hidden = a && b.dataset.k !== 'search'
  }
  const h = () => CTL + GAP + (!apple() && !st.full ? CONN : TABS + GAP + LIST)

  /* ---- what is playing (the same 'media' news the pill hears) */
  on('media', m => {
    const wasFull = st.full, wasApp = st.app, wasOn = st.on
    st.app = m.app === 'apple' ? 'apple' : 'spotify'
    Object.assign(st, { on: !!m.on, title: m.title ?? '', playing: !!m.playing, vol: m.vol ?? null, mute: !!m.mute, linked: !!m.linked, full: !!m.full, liked: m.liked ?? null })
    if (st.app !== wasApp) { cur.lists = {}; cur.q = findIn.value = ''; cur.devs = false; findIn.placeholder = apple() ? 'Songs, artists, albums' : 'Songs, artists, albums, playlists'; findIn.setAttribute('aria-label', 'Search ' + NAME()); rows.replaceChildren(); cur.tab = apple() ? 'search' : 'queue' }
    const grew = wasFull !== st.full || wasApp !== st.app
    paint(); if (grew) o.resized?.()
    if (!o.showing?.()) return
    if ((st.full && !wasFull) || st.app !== wasApp) { cur.lists = {}; tab(cur.tab) } /* just signed in, or the other app: fill the tab */
    else if (st.full && !apple() && cur.view === 'queue' && m.on && wasOn && st.title !== cur.song) { cur.song = st.title; ask('queue') } /* the song changed: so did what is up next */
  })
  on('spotify.player', m => { if (m.none) return; st.device = m.device ?? null; paint() })

  /* ---- the rows */
  const ART = new Map()
  const pic = (u, round) => { const i = el('img', { class: 'ri' + (round ? ' round' : ''), alt: '', draggable: 'false' }); if (u) { i.dataset.src = u; if (ART.has(u)) i.src = ART.get(u) } return i }
  on('spotify.art', m => { for (const u in m.art ?? {}) ART.set(u, m.art[u]); if (ART.size > 500) for (const k of [...ART.keys()].slice(0, 100)) ART.delete(k); for (const i of rows.querySelectorAll('img[data-src]')) if (!i.getAttribute('src') && ART.has(i.dataset.src)) i.src = ART.get(i.dataset.src) })
  const canQ = (it, extra) => /^spotify:(track|episode):/.test(it.uri ?? '') && !extra?.noq && extra?.right === undefined
  const qwait = new Map()
  const toQueue = (it, r) => { if (r.classList.contains('qing')) return; r.classList.remove('qd'); r.classList.add('qing'); qwait.set(it.uri, r); send({ t: 'spotify.queue', uri: it.uri }); setTimeout(() => { if (qwait.get(it.uri) === r) { qwait.delete(it.uri); r.classList.remove('qing') } }, 8000) }
  const played = () => { if (st.dj) { st.dj = false; paint() } }
  const row = (it, fn, extra) => { const q = canQ(it, extra), r = el('button', { class: 'srow' + (q ? ' canq' : ''), type: 'button', role: 'listitem', title: it.name + (it.sub ? ' · ' + it.sub : ''), onclick: e => { e.stopPropagation(); rows.querySelectorAll('.srow.snow').forEach(x => x.classList.remove('snow')); e.currentTarget.classList.add('snow'); fn() },
    oncontextmenu: q ? e => { e.preventDefault(); e.stopPropagation(); toQueue(it, r) } : null, onkeydown: q ? e => { if (e.key === 'q' || e.key === 'Q') { e.preventDefault(); toQueue(it, r) } } : null },
    extra?.tile ?? pic(it.img, it.round), el('span', { class: 'rt' }, el('b', {}, it.name), el('small', {}, it.sub || '')),
    el('span', { class: 'rd' }, q ? [el('span', { class: 'rdur' }, it.dur ? time(it.dur) : ''), el('span', { class: 'qadd', role: 'button', 'aria-label': 'Add to queue', title: 'Add to queue', onclick: e => { e.stopPropagation(); toQueue(it, r) } }, svg(ICON.qadd), svg(ICON.qok, 'qok'))] : extra?.right ?? (it.dur ? time(it.dur) : ''))); return r }
  on('spotify.queued', m => { const r = qwait.get(m.uri); qwait.delete(m.uri); if (r) { r.classList.remove('qing'); if (!m.fail) { r.classList.add('qd'); setTimeout(() => r.classList.remove('qd'), 1800) } } if (m.fail) return; delete cur.lists.queue; if (o.showing?.() && cur.view === 'queue') setTimeout(() => ask('queue'), 400) })
  const play = m => { played(); send({ t: 'spotify.play', ...m }) }
  const head = t => el('div', { class: 'rh' }, t)
  const note = t => el('div', { class: 'rn' }, t)
  const ghosts = () => rows.replaceChildren(...Array.from({ length: 4 }, () => el('div', { class: 'srow ghost', 'aria-hidden': 'true' }, el('i'), el('span', { class: 'rt' }, el('b'), el('small')))))
  function ask(what, extra = {}) { cur.view = what; if (cur.lists[what] && extra.fresh === false) return draw(cur.lists[what]); if (cur.lists[what] && (what !== 'search' || cur.lists[what].q === extra.q)) draw(cur.lists[what]); else ghosts(); send({ t: 'spotify.list', what, ...extra }) }
  function tab(k, tapped) {
    cur.tab = k; cur.devs = false; devB.setAttribute('aria-expanded', 'false'); devB.classList.remove('on')
    for (const b of tabs.querySelectorAll('[role=tab]')) { const on = b.dataset.k === k; b.setAttribute('aria-selected', String(on)); b.classList.toggle('on', on) }
    findBox.hidden = !ready() || k !== 'search'
    if (!ready()) return
    rows.scrollTop = 0; list.scrollTop = 0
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
    if (m.need) return
    if (m.what === 'search' && m.q !== cur.q) return /* an older search answered late */
    cur.lists[m.what] = m; if (m.what === cur.view && !cur.devs) draw(m)
  })
  function draw(m) {
    if (m.fail) return rows.replaceChildren(note(m.what === 'playlist' ? 'Spotify only shows the songs of playlists you made or help make. Tap the playlist to play it.' : NAME() + ' did not answer just now. Try again in a moment.'))
    const L = [], uris = l => l.map(x => x.uri), items = m.items ?? []
    if (m.what === 'queue') {
      if (m.now) L.push(head('Now playing'), row(m.now, () => { }, { right: el('span', { class: 'eqs' }, el('i'), el('i'), el('i')) }))
      L.push(head('Up next')); if (!items.length) L.push(note('Nothing queued. Spotify plays on from where this song is from.'))
      items.forEach((it, i) => L.push(row(it, () => play({ skip: i + 1 }), { noq: true })))
    } else if (m.what === 'library') {
      L.push(row({ name: 'Liked Songs', sub: (m.liked?.total ?? 0) + ' songs' }, () => ask('liked'), { tile: el('i', { class: 'ri liked' }, svg(ICON.heart)), right: svg(ICON.back, 'schev') }))
      if (items.length) L.push(head('Playlists')); else L.push(note('No playlists yet.'))
      items.forEach(it => L.push(row(it, () => play({ uri: it.uri, ctx: true }), { right: '' })))
    } else if (m.what === 'liked') {
      L.push(press(el('button', { class: 'rback', type: 'button' }, svg(ICON.back), 'Library'), () => ask('library', { fresh: false })), head('Liked Songs'))
      items.forEach(it => L.push(row(it, () => play({ uri: it.uri, uris: uris(items) }))))
      if (!items.length) L.push(note('Songs you like show up here.'))
    } else if (m.what === 'recent') {
      if (!items.length) L.push(note('Nothing played lately.'))
      items.forEach(it => L.push(row(it, () => play({ uri: it.uri, from: it.from || undefined }))))
    } else if (m.what === 'search') {
      if (items.length) L.push(head('Songs')); items.forEach(it => L.push(row(it, () => play({ uri: it.uri }))))
      const more = [...(m.artists ?? []), ...(m.albums ?? []), ...(m.lists ?? [])]; if (more.length) L.push(head(apple() ? 'Artists and albums' : 'Artists, albums and playlists'))
      more.forEach(it => L.push(row(it, () => play({ uri: it.uri, ctx: true }), { right: '' })))
      if (!items.length && !more.length) L.push(note('Nothing found for "' + m.q + '".'))
    } else return
    rows.replaceChildren(...L); rise()
  }
  /* the rows come in one after another on the island's spring (Less motion: they are just there) */
  function rise() {
    if (o.calm?.() || !o.showing?.()) return
    const l = [...rows.children].slice(0, 8)
    l.forEach((r, i) => r.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'linear(0,.24,.6,.88,1.02,1.04,1.02,1,1)', delay: i * 24, fill: 'backwards' }))
  }

  /* ---- Spotify Connect: which device plays. The list shows where the rows are; a tab brings the rows back */
  function devices(open) {
    cur.devs = open; devB.setAttribute('aria-expanded', String(open)); devB.classList.toggle('on', open)
    if (!open) return tab(cur.tab)
    if (!st.full) { cur.devs = false; devB.setAttribute('aria-expanded', 'false'); devB.classList.remove('on'); return nudge() }
    findBox.hidden = true; rows.replaceChildren(note('Looking for devices')); send({ t: 'spotify.list', what: 'devices' })
  }
  function drawDevices(m) {
    if (!cur.devs) return
    if (m.need) return rows.replaceChildren(note('Connect Spotify to switch devices.'))
    const l = m.items ?? []; if (!l.length) return rows.replaceChildren(note('No devices awake. Open Spotify on a phone or speaker first.'))
    rows.replaceChildren(head('Play on'), ...l.map(d => press(el('button', { type: 'button', role: 'menuitem', class: 'srow dv' + (d.on ? ' on' : ''), disabled: d.locked, 'data-id': d.id },
      el('i', { class: 'ri dvi' }, svg(ICON.dev)), el('span', { class: 'rt' }, el('b', {}, d.here ? 'This PC' : d.name), el('small', {}, d.on ? 'Playing here' : d.type || '')), el('span', { class: 'rd' })),
    () => { st.device = d; send({ t: 'spotify.transfer', id: d.id }); devices(false); paint() })))
    rise()
  }

  paint()
  return {
    node, h,
    /* the Music tab came into view: fill the tab (and ask which device plays) */
    shown() { paint(); cur.song = st.title; if (cur.devs) devices(true); else tab(apple() ? 'search' : cur.tab); if (st.full && !apple()) send({ t: 'spotify.player' }) },
    state: () => ({ ...st, tab: cur.tab, view: cur.view })
  }
}
