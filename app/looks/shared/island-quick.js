// The island's Quick settings tab: what the bar's Wi-Fi and sound key used to hold, in the island's own look. Wi-Fi, Bluetooth, airplane
// mode, night light, quiet hours, the microphone, the power mode and the battery as tiles to tap; the volume (with mute and which speakers
// play) and each screen's brightness as sliders. quick.js keeps the state and sends every request (window.__quick.island), notes.js
// switches quiet hours; nothing here is worked out twice. A tile's arrow opens the full quick settings panel on its page (the networks in
// range, the Bluetooth devices, the speakers, the power modes); "All settings" opens it whole.
//   - a tile switched lights at once (the core's answer follows) and gives a small springy thump; Less motion: it only lights.
//   - a slider under the hand is never redrawn from a reading that arrives mid-drag.
import { el } from './link.js'
import { calm, go as spring } from './motion.js'
import { glyph } from './island-face.js'

const S = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"'
export const QG = {
  quick: `<rect x="1.8" y="2.6" width="12.4" height="4.4" rx="2.2" ${S}/><circle cx="11.9" cy="4.8" r="1.2" fill="currentColor"/><rect x="1.8" y="9" width="12.4" height="4.4" rx="2.2" ${S}/><circle cx="4.1" cy="11.2" r="1.2" fill="currentColor"/>`,
  wifi: l => `<circle cx="8" cy="12.6" r="1" fill="currentColor"/><path ${S} d="M5.7 10.3a3.3 3.3 0 0 1 4.6 0" stroke-opacity="${l > 0 ? 1 : .35}"/><path ${S} d="M3.6 8.2a6.2 6.2 0 0 1 8.8 0" stroke-opacity="${l > 1 ? 1 : .35}"/><path ${S} d="M1.6 6.1a9 9 0 0 1 12.8 0" stroke-opacity="${l > 2 ? 1 : .35}"/>`,
  wifiOff: `<circle cx="8" cy="12.6" r="1" fill="currentColor"/><path ${S} stroke-opacity=".35" d="M5.7 10.3a3.3 3.3 0 0 1 4.6 0M3.6 8.2a6.2 6.2 0 0 1 8.8 0M1.6 6.1a9 9 0 0 1 12.8 0"/><path ${S} d="M2.6 2.4l10.8 11.4"/>`,
  bt: `<path ${S} d="M4.6 5.1l6.8 6-3.4 3V1.9l3.4 3-6.8 6"/>`,
  air: '<path fill="currentColor" d="M14.4 10.4V9.1L9 5.7V2.6a1 1 0 0 0-2 0v3.1L1.6 9.1v1.3L7 8.7V12l-1.4 1v1l2.4-.7 2.4.7v-1L9 12V8.7z"/>',
  moon: `<path ${S} d="M13.2 9.8A5.4 5.4 0 0 1 6.2 2.8a5.4 5.4 0 1 0 7 7z"/>`,
  quiet: `<path ${S} d="M4.2 11.4V7.2a3.8 3.8 0 0 1 7.6 0v4.2l1.2 1.2H3zM6.6 14h2.8"/><path ${S} d="M2.2 2.2l11.6 11.6"/>`,
  mic: `<rect x="6" y="1.9" width="4" height="7.6" rx="2" ${S}/><path ${S} d="M3.7 7.5a4.3 4.3 0 0 0 8.6 0M8 11.8v2.4M5.9 14.2h4.2"/>`,
  micOff: `<rect x="6" y="1.9" width="4" height="7.6" rx="2" ${S}/><path ${S} d="M3.7 7.5a4.3 4.3 0 0 0 8.6 0M8 11.8v2.4M5.9 14.2h4.2M2.6 2.4l10.8 11.4"/>`,
  gauge: `<path ${S} d="M2.9 11.8a5.8 5.8 0 1 1 10.2 0"/><path ${S} d="M8 9.4l2.8-3.1"/><circle cx="8" cy="9.5" r=".9" fill="currentColor"/>`,
  battery: (p, c) => `<rect x="1.6" y="4.9" width="11.4" height="6.2" rx="1.6" ${S}/><path ${S} d="M14.4 7.1v1.8"/>${c ? `<path ${S} stroke-width="1.2" d="M7.9 5.9L6.1 8.2h2.4l-1.7 2.2"/>` : `<rect x="2.9" y="6.2" width="${Math.max(.8, 8.8 * Math.max(0, Math.min(1, p / 100))).toFixed(1)}" height="3.6" rx=".8" fill="currentColor"/>`}`,
  speaker: l => `<path fill="currentColor" d="M2 6h2.6L8 3v10L4.6 10H2z"/>${l > 0 ? `<path ${S} d="M10.4 5.6a3.4 3.4 0 0 1 0 4.8"/>` : ''}${l > 1 ? `<path ${S} d="M12.3 3.8a6 6 0 0 1 0 8.4"/>` : ''}`,
  mute: `<path fill="currentColor" d="M2 6h2.6L8 3v10L4.6 10H2z"/><path ${S} d="M10.5 6l4 4M14.5 6l-4 4"/>`,
  sun: `<circle cx="8" cy="8" r="2.6" ${S}/><path ${S} d="M8 1.6v1.4M8 13v1.4M1.6 8H3M13 8h1.4M3.5 3.5l1 1M11.5 11.5l1 1M3.5 12.5l1-1M11.5 4.5l1-1"/>`,
  phones: `<path ${S} d="M2.6 10.4V8.2a5.4 5.4 0 0 1 10.8 0v2.2"/><rect x="2.1" y="9.4" width="2.8" height="4.4" rx="1.1" ${S}/><rect x="11.1" y="9.4" width="2.8" height="4.4" rx="1.1" ${S}/>`,
  next: `<path ${S} stroke-width="1.6" d="M6.2 3.8L10.4 8l-4.2 4.2"/>`,
}
const bars = s => s >= 75 ? 3 : s >= 50 ? 2 : s >= 25 ? 1 : 0
const pct = v => Math.round(Math.max(0, Math.min(100, +v || 0)))
const MODES = { efficiency: 'Best battery', balanced: 'Balanced', performance: 'Best performance' }
const TILE = 56, GAP = 6, ROW = 38

// ctx: { resized(), shut(), showing(): this tab is the one open }
export function quickTab(ctx) {
  const api = () => window.__quick?.island
  let node = null, held = null, heard = null, tiles = 0, rows = 0

  function tab() {
    if (!heard && api()) heard = api().hear(() => { if (ctx.showing() && node?.isConnected) paint() })
    node = el('div', { class: 'tqs' }); paint(true)
    return { node, h, after: () => api()?.refresh?.() }
  }
  const h = () => tiles ? Math.ceil(tiles / 3) * TILE + (Math.ceil(tiles / 3) - 1) * GAP + 10 + rows * ROW + 8 + 30 : 76

  // ---- a tile: tap to switch (or to open, for a door); its arrow opens the full panel's page
  function tile(k, g, name, sub, on, fn, more, dis) {
    const t = el('div', { class: 'tqt st' + (on ? ' on' : '') + (dis ? ' dis' : '') + (more ? ' two' : ''), 'data-k': k },
      el('button', { class: 'tqb', type: 'button', 'data-k': k, 'aria-pressed': fn && !dis ? String(!!on) : null, disabled: !!dis || !fn, title: name + (sub ? ': ' + sub : ''), onclick: e => { e.stopPropagation(); if (fn && !dis) { thump(t, !on); fn() } } },
        el('span', { class: 'tqi' }, glyph(g)), el('span', { class: 'tqw' }, el('b', {}, name), el('small', {}, sub || ''))),
      more && el('button', { class: 'tqm', type: 'button', 'data-k': k + '>', title: name + ': more', 'aria-label': name + ': more', onclick: e => { e.stopPropagation(); more() } }, glyph(QG.next)))
    return t
  }
  /* switched: it lights at once, with a small thump of weight (Less motion: only the light) */
  function thump(t, on) {
    t.classList.toggle('on', on)
    spring(t, [{ scale: '1' }, { scale: on ? '1.045 .95' : '.965', offset: .25 }, { scale: '1' }], 'key')
    spring(t.querySelector('.tqi'), [{ transform: 'scale(.72) rotate(' + (on ? -14 : 10) + 'deg)' }, { transform: 'none' }], 'drop')
  }
  // ---- a slider: the island's own range, its fill following the hand; at most about ten requests a second while dragging
  function slider(k, label, value, send) {
    const v = held?.k === k ? held.v : pct(value)
    const r = el('input', { type: 'range', min: '0', max: '100', step: '1', value: String(v), 'data-k': k, 'aria-label': label, style: `--f:${v}%` })
    const num = el('span', { class: 'tqn' }, String(v))
    let t = 0, last = v
    const go = () => { t = 0; const n = +r.value; if (n !== last) { last = n; send(n) } }
    r.addEventListener('pointerdown', () => { held = { k, v: +r.value } })
    r.addEventListener('input', () => { r.style.setProperty('--f', r.value + '%'); num.textContent = r.value; held = { k, v: +r.value }; if (!t) t = setTimeout(go, 90) })
    r.addEventListener('change', () => { clearTimeout(t); go(); held = null; setTimeout(() => { if (!held && node?.isConnected) paint() }, 250) })
    return [r, num]
  }

  function paint(first) {
    if (!node) return
    if (held && !first) return /* a slider under the hand: drawn again when it is let go */
    const A = api(), Q = A?.state?.() ?? {}
    const f = document.activeElement, fk = node.contains(f) ? f.dataset?.k : null
    if (!A || !A.ready()) { tiles = 0; rows = 0; node.replaceChildren(el('div', { class: 'tnone st' }, el('b', {}, 'Quick settings'), el('span', {}, 'Waiting for the desktop\'s shell…'))); return size(first) }
    const w = Q.wifi ?? {}, rd = Q.radios ?? {}, bt = Q.bluetooth ?? {}, out = Q.sound?.output, inp = Q.sound?.input, b = Q.battery, pw = Q.power, br = Q.brightness?.screens ?? [], net = Q.net ?? {}
    const air = rd.airplane === true, nl = A.night(), N = window.__notes, qOn = !!N?.sum?.()?.quiet?.on
    const wifiSub = !w.present && w.present !== undefined ? (net.kind === 'wired' ? 'Wired' : 'No Wi-Fi') : w.on === false ? 'Off' : w.state === 'connected' ? (w.ssid || 'Connected') : w.state === 'connecting' ? 'Joining…' : 'Not connected'
    const wifiHere = w.present !== false
    const btSub = bt.present === false ? 'None here' : !bt.on ? 'Off' : (n => n ? n + ' connected' : 'On')((bt.devices ?? []).filter(d => d.connected).length)
    const T = [
      tile('wifi', w.on !== false && w.state === 'connected' ? QG.wifi(bars(w.signal ?? 100)) : w.on === false ? QG.wifiOff : QG.wifi(0), 'Wi-Fi', wifiSub, wifiHere && w.on !== false, wifiHere ? () => A.radio('wifi', w.on === false) : null, () => panel('wifi'), !wifiHere),
      tile('bt', QG.bt, 'Bluetooth', btSub, bt.present !== false && !!bt.on, bt.present !== false ? () => A.radio('bluetooth', !bt.on) : null, () => panel('bt'), bt.present === false),
      rd.airplane != null && tile('air', QG.air, 'Airplane mode', air ? 'On' : 'Off', air, () => A.radio('airplane', !air)),
      nl && tile('night', QG.moon, 'Night light', nl.sub, nl.on, () => nl.toggle(), () => { ctx.shut(); nl.open() }),
      N?.quiet && tile('quiet', QG.quiet, 'Quiet hours', qOn ? 'No pop-ups' : 'Off', qOn, () => { Promise.resolve(N.quiet(!qOn)).then(() => paint()) }),
      inp && tile('mic', inp.muted ? QG.micOff : QG.mic, 'Microphone', inp.muted ? 'Off' : (inp.name || 'On'), !inp.muted, () => A.sound({ mic: !inp.muted })),
      pw?.canChange && tile('power', QG.gauge, 'Power mode', MODES[pw.mode] ?? 'Custom', pw.mode !== 'balanced', () => panel('power')),
      b?.present && tile('bat', QG.battery(b.percent ?? 0, b.charging), 'Battery ' + pct(b.percent) + '%', b.saver ? 'Saver on' : b.charging ? 'Charging' : b.plugged ? 'Plugged in' : 'On battery', !!b.saver, () => { ctx.shut(); A.settings('battery') }),
    ].filter(Boolean)
    const R = []
    if (out) {
      const mute = el('button', { class: 'tbtn tqmute' + (out.muted ? ' on' : ''), type: 'button', 'data-k': 'mute', 'aria-pressed': String(!!out.muted), title: out.muted ? 'Unmute' : 'Mute', 'aria-label': out.muted ? 'Unmute' : 'Mute', onclick: e => { e.stopPropagation(); spring(mute, [{ scale: '.8' }, { scale: '1' }], 'drop'); A.sound({ mute: !out.muted }) } }, glyph(out.muted ? QG.mute : QG.speaker(out.volume > 60 ? 2 : out.volume > 0 ? 1 : 0)))
      R.push(el('div', { class: 'tqrow st' }, mute, ...slider('vol', 'Volume', out.volume, v => A.sound({ volume: v, ...(out.muted && v > 0 ? { mute: false } : {}) })),
        el('button', { class: 'tqout', type: 'button', 'data-k': 'out', title: 'Plays on ' + (out.name || 'Speakers') + ': choose', onclick: e => { e.stopPropagation(); panel('out') } }, glyph(QG.phones), el('span', {}, out.name || 'Speakers'), glyph(QG.next))))
    }
    for (const x of br.filter(x => x.supported && x.value != null)) R.push(el('div', { class: 'tqrow st' }, el('span', { class: 'tbtn still' }, glyph(QG.sun)), ...slider('br:' + x.id, 'Brightness of ' + (x.name || 'this screen'), x.value, v => A.brightness(x.id, v)), el('span', { class: 'tqtag', title: x.name || '' }, x.name || 'Brightness')))
    const foot = el('div', { class: 'tqfoot st' },
      el('small', {}, Q.test ? 'Test copy: nothing is really changed' : ''),
      el('button', { class: 'tqall', type: 'button', 'data-k': 'all', onclick: e => { e.stopPropagation(); panel('main') } }, 'All settings', glyph(QG.next)))
    tiles = T.length; rows = R.length
    node.replaceChildren(el('div', { class: 'tqtiles' }, T), ...R, foot)
    if (fk) [...node.querySelectorAll('[data-k]')].find(x => x.dataset.k === fk)?.focus({ preventScroll: true })
    size(first)
  }
  let lastH = 0
  function size(first) { const n = h(); if (!first && n !== lastH) ctx.resized(); lastH = n }
  /* the full panel, on one of its pages: the island steps back so the two never stand one over the other */
  function panel(v) { ctx.shut(); setTimeout(() => api()?.panel(v), calm() ? 0 : 60) }

  return { tab, paint }
}
