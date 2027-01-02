// The island opened: the notch stretches into a panel with a row of tabs at its top, as windrobe's does: music, volume for every app,
// today's tasks, the clipboard, a shelf for files, the pinned apps (island-tools.js builds all but the music), and quick settings
// (island-quick.js: Wi-Fi, Bluetooth, the volume... what the bar's Wi-Fi and sound key held; tapping the Wi-Fi or volume chip opens it).
//   - it opens when the pointer comes to the notch (or the top edge just beside it) and rests a moment, and closes a moment after it
//     leaves; "Open when the pointer comes" off (islandHoverOpen): only a click opens it. A click on the notch keeps it open until a click
//     elsewhere or Esc. The chips keep their own clicks (islandPin), as before.
//   - files dragged onto the notch open the shelf, and drop there.
//   - switching tabs, the surface stretches to the new tab's height on the same spring, the new tab's pieces come in one after another and
//     the glow crossfades to the tab's colour (the music's is its cover's).
// Nothing runs while it is shut but the pointer's own events.
import { el, engine, clock } from './link.js'
import { bringDiscord } from './island-call.js'
import { calm, ease } from './motion.js'
import { glyph, G } from './island-face.js'
import { tools, TG } from './island-tools.js'
import { quickTab, QG } from './island-quick.js'
import { spotifySheet } from './spotify-sheet.js'

const W = 500, HEAD = 46
const LIST = [['music', 'Music', null], ['volume', 'Volume for each app', '140,150,255'], ['tasks', 'Today\'s tasks', '110,215,160'], ['clip', 'Clipboard', '190,150,255'], ['shelf', 'Shelf: files held for later', '90,180,255'], ['apps', 'Pinned apps', '200,205,220'], ['quick', 'Quick settings', '120,190,255']]
const mmss = s => !(s >= 0) ? '0:00' : Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')

// ctx: { box, face, glance, on(), here(id), prefs(), keep(p), say(text), draw() }
export function tabs(ctx) {
  const { box, face } = ctx
  document.head.append(el('link', { rel: 'stylesheet', href: new URL('./island-tabs.css', import.meta.url).href }))
  const T = tools({ prefs: ctx.prefs, keep: ctx.keep, relayout: () => setTimeout(() => ctx.draw(), 0), glance: v => ctx.glance.card(v), say: ctx.say, resized: () => size() })
  const QT = quickTab({ resized: () => size(), shut: () => shut(), showing: () => open && tab === 'quick' })
  let open = false, kept = false, tab = 'music', hovered = false, dwell = 0, leave = 0, body = null, built = null, tick = 0
  const M = ctx.glance.M, pos = ctx.glance.pos

  let dragged = false /* a press that became a drag: its click does not count */
  const tabBtns = LIST.map(([id, label]) => el('button', { class: 'ttab', type: 'button', 'data-tab': id, title: label, 'aria-label': label, role: 'tab', onclick: e => { e.stopPropagation(); if (!dragged) show(id) } }, glyph(TG[id] ?? QG[id])))
  // the notch's own items, each with its spot here too (the notch opens under the pointer, so its chips are never what is clicked):
  // Discord brings the Discord app, Wi-Fi and the volume open the Quick settings tab, the clock opens the calendar. The song is its tab
  const sb = (k, label, fn) => el('button', { class: 'tsb', type: 'button', 'data-k': k, title: label, 'aria-label': label, onclick: e => { e.stopPropagation(); if (!dragged) fn() } })
  const stat = { disc: sb('discord', 'Discord', () => { shut(); bringDiscord() }), wifi: sb('wifi', 'Wi-Fi: quick settings', () => show('quick')), vol: sb('vol', 'Volume: quick settings', () => show('quick')), time: sb('time', 'Calendar', () => { shut(); setTimeout(() => window.__quick?.show?.('cal'), calm() ? 0 : 60) }) }
  stat.disc.append(glyph(G.discord))
  /* the notch opens under the pointer, so its Spotify and Discord are never there to pull: in the opened island the Music tab and the Discord
     button are their handles. Pressed and dragged, the item tears off as from the notch (island-drag.js) and lands as its own pill or on the
     bar; a plain press is still a click. Pulled, the panel stays open until it lands; landed away, it shuts */
  const handle = (n, id) => n.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !open || !ctx.here(id) || !ctx.drag) return
    ctx.drag(id, e, n, { lift: l => { if (l) dragged = true; else setTimeout(() => { dragged = false }, 0) }, landed: () => shut() })
  })
  handle(tabBtns[0], 'spotify'); handle(stat.disc, 'discord')
  tabBtns[0].title = 'Music: drag to take Spotify off the island'; stat.disc.title = 'Discord: drag to take it off the island'
  const strip = el('div', { class: 'tstat' }, stat.disc, stat.time) /* Wi-Fi and the volume are the Quick settings tab's own (no second copy here) */
  function paintStrip() {
    const Q = window.__quick?.island?.state?.() ?? {}, w = Q.wifi, o = Q.sound?.output
    stat.disc.hidden = !ctx.here('discord')
    stat.wifi.replaceChildren(glyph(w?.on === false ? QG.wifiOff : QG.wifi(w?.state === 'connected' ? 3 : 0))); stat.wifi.title = 'Wi-Fi: ' + (w?.state === 'connected' ? (w.ssid || 'connected') : w?.on === false ? 'off' : 'not connected') + '. Quick settings'
    stat.vol.replaceChildren(glyph(o?.muted ? QG.mute : QG.speaker(2)), el('small', {}, o ? (o.muted ? 'Muted' : Math.round(o.volume ?? 0) + '%') : ''))
    stat.time.textContent = clock(Date.now())
  }
  const head = el('div', { class: 'ttabs', role: 'tablist' }, ...tabBtns, strip)
  const holder = el('div', { class: 'tbody' })
  const panel = el('div', { class: 'gcard gpanel' }, head, holder)
  const hot = el('i', { class: 'ihot', 'aria-hidden': 'true' }) /* the top edge beside the notch: the pointer coming there counts as coming to the notch */
  box.append(hot)

  // ---- music
  let mb = null, SS = null
  function music() {
    const btn = (g, label, fn, cls = '') => el('button', { class: 'gbtn ' + cls, type: 'button', title: label, 'aria-label': label, onclick: e => { e.stopPropagation(); fn() } }, glyph(g))
    SS ??= spotifySheet({ calm, resized: () => size(), showing: () => open && tab === 'music' }) /* devices, DJ, volume, Up next, Library, Search, Recent: the pill's sheet, compact */
    if (!M.on || !M.title) return { node: el('div', { class: 'tmusic' }, el('div', { class: 'tidle' }, el('span', { class: 'gart big st' }, glyph(G.note)), el('span', { class: 'gtx st' }, el('b', {}, 'Nothing playing'), el('span', {}, 'Spotify')), el('span', { class: 'gmbtns st' }, btn(G.play, 'Play', () => engine({ t: 'spotify.start' }), 'main'))), SS.node), h: () => 76 + SS.h(), after: () => SS.shown() }
    const play = btn(M.playing ? G.pause : G.play, M.playing ? 'Pause' : 'Play', () => { M.pos = pos(); M.at = performance.now(); M.playing = !M.playing; engine({ t: 'media.do', what: 'toggle' }); paintMusic() }, 'main')
    mb = { art: el('span', { class: 'gart big st' }, M.art ? el('img', { src: M.art, alt: '' }) : glyph(G.note)), title: el('b', {}, M.title), who: el('span', {}, M.artist || 'Spotify'), play, fill: el('i'), now: el('small', {}, mmss(pos())), end: el('small', {}, mmss(M.dur)) }
    const node = el('div', { class: 'tmusic' },
      el('div', { class: 'gmtop' }, mb.art, el('span', { class: 'gtx st' }, mb.title, mb.who), el('span', { class: 'gmbtns st' }, btn(G.prev, 'Previous', () => engine({ t: 'media.do', what: 'prev' })), play, btn(G.next, 'Next', () => engine({ t: 'media.do', what: 'next' })))),
      el('div', { class: 'gmbar st' }, mb.now, el('span', { class: 'gmtrack' }, mb.fill), mb.end), SS.node)
    return { node, h: () => 112 + SS.h(), after: () => { paintMusic(); SS.shown() } }
  }
  function paintMusic() {
    if (!mb || !mb.fill.isConnected) return
    mb.title.textContent = M.title; mb.who.textContent = M.artist || 'Spotify'
    const im = mb.art.querySelector('img'); if (M.art && im && im.getAttribute('src') !== M.art) im.src = M.art
    mb.play.replaceChildren(glyph(M.playing ? G.pause : G.play)); mb.play.title = M.playing ? 'Pause' : 'Play'; mb.play.setAttribute('aria-label', mb.play.title)
    const p = pos(), f = M.dur > 0 ? Math.min(1, p / M.dur) : 0
    mb.fill.getAnimations().forEach(a => a.cancel()); mb.fill.style.transform = `scaleX(${f})`
    if (M.playing && M.dur > 0 && !calm()) mb.fill.animate([{ transform: `scaleX(${f})` }, { transform: 'scaleX(1)' }], { duration: Math.max(0, (M.dur - p) * 1000), easing: 'linear', fill: 'forwards' }) /* the line runs on by itself */
    mb.now.textContent = mmss(p); mb.end.textContent = mmss(M.dur)
    clearInterval(tick); tick = 0; if (M.playing) tick = setInterval(() => { if (!mb?.now.isConnected) { clearInterval(tick); tick = 0; return } mb.now.textContent = mmss(pos()); if (calm()) mb.fill.style.transform = `scaleX(${M.dur > 0 ? Math.min(1, pos() / M.dur) : 0})` }, 1000)
  }

  // ---- showing a tab
  const build = id => id === 'music' ? music() : id === 'quick' ? QT.tab() : T[id]()
  const glowOf = id => id === 'music' ? M.glow || '30,215,96' : LIST.find(l => l[0] === id)[2]
  function show(id, keep) {
    if (!ctx.on()) return
    if (keep) kept = true
    const switching = open && id !== tab
    tab = id; open = true; paintStrip()
    for (const b of tabBtns) { const on = b.dataset.tab === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)) }
    const old = holder.firstElementChild
    built = build(id); body = built.node
    if (old && switching && !calm()) { old.classList.add('gone'); old.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-4px)' }], { duration: 110, easing: 'ease-in', fill: 'forwards' }).onfinish = () => old.remove() } else old?.remove()
    holder.append(body)
    face.show({ kind: 'panel', node: panel, w: W, h: HEAD + built.h() + 12, top: 0, glow: glowOf(id) })
    if (switching || face.kind() === 'panel') stagger(body)
    built.after?.()
  }
  function stagger(node) {
    const parts = [...node.querySelectorAll('.st')]
    if (calm()) return
    const e = ease(420, 26)
    parts.forEach((p, i) => p.animate([{ opacity: 0, transform: 'translateY(7px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: e.duration, easing: e.easing, delay: 60 + i * 35, fill: 'backwards' }))
  }
  /* the tab's contents changed size (a task added, the mixer read): the surface follows */
  function size() { paintStrip(); if (!open || face.kind() !== 'panel' || !built) return; face.show({ kind: 'panel', node: panel, w: W, h: HEAD + built.h() + 12, top: 0, glow: glowOf(tab) }) }
  function shut() {
    if (!open) return; open = false; kept = false; clearInterval(tick); tick = 0
    if (box.contains(document.activeElement)) document.activeElement.blur()
    if (face.kind() === 'panel') face.show(null)
  }
  const first = () => ctx.here('spotify') && M.on && M.title ? 'music' : tab

  // ---- the pointer, the keyboard, files
  const hoverOpen = () => ctx.prefs()?.islandHoverOpen !== false
  const busy = () => !!document.querySelector('#island .dragging, #island .ighost, #discordpill.dragging, #pill.dragging')
  box.addEventListener('pointerenter', () => {
    hovered = true; clearTimeout(leave); clearTimeout(dwell)
    if (!hoverOpen() || open) return
    dwell = setTimeout(() => { if (hovered && !busy() && !open && (!face.kind() || face.kind() === 'track')) show(first()) }, 160)
  })
  box.addEventListener('pointerdown', () => clearTimeout(dwell)) /* a press on the notch means a click or a drag, not a look: it does not open by itself */
  box.addEventListener('pointerleave', () => {
    hovered = false; clearTimeout(dwell)
    if (!open || kept) return
    leave = setTimeout(function go() { if (busy()) { leave = setTimeout(go, 200); return } if (!hovered && !kept && !document.activeElement?.closest?.('#island input, #island textarea')) shut() }, 420) /* only typing there keeps it open: a tab just clicked does not */
  })
  /* a click on the notch itself (not on one of its items): open, and stay open */
  box.addEventListener('click', e => { if (e.target.closest('.ichip,.inow,.idisc,.isw,.gcard,button,input')) return; if (open) { kept = true; return } show(first(), true) })
  addEventListener('pointerdown', e => { if (open && !box.contains(e.target)) { kept = false; if (!hovered) shut() } }, true)
  addEventListener('keydown', e => { if (e.key === 'Escape' && open) { e.stopPropagation(); shut() } }, true)
  box.addEventListener('dragenter', e => { if (!e.dataTransfer?.types?.includes('Files')) return; e.preventDefault(); if (!open || tab !== 'shelf') show('shelf', true) })
  box.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } })
  box.addEventListener('drop', e => { if (!e.dataTransfer?.files?.length) return; e.preventDefault(); T.take([...e.dataTransfer.files]) })

  return {
    show, shut, open: () => open, tab: () => tab, hovered: () => hovered, kept: () => kept,
    media: () => { if (open && tab === 'music') { if ((!!mb?.fill.isConnected) !== (M.on && !!M.title)) show('music'); else paintMusic(); face.glow(glowOf('music')) } },
    after: () => { const was = open; if (was || (hovered && hoverOpen() && !busy())) { open = false; show(was ? tab : first()) } }, /* a card that interrupted it went: back to the panel while the pointer is still there */
    take: f => T.take(f)
  }
}
