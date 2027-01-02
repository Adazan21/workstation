// Four more Windows settings pages (winset.js draws them with these): Network & internet (how the PC is connected, its adapters, data
// used, airplane mode, proxy, VPN), Wi-Fi (the networks around, joining one with its password, saved networks, forgetting one,
// "connect automatically", the connection's band and speed), Bluetooth & devices (paired devices with their battery, connect,
// disconnect, remove, and adding a new one with its PIN) and Power & battery (power mode, when the screen goes off and the PC sleeps,
// the power button and lid, battery saver, the battery's health and its last day). Windows' own pages for these live in its Settings
// app, which can't show without Explorer; the shell core answers them (src/shell/WinNet.cs, WinBluetooth.cs, WinPowerSet.cs, and
// quick settings' own Quick.cs for the live state). t: winset.js's own small helpers, so the rows look like the others.
import { sure } from './dialog.js'
import { on as hear } from './link.js'
import { calm, go as move, feel, placesBy, flip as glide, Count } from './motion.js'
import { pop, shake, rise } from './own.js'

export const NET_PAGES = [['network', 'Network & internet', 'Connection, adapters, proxy, VPN'], ['wifi', 'Wi-Fi', 'Networks, passwords, saved ones'], ['bluetooth', 'Bluetooth & devices', 'Headphones, mice, controllers'], ['power', 'Power & battery', 'Power mode, sleep, battery']]
const css = () => { if (document.querySelector('link[data-winset-net]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./winset-net.css', import.meta.url).href; l.setAttribute('data-winset-net', ''); document.head.append(l) }

/* line pictures, 24 x 24, drawn in the text's colour */
const P = {
  pc: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>',
  wired: '<path d="M7 3.5v5h10v-5M9.5 8.5v3M14.5 8.5v3"/><rect x="5.5" y="11.5" width="13" height="6" rx="1.5"/><path d="M12 17.5v3"/>',
  globe: '<circle cx="12" cy="12" r="8.6"/><path d="M3.6 12h16.8M12 3.4c2.7 2.7 2.7 14.5 0 17.2M12 3.4c-2.7 2.7-2.7 14.5 0 17.2"/>',
  wifi: l => `<circle cx="12" cy="18.6" r="1.3" fill="currentColor" stroke="none"/><path d="M8.6 15.2a4.8 4.8 0 0 1 6.8 0" stroke-opacity="${l > 0 ? 1 : .28}"/><path d="M5.5 12.1a9.2 9.2 0 0 1 13 0" stroke-opacity="${l > 1 ? 1 : .28}"/><path d="M2.5 9a13.5 13.5 0 0 1 19 0" stroke-opacity="${l > 2 ? 1 : .28}"/>`,
  wifiOff: '<circle cx="12" cy="18.6" r="1.3" fill="currentColor" stroke="none"/><path d="M8.6 15.2a4.8 4.8 0 0 1 6.8 0M5.5 12.1a9.2 9.2 0 0 1 13 0M2.5 9a13.5 13.5 0 0 1 19 0" stroke-opacity=".28"/><path d="M4 4l16 16"/>',
  cell: '<path d="M5 19v-3M9.5 19v-6M14 19v-9M18.5 19V5"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  open: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.8-1.2"/>',
  bt: '<path d="M7 7.6l10 8.9-5 4.5V3l5 4.5-10 8.9"/>',
  audio: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3.5" y="13.5" width="4" height="6.5" rx="1.6"/><rect x="16.5" y="13.5" width="4" height="6.5" rx="1.6"/>',
  input: '<rect x="7" y="3.5" width="10" height="17" rx="5"/><path d="M12 3.5v6M7 9.5h10"/>',
  controller: '<path d="M7.5 7.5h9a4.5 4.5 0 0 1 4.4 5.4l-.8 4a2.6 2.6 0 0 1-4.5 1.2L14 16.5h-4l-1.6 1.6a2.6 2.6 0 0 1-4.5-1.2l-.8-4A4.5 4.5 0 0 1 7.5 7.5z"/><path d="M7.5 11v3M6 12.5h3"/><circle cx="15.8" cy="11.3" r=".9" fill="currentColor"/><circle cx="17.6" cy="13.4" r=".9" fill="currentColor"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.4"/><path d="M10.5 18.5h3"/>',
  computer: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M2 19.5h20"/>',
  wearable: '<rect x="7" y="6.5" width="10" height="11" rx="3"/><path d="M9 6.5l.8-3.5h4.4l.8 3.5M9 17.5l.8 3.5h4.4l.8-3.5M12 10v2.2l1.4 1"/>',
  other: '<rect x="5" y="5" width="14" height="14" rx="3.5"/><path d="M9 12h6"/>',
  shield: '<path d="M12 3l7.5 3v5.6c0 4.6-3.2 8.2-7.5 9.4-4.3-1.2-7.5-4.8-7.5-9.4V6z"/><path d="M9 12.2l2.2 2.2 4-4.3"/>',
  plane: '<path d="M21.5 15.6v-2l-8-5V3.9a1.5 1.5 0 0 0-3 0v4.7l-8 5v2l8-2.5v5l-2 1.5V21l3.5-1 3.5 1v-1.4l-2-1.5v-5z"/>',
  plug: '<path d="M9 2.5v5M15 2.5v5"/><path d="M6.5 7.5h11v3.5a5.5 5.5 0 0 1-11 0z"/><path d="M12 16.5v5"/>',
  leaf: '<path d="M5 19c0-8 5-13.5 14.5-14-.3 9.6-5.9 14.6-14 14.5z"/><path d="M5 19l7.5-7.5"/>',
  gauge: '<path d="M4.2 17.5a8.6 8.6 0 1 1 15.6 0"/><path d="M12 13.5l3.6-4"/><circle cx="12" cy="14" r="1.4" fill="currentColor"/>',
  bolt: '<path d="M13.5 2.5L5.5 13.5h6l-1 8 8-11h-6z"/>',
  screen: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.5V20"/>',
  moon: '<path d="M19.5 14.8A8 8 0 0 1 9.2 4.5a8 8 0 1 0 10.3 10.3z"/>',
  button: '<path d="M12 3.5v8"/><path d="M7.2 6.3a7.5 7.5 0 1 0 9.6 0"/>',
  proxy: '<path d="M4 8h12.5M13 4.5L16.5 8 13 11.5M20 16H7.5M11 12.5L7.5 16l3.5 3.5"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  radar: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4.6" stroke-opacity=".5"/><path d="M12 12l6-6"/>',
  eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
}
const ic = (paths, cls = '') => { const i = document.createElement('i'); i.className = 'wn-ic' + (cls ? ' ' + cls : ''); i.setAttribute('aria-hidden', 'true'); i.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`; return i }
const bars = s => s == null ? 0 : s >= 70 ? 3 : s >= 40 ? 2 : s > 0 ? 1 : 0
const bps = b => b == null ? '' : b >= 1e9 ? (b / 1e9).toFixed(b % 1e9 ? 1 : 0).replace(/\.0$/, '') + ' Gbit/s' : b >= 1e6 ? Math.round(b / 1e6) + ' Mbit/s' : Math.round(b / 1e3) + ' kbit/s'
const SEC = { open: 'Open', owe: 'Enhanced Open', personal: 'Password', enterprise: 'Work or school sign-in', wep: 'WEP (very old)' }
const KIND = { audio: 'Headphones or speaker', input: 'Mouse, keyboard or pen', controller: 'Controller', phone: 'Phone', computer: 'Computer', wearable: 'Watch or band', other: 'Device' }
const AKIND = { wifi: 'Wi-Fi', ethernet: 'Ethernet', cellular: 'Mobile data', vpn: 'VPN', virtual: 'Virtual', bluetooth: 'Bluetooth network', other: 'Network' }
const TIMES = [[60, '1 minute'], [120, '2 minutes'], [180, '3 minutes'], [300, '5 minutes'], [600, '10 minutes'], [900, '15 minutes'], [1200, '20 minutes'], [1800, '30 minutes'], [2700, '45 minutes'], [3600, '1 hour'], [7200, '2 hours'], [10800, '3 hours'], [18000, '5 hours'], [0, 'Never']]
const timeList = cur => { const l = TIMES.slice(); if (cur != null && !l.some(x => x[0] === cur)) l.splice(l.findIndex(x => x[0] > cur || x[0] === 0), 0, [cur, cur % 3600 === 0 ? cur / 3600 + ' hours' : Math.round(cur / 60) + ' minutes']); return l }
const ACTS = [['nothing', 'Do nothing'], ['sleep', 'Sleep'], ['hibernate', 'Hibernate'], ['shutdown', 'Shut down'], ['display', 'Turn off the screen']]
const SAVER = [[0, 'Never'], [10, '10%'], [20, '20%'], [30, '30%'], [40, '40%'], [50, '50%'], [100, 'Always']]
const MODES = [['efficiency', 'Best power efficiency', 'Cooler and quieter, lasts longer', P.leaf], ['balanced', 'Balanced', 'Fast when it matters', P.gauge], ['performance', 'Best performance', 'Everything at full speed', P.bolt]]

export function netPages(t) {
  const { el, say, btn, row, flip, select, ask, toast, plural, bytes, D, draw, load } = t
  css()
  /* what each page keeps between drawings: the network picked, what was typed, what is open */
  let pick = null, pw = '', showPw = false, autoJoin = true, joining = null, scanning = 0, scanT0 = 0, openAd = new Set(), showVirtual = false, pxOpen = { script: false, manual: false }, pxDraft = null
  let finding = false, found = new Map(), pairing = new Map(), pinDraft = '', busy = new Set(), seenDev = new Set(), lastRead = {}, usage, usageAt = 0, usageDrawn = false, seenFound = new Set()
  const here = id => t.page() === id
  /* a text box in use: news is kept until the person is done, so the caret never jumps */
  const typing = () => !!document.activeElement?.closest?.('.winset') && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName) && !/^(checkbox|range|radio)$/.test(document.activeElement.type)
  let held = false
  const soft = () => { if (typing()) { held = true; return } draw() }
  addEventListener('focusout', () => { if (held) setTimeout(() => { if (held && !typing()) { held = false; draw() } }, 0) }, true)
  const radio = async (kind, on) => { const r = await ask('radio.set', { kind, on }); if (!r.ok) toast(r.error || 'That did not work.'); else if (r.data?.dry) toast('Test copy: nothing was changed.') }
  const fact = (k, v, key) => v == null || v === '' || (Array.isArray(v) && !v.length) ? null : el('div', { class: 'wn-fact', ...(key ? { 'data-f': key } : {}) }, el('small', {}, k), el('b', {}, [].concat(v).join(', ')))
  const pill = (text, kind) => el('span', { class: 'wn-pill ' + (kind || '') }, text)
  const sw = (label, on, fn, k) => el('input', { type: 'checkbox', role: 'switch', class: 'wn-sw', checked: !!on, 'aria-label': label, 'data-k': k, onchange: e => fn(e.target.checked) })
  /* refinement pass 5. Rows with weight through every redraw: each row (an adapter, a network, a saved one, a device, one found) is known
     by its data-row, so when the page is drawn again the ones that stay glide to where they now stand (a network found above them, a row
     closed above them, a device removed beside them) and ones new to a page already showing rise in one after another; a row opening
     unfolds by itself (unfold), so that drawing leaves the others to its height. And the card at the top answers a change of state (Wi-Fi
     on, joined, Bluetooth off...): its picture pops and a bloom of the new colour spreads from it, the line to the internet runs its light
     again as it lights further. Nothing of this runs while nothing changes; Less motion draws each state straight away */
  let rowsWas = null, unfolding = false; const heroWas = {}
  const ROWSEL = '.winset .ws-main [data-row]', rowKey = n => n.dataset.row
  const measure = () => { rowsWas = unfolding || calm() ? null : placesBy(document.querySelectorAll(ROWSEL), rowKey); unfolding = false }
  const settle = (page, hero) => {
    const w = rowsWas; rowsWas = null; const was = heroWas[page]; heroWas[page] = hero
    if (calm()) return
    requestAnimationFrame(() => {
      if (w?.size) glide(w, [...document.querySelectorAll(ROWSEL)].filter(n => w.has(rowKey(n)) || !n.classList.contains('fresh')), { key: rowKey, stagger: 18, rise: 8 })
      if (was != null && hero != null && was !== hero && here(page)) respond(document.querySelector('.winset .ws-main .wn-hero'), was, hero)
    })
  }
  const RANK = { off: 0, need: 1, on: 2 }
  function respond(card, was, now) { /* not answer(): that name is the pairing's (below) */
    if (!card) return; const up = (RANK[now.split(':')[0]] ?? 0) >= (RANK[was.split(':')[0]] ?? 0)
    const big = card.querySelector('.wn-big,.wn-cell'); if (big) move(big, [{ transform: up ? 'scale(.8)' : 'scale(1.1)' }, { transform: up ? 'scale(1.1)' : 'scale(.94)', offset: .32 }, { transform: 'none' }], 'drop', { id: 'w:answer' })
    card.animate([{ boxShadow: `inset 0 0 0 1px color-mix(in srgb,var(--lc) 55%,transparent),0 0 46px -8px color-mix(in srgb,var(--lc) ${up ? 80 : 40}%,transparent)` }, {}], { duration: 1100, easing: 'cubic-bezier(.2,.7,.3,1)', id: 'w:bloom' })
    if (up) card.querySelectorAll('.wn-path .lit').forEach((n, i) => move(n, [{ opacity: .3, transform: 'scale(.82)' }, { opacity: 1, transform: 'none' }], 'drop', { delay: i * 70, fill: 'backwards', id: 'w:lit' }))
    if (up && card.querySelector('.wn-link.lit')) { card.classList.remove('arrive'); void card.offsetWidth; card.classList.add('arrive') } /* the light runs along the lit links once more */
  }

  // ---- Network & internet
  function network(d) {
    const S = d.status ?? {}, Qs = d.quick ?? {}, rd = Qs.radios ?? {}, main = S.main, out = []
    const kind = S.kind ?? 'none', inet = S.internet, wifiOn = main?.kind === 'wifi'
    const title = kind === 'none' ? 'Not connected' : inet === false ? 'Connected, with no internet' : inet ? 'Connected to the internet' : 'Connected'
    const how = !main ? 'Plug in a network cable or join a Wi-Fi network.' : [AKIND[main.kind] ?? 'Network', main.ssid ?? (main.kind === 'wifi' ? null : main.desc), bps(main.speed)].filter(Boolean).join(' · ') + (S.over ? ' · through ' + S.over : '')
    const lit = kind === 'none' ? 0 : inet === false ? 1 : 2
    const nodeIc = kind === 'wifi' ? P.wifi(bars(Qs.wifi?.signal ?? 100)) : kind === 'cellular' ? P.cell : P.wired
    out.push(el('div', { class: 'ws-status wn-hero wn-net ' + (lit === 2 ? 'on' : lit === 1 ? 'need' : 'off') + (arrived.has('network') ? '' : ' arrive'), 'data-lit': String(lit) },
      el('div', { class: 'wn-path', 'aria-hidden': 'true' }, el('span', { class: 'wn-node lit' }, ic(P.pc)), el('i', { class: 'wn-link' + (lit >= 1 ? ' lit' : '') }), el('span', { class: 'wn-node' + (lit >= 1 ? ' lit' : '') }, ic(kind === 'none' ? P.wifiOff : nodeIc)), el('i', { class: 'wn-link' + (lit >= 2 ? ' lit' : '') }), el('span', { class: 'wn-node' + (lit >= 2 ? ' lit' : '') }, ic(P.globe))),
      el('div', { class: 'wn-words' }, el('b', {}, title), el('small', {}, how),
        main ? el('div', { class: 'wn-facts' }, fact('IP address', main.ipv4?.map(a => a.ip)), fact('Router', main.gateway?.slice(0, 1)), fact('DNS', main.dns?.slice(0, 2))) : null)))
    if (inet === false) out.push(say('Windows reaches the network but not the internet: the router or the line behind it may be down. Unplugging the router for ten seconds often brings it back.'))
    /* airplane mode and the radios */
    out.push(el('h4', {}, 'Airplane mode'))
    if (rd.airplane == null) out.push(row('Airplane mode', 'Windows doesn\'t say whether it has airplane mode here.'))
    else out.push(flip('Airplane mode', rd.airplane ? 'On: Wi-Fi, Bluetooth and mobile data are off.' : 'Turns off Wi-Fi, Bluetooth and mobile data at once.', rd.airplane, on => radio('airplane', on), { 'data-k': 'air' }))
    if (rd.wifi && rd.wifi !== 'none' && rd.wifi !== 'unknown') out.push(flip('Wi-Fi', rd.wifi === 'on' ? (Qs.wifi?.ssid ? 'On · ' + Qs.wifi.ssid : 'On') : 'Off', rd.wifi === 'on', on => radio('wifi', on), { 'data-k': 'air-wifi' }))
    if (rd.bluetooth && rd.bluetooth !== 'none' && rd.bluetooth !== 'unknown') out.push(flip('Bluetooth', rd.bluetooth === 'on' ? 'On' : 'Off', rd.bluetooth === 'on', on => radio('bluetooth', on), { 'data-k': 'air-bt' }))
    if (Qs.wifi?.present) out.push(row('Wi-Fi networks', Qs.wifi.state === 'connected' ? 'Joined to ' + (Qs.wifi.ssid ?? 'a network') : 'The networks around you, and the ones you saved', btn('Wi-Fi', () => t.go('wifi'), false, { 'data-k': 'to-wifi' })))
    /* the adapters, physical first; the virtual ones (Hyper-V, VMs) folded away */
    const A = S.adapters ?? [], real = A.filter(a => a.kind !== 'virtual'), virt = A.filter(a => a.kind === 'virtual')
    out.push(el('h4', {}, 'Adapters'))
    const adRow = a => {
      const open = openAd.has(a.id), k = 'ad:' + a.name
      return el('div', { class: 'wn-ad' + (open ? ' open' : '') + (a.up ? ' up' : ''), 'data-row': k },
        el('button', { type: 'button', class: 'wn-adhead', 'aria-expanded': String(open), 'data-k': k, onclick: () => { open ? openAd.delete(a.id) : openAd.add(a.id); unfolding = !open; draw(); if (!open) requestAnimationFrame(() => unfold(document.querySelector(`.winset .wn-ad[data-row="${CSS.escape(k)}"] .wn-more`))) } },
          ic(a.kind === 'wifi' ? P.wifi(a.up ? 3 : 0) : a.kind === 'cellular' ? P.cell : a.kind === 'vpn' ? P.shield : a.kind === 'bluetooth' ? P.bt : P.wired),
          el('span', { class: 'wn-adname' }, el('b', { title: a.name }, a.name), el('small', { title: a.desc }, [AKIND[a.kind], a.ssid, a.desc].filter(Boolean).join(' · '))),
          el('span', { class: 'wn-adright' }, a.up ? pill(a === main || a.id === main?.id ? 'In use' : 'Connected', a.id === main?.id ? 'on' : '') : pill('Not connected', 'off'), a.up && a.speed ? el('small', {}, bps(a.speed)) : null), ic(P.chev, 'wn-chev')),
        open ? el('div', { class: 'wn-more' }, el('div', { class: 'wn-facts wide' }, fact('IPv4', a.ipv4?.map(x => x.ip + (x.mask ? ' / ' + x.mask : ''))), fact('IPv6', a.ipv6), fact('Router', a.gateway), fact('DNS servers', a.dns), fact('Address given by', a.ipv4?.length ? (a.dhcp ? 'The router (DHCP)' : 'Set by hand') : null), fact('Physical address', a.mac), fact('Sent since the PC started', a.sent ? bytes(a.sent) : null), fact('Received since the PC started', a.received ? bytes(a.received) : null))) : null)
    }
    out.push(el('div', { class: 'wn-ads' }, real.map(adRow), showVirtual ? virt.map(adRow) : null))
    if (virt.length) out.push(el('div', { class: 'ws-tools' }, btn(showVirtual ? 'Hide virtual adapters' : 'Show ' + plural(virt.length, 'virtual adapter', 'virtual adapters'), () => { showVirtual = !showVirtual; draw() }, false, { 'data-k': 'virt' })))
    /* data used */
    out.push(el('h4', {}, 'Data used'))
    const U = usage
    if (U === undefined) out.push(say('Asking Windows…'))
    else if (U?.networks?.length) { const top = Math.max(...U.networks.map(n => n.sent + n.received)); const first = !usageDrawn; usageDrawn = true; out.push(say('The last 30 days, as Windows counts it.'), el('div', { class: 'wn-usage' + (first ? ' arrive' : '') }, U.networks.slice(0, 6).map(n => el('div', { class: 'wn-use' }, ic(n.kind === 'wifi' ? P.wifi(3) : n.kind === 'cellular' ? P.cell : P.wired), el('span', {}, el('b', {}, n.name), el('small', {}, '↓ ' + bytes(n.received) + '  ↑ ' + bytes(n.sent))), el('span', { class: 'wn-usebar' }, el('i', { style: `--f:${((n.sent + n.received) / top * 100).toFixed(1)}%` })), el('b', { class: 'wn-usen' }, bytes(n.sent + n.received))))))
    } else { const live = real.filter(a => a.received || a.sent); out.push(say(U?.why ? 'Windows keeps no count it will share here, so this is since the PC started:' : 'Since the PC started:'), el('div', { class: 'wn-usage' }, live.map(a => el('div', { class: 'wn-use' }, ic(a.kind === 'wifi' ? P.wifi(3) : P.wired), el('span', {}, el('b', {}, a.name), el('small', {}, '↓ ' + bytes(a.received) + '  ↑ ' + bytes(a.sent))), el('span', { class: 'wn-usebar' }, el('i', { style: `--f:${((a.sent + a.received) / Math.max(1, ...live.map(x => x.sent + x.received)) * 100).toFixed(1)}%` })), el('b', { class: 'wn-usen' }, bytes(a.sent + a.received)))))) }
    /* proxy */
    const px = S.proxy ?? {}, dr = pxDraft ?? (pxDraft = { script: px.script ?? '', server: px.server ?? '', bypass: px.bypass ?? '', local: !!px.local })
    const setPx = o => t.change('netset.proxy', o).then(r => { if (r.ok) { pxDraft = null; pxOpen = { script: false, manual: false } } })
    out.push(el('h4', {}, 'Proxy'), say('Most homes need none. A work network may give you a setup script or a proxy server to use.'))
    out.push(flip('Find proxy settings by itself', 'Windows looks for a setup script on the network.', px.autoDetect, on => setPx({ autoDetect: on }), { 'data-k': 'px-auto' }))
    const useScript = !!px.script || pxOpen.script
    out.push(flip('Use a setup script', px.script ? px.script : 'A web address the proxy settings come from.', useScript, on => { if (on) { pxOpen.script = true; draw(); requestAnimationFrame(() => document.querySelector('.winset [data-k=px-script]')?.focus()) } else { pxOpen.script = false; if (px.script) setPx({ script: '' }); else draw() } }, { 'data-k': 'px-use-script' }))
    if (useScript) out.push(el('div', { class: 'set ws-row wn-form', style: 'cursor:default' }, el('input', { class: 'wn-in', type: 'url', placeholder: 'http://proxy.example/proxy.pac', value: dr.script, 'aria-label': 'Setup script address', 'data-k': 'px-script', oninput: e => { dr.script = e.target.value }, onkeydown: e => { if (e.key === 'Enter') setPx({ script: dr.script }) } }), btn('Save', () => dr.script.trim() ? setPx({ script: dr.script }) : shake(document.querySelector('.winset [data-k=px-script]')), true, { 'data-k': 'px-save-script' })))
    const useManual = !!px.manual || pxOpen.manual
    out.push(flip('Use a proxy server', px.manual ? px.server : 'Everything goes through a server you name.', useManual, on => { if (on) { pxOpen.manual = true; draw(); requestAnimationFrame(() => document.querySelector('.winset [data-k=px-server]')?.focus()) } else { pxOpen.manual = false; if (px.manual) setPx({ manual: false }); else draw() } }, { 'data-k': 'px-use-manual' }))
    if (useManual) out.push(el('div', { class: 'set ws-row wn-form wn-form2', style: 'cursor:default' },
      el('label', {}, el('small', {}, 'Address and port'), el('input', { class: 'wn-in', placeholder: 'proxy.example:8080', value: dr.server, 'aria-label': 'Proxy server', 'data-k': 'px-server', oninput: e => { dr.server = e.target.value } })),
      el('label', {}, el('small', {}, 'Not for these addresses (split with ;)'), el('input', { class: 'wn-in', placeholder: '*.local; 192.168.*', value: dr.bypass, 'aria-label': 'Addresses that skip the proxy', 'data-k': 'px-bypass', oninput: e => { dr.bypass = e.target.value } })),
      el('label', { class: 'wn-check' }, sw('Not for local addresses', dr.local, v => { dr.local = v }, 'px-local'), el('span', {}, 'Not for local addresses (intranet)')),
      btn('Save', () => dr.server.trim() ? setPx({ manual: true, server: dr.server, bypass: dr.bypass, local: dr.local }) : shake(document.querySelector('.winset [data-k=px-server]')), true, { 'data-k': 'px-save' })))
    /* VPN */
    const V = S.vpn ?? []
    out.push(el('h4', {}, 'VPN'))
    if (!V.length) out.push(say('No VPN is set up. A VPN app sets up its own; a work VPN can be added with Windows\' own VPN dialog.'))
    for (const v of V) out.push(el('div', { class: 'set ws-row wn-vpn' + (v.connected ? ' on' : ''), style: 'cursor:default' }, ic(P.shield), el('span', {}, el('b', {}, v.name), el('small', {}, [v.kind === 'app' ? 'A VPN app\'s connection' : v.server, v.forAll ? 'for everyone on this PC' : null].filter(Boolean).join(' · ') || 'VPN')),
      el('div', { class: 'ws-right' }, pill(v.connected ? 'Connected' : 'Not connected', v.connected ? 'on' : 'off'), v.canSwitch ? btn(busy.has('vpn:' + v.name) ? (v.connected ? 'Leaving…' : 'Connecting…') : v.connected ? 'Disconnect' : 'Connect', () => vpn(v), !v.connected, { 'data-k': 'vpn:' + v.name, disabled: busy.has('vpn:' + v.name) }) : el('small', { class: 'ws-size' }, 'Its app switches it'))))
    out.push(row('Add a VPN', 'Windows\' own dialog for a new VPN connection (it works with no Explorer).', btn('Add a VPN', async () => { const r = await ask('netset.vpn.add'); if (!r.ok) toast(r.error || 'It could not open.'); else if (r.data?.dry) toast('Test copy: nothing was opened.') }, false, { 'data-k': 'vpn-add' })))
    return out
  }
  async function vpn(v) {
    busy.add('vpn:' + v.name); draw()
    const r = await ask('netset.vpn', { name: v.name, on: !v.connected }, 60000); busy.delete('vpn:' + v.name)
    if (!r.ok) toast(r.error || 'That did not work.'); else if (r.data?.dry) toast('Test copy: nothing was changed.'); else toast(v.connected ? v.name + ' is off.' : 'Connected to ' + v.name + '.')
    load('network')
  }
  /* a part opening: it unfolds to its height on a spring, its contents a moment behind */
  function unfold(n) { if (!n || calm()) return; const h = n.offsetHeight; move(n, [{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], 'pane', { id: 'w:unfold' }); move(n.firstElementChild, [{ transform: 'translateY(-6px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 'pane', { delay: 40, fill: 'backwards', id: 'w:unfold2' }) }

  // ---- Wi-Fi
  function wifi(d) {
    const L = d.list ?? {}, W = d.quick?.wifi ?? {}, R = d.props ?? {}, S = d.saved ?? {}, out = []
    if (!W.present && !L.present) return [el('div', { class: 'ws-status wn-hero off' }, el('span', { class: 'wn-big' }, ic(P.wifiOff)), el('div', { class: 'wn-words' }, el('b', {}, 'This PC has no Wi-Fi'), el('small', {}, d.quick?.net?.kind === 'wired' ? 'It is on a wired network.' : 'A Wi-Fi adapter (a small one in a USB port will do) adds it.'))), row('Network & internet', 'How this PC is connected', btn('Network & internet', () => t.go('network'), false, { 'data-k': 'to-net' }))]
    const on = !!W.on, con = W.state === 'connected'
    out.push(el('div', { class: 'ws-status wn-hero wn-wifi ' + (con ? 'on' : on ? 'need' : 'off'), style: `--lv:${bars(W.signal)}` },
      el('span', { class: 'wn-big' + (con ? ' lit' : '') }, ic(on ? P.wifi(con ? bars(W.signal) : 0) : P.wifiOff)),
      el('div', { class: 'wn-words' }, el('b', {}, !on ? 'Wi-Fi is off' : con ? W.ssid ?? 'Connected' : 'Not connected'),
        el('small', {}, !on ? (W.switchOff ? 'Airplane mode or a switch on the PC turned it off.' : 'Turn it on to see the networks around you.') : con ? [R.band, R.phy, R.rx ? R.rx + ' Mbit/s' : null, W.signal != null ? W.signal + '% signal' : null].filter(Boolean).join(' · ') : 'Pick a network below to join it.')),
      W.switchOff ? null : sw('Wi-Fi', on, v => radio('wifi', v), 'wifi-on')))
    if (!on) return out
    if (L.why === 'location' || W.why === 'location') out.push(el('div', { class: 'set ws-row wn-warn', style: 'cursor:default' }, el('span', {}, el('b', {}, 'Windows needs location to name networks'), el('small', {}, 'Windows only says which Wi-Fi networks are near when apps may use your location.')), el('div', { class: 'ws-right' }, btn('Privacy', () => t.go('privacy'), true, { 'data-k': 'to-privacy' }))))
    /* networks around */
    const N = L.networks ?? []
    out.push(el('div', { class: 'wn-h4row' }, el('h4', {}, 'Networks around you'), btn(scanning ? 'Looking…' : 'Look again', () => scan(false), false, { 'data-k': 'scan', class: 'btn wn-scan' + (scanning ? ' busy' : ''), disabled: !!scanning }, )))
    if (!N.length && L.why !== 'location') out.push(say(scanning ? 'Looking for networks…' : 'No networks in range right now.'))
    out.push(el('div', { class: 'wn-nets', role: 'list' }, N.map((n, i) => netRow(n, i, R))))
    out.push(say('Networks with a work or school sign-in, and hidden networks, are joined from Windows\' own Wi-Fi settings, which need Explorer: they aren\'t here yet.'))
    /* this connection */
    if (con && R.connected) {
      out.push(el('h4', { id: 'wn-props' }, 'This connection'))
      out.push(el('div', { class: 'wn-facts wide wn-propgrid' }, fact('Network', R.ssid), fact('Band', R.band, 'band'), fact('Channel', R.channel ? String(R.channel) : null), fact('Standard', R.phy ? R.phy + (R.standard ? ' (' + R.standard + ')' : '') : R.standard), fact('Security', R.security), fact('Speed', R.rx ? '↓ ' + R.rx + '  ↑ ' + R.tx + ' Mbit/s' : null, 'speed'),
        fact('Signal', R.signal != null ? R.signal + '%' + (R.rssi != null ? ' (' + R.rssi + ' dBm)' : '') : null), fact('IPv4', R.adapter?.ipv4?.map(a => a.ip)), fact('IPv6', R.adapter?.ipv6?.slice(0, 2)), fact('Router', R.adapter?.gateway), fact('DNS', R.adapter?.dns?.slice(0, 3)), fact('Physical address', R.adapter?.mac), fact('Access point', R.bssid)))
      if (R.auto != null) out.push(flip('Connect automatically', 'Join ' + R.ssid + ' by itself whenever it is in range.', R.auto, v => t.change('wifiset.auto', { profile: R.profile, on: v }), { 'data-k': 'auto-now' }))
    }
    /* saved networks */
    const SP = S.profiles ?? []
    out.push(el('h4', {}, 'Saved networks' + (SP.length ? ' (' + SP.length + ')' : '')))
    if (!SP.length) out.push(say(S.profiles ? 'No saved networks yet: one you join is kept here.' : 'Asking Windows…'))
    out.push(el('div', { class: 'wn-saved' }, SP.map(p => el('div', { class: 'set ws-row wn-save' + (p.connected ? ' on' : ''), style: 'cursor:default', 'data-row': 'sv:' + p.name },
      el('span', {}, el('b', {}, p.name), el('small', {}, [p.security, p.connected ? 'connected' : p.inRange ? 'in range' : null, p.forAll ? 'for everyone on this PC' : null, p.policy ? 'set by your organisation' : null].filter(Boolean).join(' · '))),
      el('div', { class: 'ws-right wn-saveright' }, el('label', { class: 'wn-mini' }, el('small', {}, 'Automatically'), sw('Connect to ' + p.name + ' automatically', p.auto, v => t.change('wifiset.auto', { profile: p.name, on: v }), 'auto:' + p.name)), p.policy ? null : btn('Forget', () => forget(p), false, { 'data-k': 'forget:' + p.name }))))))
    return out
  }
  function netRow(n, i, R) {
    const open = pick === n.ssid, j = joining?.ssid === n.ssid ? joining : null, k = 'net:' + n.ssid
    const kids = [el('button', { type: 'button', class: 'wn-nethead', 'aria-expanded': String(open), 'data-k': k, onclick: () => { pick = open ? null : n.ssid; if (!open) { pw = ''; showPw = false; autoJoin = true; if (joining?.stage !== 'joining') joining = null } unfolding = !open /* opening: it unfolds by itself and the rows follow its height; closing: they glide up */; draw(); if (!open) requestAnimationFrame(() => { unfold(document.querySelector(`.winset .wn-net[data-row="${CSS.escape(k)}"] .wn-more`)); document.querySelector('.winset [data-k=pw]')?.focus() }) } },
      el('span', { class: 'wn-sig', style: `--lv:${bars(n.signal)}` }, ic(P.wifi(bars(n.signal)))),
      el('span', { class: 'wn-netname' }, el('b', { title: n.ssid }, n.ssid), el('small', {}, [n.connected ? 'Connected' : null, SEC[n.security] ?? 'Secured', n.known && !n.connected ? 'Saved' : null, n.signal + '%'].filter(Boolean).join(' · '))),
      n.connected ? pill('Connected', 'on') : null, n.security === 'open' ? el('i', { class: 'wn-ic wn-lock' }) : ic(P.lock, 'wn-lock'))] /* an open network has no lock */
    if (open) {
      const box = el('div', { class: 'wn-more' }), inner = el('div', { class: 'wn-join' }); box.append(inner)
      if (n.connected) inner.append(el('p', {}, 'You are on ' + n.ssid + (R?.band ? ', ' + R.band : '') + '.'), el('div', { class: 'btns' }, btn('Disconnect', async () => { const r = await ask('wifi.disconnect'); if (!r.ok) toast(r.error || 'It could not disconnect.'); else if (r.data?.dry) toast('Test copy: nothing was changed.'); pick = null; load('wifi') }, false, { 'data-k': 'disconnect' }), R?.connected ? btn('Details', () => document.querySelector('#wn-props')?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }), false, { 'data-k': 'details' }) : null))
      else if (!n.canJoin && !n.known) inner.append(el('p', {}, n.security === 'wep' ? 'This network uses very old security (WEP), which Windows joins only from its own Wi-Fi settings.' : 'This network needs a work or school sign-in, which Windows asks for in its own Wi-Fi settings. Those need Explorer, so it can\'t be joined from here yet.'))
      else {
        const needPw = !n.known && n.security === 'personal'
        if (needPw) inner.append(el('label', { class: 'wn-pw' }, el('small', {}, 'Password'), el('span', { class: 'wn-pwbox' }, el('input', { class: 'wn-in', type: showPw ? 'text' : 'password', value: pw, autocomplete: 'off', spellcheck: false, 'aria-label': 'Password for ' + n.ssid, 'data-k': 'pw', oninput: e => { pw = e.target.value }, onkeydown: e => { if (e.key === 'Enter') join(n) } }),
          el('button', { type: 'button', class: 'wn-eye', 'aria-pressed': String(showPw), 'aria-label': showPw ? 'Hide the password' : 'Show the password', 'data-k': 'eye', onmousedown: e => e.preventDefault(), onclick: () => { showPw = !showPw; draw(); document.querySelector('.winset [data-k=pw]')?.focus() } }, ic(P.eye)))))
        if (!n.known) inner.append(el('label', { class: 'wn-check' }, el('input', { type: 'checkbox', checked: autoJoin, 'data-k': 'join-auto', onchange: e => { autoJoin = e.target.checked } }), el('span', {}, 'Connect automatically from now on')))
        if (n.security === 'open') inner.append(el('p', { class: 'wn-note' }, 'An open network: others on it may see what you send. Sites with https stay private.'))
        if (j?.stage === 'failed') inner.append(el('p', { class: 'wn-bad', role: 'alert' }, j.why || 'It could not join.'))
        inner.append(el('div', { class: 'btns' }, btn(j?.stage === 'joining' ? 'Connecting…' : 'Connect', () => join(n), true, { 'data-k': 'join', disabled: j?.stage === 'joining' })))
        if (j?.stage === 'joining') inner.append(el('i', { class: 'wn-going', 'aria-hidden': 'true' }))
      }
      kids.push(box)
    }
    return el('div', { class: 'wn-net' + (open ? ' open' : '') + (n.connected ? ' on' : ''), role: 'listitem', 'data-row': k, style: `--i:${i}` }, kids)
  }
  async function join(n) {
    const needPw = !n.known && n.security === 'personal'
    if (needPw && pw.length < 8) { const i = document.querySelector('.winset [data-k=pw]'); shake(i?.closest('.wn-pwbox')); joining = { ssid: n.ssid, stage: 'failed', why: pw ? 'A Wi-Fi password is at least 8 characters.' : 'Type the network\'s password first.' }; draw(); document.querySelector('.winset [data-k=pw]')?.focus(); return }
    joining = { ssid: n.ssid, stage: 'joining', auto: autoJoin, isNew: !n.known }; draw()
    const r = await ask('wifi.connect', n.known ? { profile: n.profile } : { ssid: n.ssid, ...(pw ? { password: pw } : {}) })
    if (!r.ok) { joining = { ssid: n.ssid, stage: 'failed', why: r.error }; draw(); shake(document.querySelector('.winset .wn-net.open .wn-join')); return }
    if (r.data?.dry) { toast('Test copy: nothing was joined.'); joining = null; draw(); return }
    if (r.data?.needs === 'password') { joining = { ssid: n.ssid, stage: 'failed', why: 'This network needs its password.' }; draw(); return }
    if (r.data?.needs === 'settings') { joining = { ssid: n.ssid, stage: 'failed', why: (r.data.why || 'This network can only be joined from Windows\' own settings.').replace(/ join it from Windows' Wi-Fi settings\.?/i, ' Windows joins it only from its own Settings, which need Explorer.') }; draw(); return }
    joining.profile = r.data?.profile
    setTimeout(() => { if (joining?.ssid === n.ssid && joining.stage === 'joining') { joining = { ssid: n.ssid, stage: 'failed', why: 'The network didn\'t answer in time. Try again, a little closer to it.' }; if (here('wifi')) draw() } }, 30000)
  }
  async function forget(p) {
    if (!await sure({ title: 'Forget ' + p.name + '?', text: 'Its password is removed from this PC. To join it again you type the password again.', ok: 'Forget', no: 'Keep it', danger: true })) return
    const r0 = document.querySelector(`.winset .wn-save[data-row="${CSS.escape('sv:' + p.name)}"]`); if (r0 && !calm()) r0.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(40px)' }], { duration: 200, easing: 'cubic-bezier(.55,0,.85,.4)', fill: 'forwards' })
    const r = await t.change('wifiset.forget', { profile: p.name }); if (r.ok && !r.data?.dry) toast(p.name + ' was forgotten.')
  }
  /* looking again: Windows' list gains networks while the adapter is still looking (its "done" comes a second or more after the last
     one is in), so the list is read every half second meanwhile and drawn whenever a network comes or goes; "scanned" ends it */
  let pollT = 0
  const sig = l => JSON.stringify((l?.networks ?? []).map(n => n.ssid + (n.connected ? '*' : ''))) /* names only: the signal moves every read */
  async function scan(quiet) {
    if (scanning) return
    scanning = Date.now(); scanT0 = performance.now(); window.__wnFirstNew = null; if (here('wifi')) soft()
    const r = await ask('wifi.list', { scan: true }); if (r.ok) { D.wifi = { ...D.wifi, list: r.data }; if (!r.data.scanned) scanning = 0 } else { scanning = 0; if (!quiet) toast(r.error || 'Windows would not look.') }
    if (here('wifi')) soft()
    if (scanning) { poll(); const me = scanning; setTimeout(() => { if (scanning === me) { scanning = 0; clearTimeout(pollT); if (here('wifi')) soft() } }, 9000) } /* no word from Windows: it keeps what it had */
  }
  function poll() {
    clearTimeout(pollT)
    pollT = setTimeout(async () => { if (!scanning) return; const r = await ask('wifi.list'); if (scanning && r.ok && D.wifi && sig(r.data) !== sig(D.wifi.list)) { D.wifi = { ...D.wifi, list: r.data }; window.__wnFirstNew ??= performance.now() - scanT0; if (here('wifi')) soft() } if (scanning) poll() }, 500)
  }
  async function listAgain() {
    clearTimeout(pollT); const r = await ask('wifi.list'); const took = scanning ? performance.now() - scanT0 : null; scanning = 0
    if (!r.ok || !D.wifi) { if (here('wifi')) soft(); return }
    D.wifi = { ...D.wifi, list: r.data }; if (took != null) window.__wnScanMs = took
    if (here('wifi')) soft()
  }

  // ---- Bluetooth & devices
  function bluetooth(d) {
    const B = d.quick?.bluetooth ?? {}, dev = d.devices?.devices ?? [], out = []
    if (B.present === false) return [el('div', { class: 'ws-status wn-hero off' }, el('span', { class: 'wn-big' }, ic(P.bt)), el('div', { class: 'wn-words' }, el('b', {}, 'This PC has no Bluetooth'), el('small', {}, 'A small Bluetooth adapter in a USB port adds it.')))]
    const on = !!B.on, n = dev.filter(x => x.connected).length
    out.push(el('div', { class: 'ws-status wn-hero wn-bt ' + (on ? 'on' : 'off') }, el('span', { class: 'wn-big wn-rune' + (on ? ' lit' : '') }, ic(P.bt)),
      el('div', { class: 'wn-words' }, el('b', {}, on ? 'Bluetooth is on' : 'Bluetooth is off'), el('small', {}, on ? (n ? plural(n, 'device is', 'devices are') + ' connected.' : dev.length ? 'Nothing is connected right now.' : 'Nothing is paired yet.') : 'Turn it on to use your headphones, mouse or controller.')),
      B.present == null ? null : sw('Bluetooth', on, v => radio('bluetooth', v), 'bt-on')))
    if (!on) return out
    out.push(el('div', { class: 'wn-h4row' }, el('h4', {}, 'Your devices'), btn(finding ? 'Stop looking' : 'Add device', () => finding ? find(false) : find(true), !finding, { 'data-k': 'add', class: 'btn wn-addbtn' + (finding ? '' : ' main') })))
    if (finding || found.size || pairing.size) out.push(addPanel())
    if (!dev.length) out.push(say('No Bluetooth devices are paired yet. Put yours in pairing mode, then Add device.'))
    out.push(el('div', { class: 'wn-devs' }, dev.map(x => devTile(x))))
    out.push(say('Connect and Disconnect are for headphones and speakers, as in Windows: mice, keyboards and controllers connect by themselves when you use them. USB devices and printers aren\'t listed here yet.'))
    return out
  }
  function devTile(x) {
    const k = 'dev:' + x.id, b = x.battery, fresh = !seenDev.has(x.id); seenDev.add(x.id)
    const R = 17, C = 2 * Math.PI * R, low = b != null && b <= 20
    const ring = b == null ? null : el('span', { class: 'wn-batt-ring' + (low ? ' low' : ''), title: 'Battery ' + b + '%', 'aria-label': 'Battery ' + b + '%', innerHTML: `<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="${R}" class="wn-r0"/><circle cx="20" cy="20" r="${R}" class="wn-r1" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - b / 100)).toFixed(2)}" transform="rotate(-90 20 20)" data-c="${C.toFixed(2)}"/></svg><b>${b}</b>` })
    const doing = busy.has(k)
    return el('div', { class: 'wn-dev' + (x.connected ? ' on' : '') + (fresh ? ' fresh' : ''), 'data-row': k },
      el('div', { class: 'wn-devtop' }, el('span', { class: 'wn-devic' }, ic(P[x.kind] ?? P.other)), ring),
      el('b', { class: 'wn-devname', title: x.name }, x.name),
      el('small', {}, el('i', { class: 'wn-dot' }), doing ? (x.connected ? 'Disconnecting…' : 'Connecting…') : x.connected ? 'Connected' : 'Paired', ' · ', KIND[x.kind] ?? 'Device'),
      el('div', { class: 'wn-devbtns' }, x.canConnect ? btn(x.connected ? 'Disconnect' : 'Connect', () => btConnect(x), !x.connected, { 'data-k': (x.connected ? 'dis:' : 'con:') + x.id, disabled: doing }) : null, btn('Remove', () => btRemove(x), false, { 'data-k': 'rm:' + x.id })))
  }
  async function btConnect(x) {
    const k = 'dev:' + x.id; busy.add(k); draw()
    const r = await ask('btset.connect', { device: x.id, on: !x.connected }, 30000); busy.delete(k)
    if (!r.ok) toast(r.error || 'That did not work.'); else if (r.data?.dry) toast('Test copy: nothing was changed.')
    setTimeout(() => load('bluetooth'), r.ok && !r.data?.dry ? 1500 : 0) /* the device takes a moment to answer */
    if (!r.ok || r.data?.dry) draw()
  }
  async function btRemove(x) {
    if (!await sure({ title: 'Remove ' + x.name + '?', text: 'It is unpaired from this PC. To use it again, pair it again with Add device.', ok: 'Remove', no: 'Keep it', danger: true })) return
    const n = document.querySelector(`.winset .wn-dev[data-row="${CSS.escape('dev:' + x.id)}"]`); if (n && !calm()) n.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.9) translateY(8px)' }], { duration: 220, easing: 'cubic-bezier(.55,0,.85,.4)', fill: 'forwards' })
    const r = await t.change('btset.remove', { device: x.id }); if (r.ok && !r.data?.dry) { toast(x.name + ' was removed.'); seenDev.delete(x.id) }
  }
  async function find(on) {
    if (on) { found = new Map(); pairing = new Map(); seenFound = new Set() }
    finding = on; draw()
    const r = await ask('btset.find', { on }); if (!r.ok) { finding = false; toast(r.error || 'Windows would not look for devices.'); draw() }
  }
  function addPanel() {
    const list = [...found.values()]
    const kids = [el('div', { class: 'wn-addtop' }, el('span', { class: 'wn-radar' + (finding ? ' on' : ''), 'aria-hidden': 'true' }, el('span', { class: 'wn-ring' }), el('span', { class: 'wn-ring' }), ic(P.bt)),
      el('span', {}, el('b', {}, finding ? 'Looking for devices near by…' : list.length ? 'Devices that were near by' : 'Stopped looking'), el('small', {}, finding ? 'Put yours in pairing mode: most hold their Bluetooth or power button until a light flashes.' : 'Look again when yours is in pairing mode.')),
      finding ? null : btn('Look again', () => find(true), false, { 'data-k': 'find-again' }))]
    kids.push(el('div', { class: 'wn-found', role: 'list' }, list.map(f => foundRow(f))))
    return el('div', { class: 'wn-add' + (finding ? ' on' : '') }, kids)
  }
  function foundRow(f) {
    const p = pairing.get(f.id), k = 'pair:' + f.id
    const right = !p ? [btn('Pair', () => pair(f), true, { 'data-k': k, disabled: f.canPair === false })]
      : p.step === 'pairing' ? [el('small', { class: 'wn-wait' }, el('i', { class: 'wn-spin' }), 'Pairing…')]
      : p.step === 'pin-show' ? [el('span', { class: 'wn-pin' }, p.pin), el('small', {}, 'Type this on the device, then Enter.')]
      : p.step === 'pin-match' ? [el('span', { class: 'wn-pin' }, p.pin), el('small', {}, 'Does the device show this number?'), btn('Yes, it matches', () => answer(f, true), true, { 'data-k': 'yes:' + f.id }), btn('No', () => answer(f, false), false, { 'data-k': 'no:' + f.id })]
      : p.step === 'pin-enter' ? [el('input', { class: 'wn-in wn-pinin', inputmode: 'numeric', placeholder: 'PIN', value: pinDraft, 'aria-label': 'PIN for ' + f.name, 'data-k': 'pin:' + f.id, oninput: e => { pinDraft = e.target.value }, onkeydown: e => { if (e.key === 'Enter') answer(f, true, pinDraft) } }), btn('Pair', () => answer(f, true, pinDraft), true, { 'data-k': 'pin-ok:' + f.id }), btn('Cancel', () => answer(f, false), false, { 'data-k': 'pin-no:' + f.id })]
      : p.step === 'confirm' ? [btn('Allow', () => answer(f, true), true, { 'data-k': 'yes:' + f.id }), btn('No', () => answer(f, false), false, { 'data-k': 'no:' + f.id })]
      : p.step === 'done' ? [el('small', { class: 'wn-done' }, ic(P.check), 'Paired')]
      : [el('small', { class: 'wn-bad' }, p.why || 'It didn\'t pair.'), btn('Try again', () => pair(f), false, { 'data-k': 'again:' + f.id })]
    const fresh = !seenFound.has(f.id); seenFound.add(f.id)
    return el('div', { class: 'set ws-row wn-find' + (fresh ? ' fresh' : '') + (p?.step === 'done' ? ' done' : p?.step === 'failed' ? ' bad' : ''), role: 'listitem', 'data-row': 'f:' + f.id, style: 'cursor:default' }, ic(P[f.kind] ?? P.other), el('span', {}, el('b', {}, f.name), el('small', {}, [KIND[f.kind] ?? 'Device', f.le ? 'Bluetooth LE' : null].filter(Boolean).join(' · '))), el('div', { class: 'ws-right' }, right))
  }
  async function pair(f) { pairing.set(f.id, { step: 'pairing' }); pinDraft = ''; draw(); const r = await ask('btset.pair', { device: f.id }, 90000); if (!r.ok) { pairing.set(f.id, { step: 'failed', why: r.error }); draw() } else if (r.data?.dry) { toast('Test copy: nothing was paired.'); pairing.delete(f.id); draw() } }
  async function answer(f, accept, pin) { pairing.set(f.id, { step: 'pairing' }); draw(); const r = await ask('btset.pair.answer', { device: f.id, accept, ...(pin != null ? { pin: String(pin).trim() } : {}) }); if (!r.ok) toast(r.error || 'That did not work.') }

  // ---- Power & battery
  function power(d) {
    const S = d.state ?? {}, Qs = d.quick ?? {}, B = S.battery ?? Qs.battery ?? {}, pm = Qs.power ?? {}, has = !!B.present, out = []
    if (has) {
      const p = B.percent ?? 0, low = p <= 20 && !B.plugged, h = S.health
      const left = B.charging ? 'Charging' : B.plugged ? 'Plugged in' : B.minutesLeft > 0 ? 'About ' + (B.minutesLeft >= 60 ? Math.floor(B.minutesLeft / 60) + ' h ' : '') + (B.minutesLeft % 60) + ' min left' : 'On battery'
      out.push(el('div', { class: 'ws-status wn-hero wn-power ' + (low ? 'need' : 'on') },
        el('span', { class: 'wn-cell' + (B.charging ? ' charging' : '') + (low ? ' low' : ''), style: `--p:${p}` , 'aria-hidden': 'true' }, el('i', { class: 'wn-fill' }), B.charging ? ic(P.bolt, 'wn-cellbolt') : null),
        el('div', { class: 'wn-words' }, el('b', { class: 'wn-pct' }, p + '%'), el('small', {}, left + (B.saver ? ' · Battery saver is on' : '')),
          h ? el('small', {}, 'It holds ' + Math.round(h.full / h.design * 100) + '% of the charge it held when new' + (h.cycles != null ? ' · ' + plural(h.cycles, 'charge cycle', 'charge cycles') : '') + '.') : null)))
      out.push(el('h4', {}, 'The last 24 hours'), graph(S.history ?? []))
    } else out.push(el('div', { class: 'ws-status wn-hero wn-power on' }, el('span', { class: 'wn-big lit' }, ic(P.plug)), el('div', { class: 'wn-words' }, el('b', {}, 'Plugged in'), el('small', {}, 'This PC has no battery: it runs from the wall, so there is no battery saver or battery graph.'))))
    /* power mode */
    out.push(el('h4', {}, 'Power mode'))
    const can = pm.canChange !== false && pm.mode != null
    out.push(el('div', { class: 'choose ws-choose wn-modes' + (can ? '' : ' dis') }, MODES.map(([id, name, note, pic]) => el('button', { type: 'button', 'aria-pressed': pm.mode === id, 'data-k': 'mode:' + id, disabled: !can, onclick: async () => { if (pm.mode === id) return; const r = await ask('power.mode', { mode: id }); if (!r.ok) toast(r.error || 'That did not work.'); else if (r.data?.dry) toast('Test copy: nothing was changed.'); else if (D.power?.quick?.power) { D.power.quick.power.mode = id; draw() } load('power') } }, ic(pic), el('b', {}, name), el('small', {}, note)))))
    if (!can) out.push(row('Power modes need the Balanced plan', 'This PC uses ' + (S.plan || pm.plan || 'another power plan') + '. Windows offers power modes only with its Balanced plan.', S.balanced ? null : btn('Use the Balanced plan', () => t.change('powerset.plan', { plan: 'balanced' }), true, { 'data-k': 'balanced' })))
    /* the screen and sleep */
    out.push(el('h4', {}, 'Screen and sleep'))
    const pair2 = (label, note, v, keyAc, keyDc, list) => {
      if (!v) return null
      const one = (which, k) => select(label + (has ? (which === 'ac' ? ', plugged in' : ', on battery') : ''), list(v[which]), v[which], x => t.change('powerset.set', { [k]: isNaN(+x) ? x : +x }))
      return has ? el('div', { class: 'set ws-row wn-two', style: 'cursor:default' }, el('span', {}, el('b', {}, label), el('small', {}, note)), el('div', { class: 'ws-right wn-pair' }, el('label', {}, el('small', {}, ic(P.plug), 'Plugged in'), one('ac', keyAc)), el('label', {}, el('small', {}, ic(P.bolt), 'On battery'), one('dc', keyDc))))
        : row(label, note, one('ac', keyAc))
    }
    out.push(pair2('Turn the screen off after', 'When nothing is touched for this long.', S.screen, 'screenAc', 'screenDc', timeList))
    if (S.sleep) out.push(pair2('Put the PC to sleep after', 'Sleep keeps your work and wakes in a second or two.', S.sleep, 'sleepAc', 'sleepDc', timeList))
    if (S.hibernate && (S.hibernate.ac || S.hibernate.dc || has)) out.push(pair2('Hibernate after', 'Saves everything and turns off; uses no power at all.', S.hibernate, 'hibernateAc', 'hibernateDc', timeList))
    out.push(el('h4', {}, 'Buttons' + (S.lid ? ' and lid' : '')))
    const acts = cur => ACTS.filter(a => a[0] !== 'display' || cur === 'display')
    out.push(pair2('When I press the power button', '', S.button, 'buttonAc', 'buttonDc', acts))
    if (S.lid) out.push(pair2('When I close the lid', '', S.lidAction, 'lidAc', 'lidDc', () => ACTS))
    /* battery saver */
    if (has && S.saver) {
      out.push(el('h4', {}, 'Battery saver'))
      out.push(row(B.saver ? 'Battery saver is on' : 'Battery saver is off', 'It saves power by holding back apps in the background and notifications.', select('Turn battery saver on at', SAVER.some(s => s[0] === S.saver.at) ? SAVER : [...SAVER, [S.saver.at, S.saver.at + '%']].sort((a, b) => a[0] - b[0]), S.saver.at, v => t.change('powerset.set', { saverAt: +v }))))
      out.push(flip('Lower the screen\'s brightness', 'While battery saver is on.', S.saver.dim, v => t.change('powerset.set', { saverDim: v }), { 'data-k': 'dim' }))
    }
    out.push(say('These are the power plan\'s own settings, so the normal Windows desktop carries on with them.'))
    return out
  }
  /* the battery's last day: an area of how full it was, green where it was charging, with the hour marks under it */
  function graph(h) {
    const now = Date.now() / 1000, W = 720, H = 120
    if (h.length < 2) return say('The graph fills in as Workstation watches the battery: one reading a minute.')
    const x = s => ((s - (now - 86400)) / 86400 * W).toFixed(1), y = p => (H - p / 100 * (H - 8) - 4).toFixed(1)
    const line = h.map((r, i) => (i ? 'L' : 'M') + x(r[0]) + ' ' + y(r[1])).join(' ')
    const area = line + ` L${x(h.at(-1)[0])} ${H} L${x(h[0][0])} ${H} Z`
    let charge = ''; for (let i = 1; i < h.length; i++) if (h[i][2]) charge += `<rect x="${x(h[i - 1][0])}" y="0" width="${Math.max(1, x(h[i][0]) - x(h[i - 1][0])).toFixed(1)}" height="${H}" class="wn-gc"/>`
    const marks = [24, 18, 12, 6, 0].map(hh => `<text x="${x(now - hh * 3600)}" y="${H + 16}" text-anchor="${hh === 24 ? 'start' : hh === 0 ? 'end' : 'middle'}">${hh === 0 ? 'now' : hh + ' h ago'}</text>`).join('')
    const grid = [25, 50, 75].map(p => `<line x1="0" x2="${W}" y1="${y(p)}" y2="${y(p)}" class="wn-gl"/>`).join('')
    return el('div', { class: 'wn-graph', role: 'img', 'aria-label': 'Battery over the last 24 hours, now ' + h.at(-1)[1] + '%', innerHTML: `<svg viewBox="0 -2 ${W} ${H + 22}" preserveAspectRatio="none"><defs><linearGradient id="wnga" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="var(--blue)" stop-opacity=".45"/><stop offset="1" stop-color="var(--blue)" stop-opacity="0"/></linearGradient></defs>${grid}${charge}<path d="${area}" fill="url(#wnga)"/><path d="${line}" class="wn-gline"/>${marks}</svg>` })
  }

  /* arriving: the network line lights up node by node, the battery fills, battery rings fill round (once, as the page comes) */
  function arrive(id) {
    if (calm()) return
    const m = document.querySelector('.winset .ws-main'); if (!m) return
    if (id === 'network') m.querySelectorAll('.wn-path .lit').forEach((n, i) => move(n, [{ opacity: .25, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], 'drop', { delay: 60 + i * 70, fill: 'backwards', id: 'w:lit' }))
    if (id === 'power') { const f = m.querySelector('.wn-cell .wn-fill'); if (f) { move(f, [{ transform: 'scaleX(0)' }, { transform: 'none' }], 'pane', { delay: 80, fill: 'backwards', id: 'w:fill' }); const pc = m.querySelector('.wn-pct'), to = parseInt(pc?.textContent); if (pc && isFinite(to)) { pct.to(0, pc, true); setTimeout(() => { if (pc.isConnected) pct.to(to, pc) }, 80) } } /* the number counts up as the cell fills */ const g = m.querySelector('.wn-gline'); if (g) { const L = g.getTotalLength?.() ?? 0; if (L) g.animate([{ strokeDasharray: L, strokeDashoffset: L }, { strokeDasharray: L, strokeDashoffset: 0 }], { duration: 900, easing: 'cubic-bezier(.3,.7,.3,1)', id: 'w:draw' }) } }
    if (id === 'bluetooth') m.querySelectorAll('.wn-dev.fresh .wn-r1').forEach((c, i) => { const C = +c.dataset.c; c.animate([{ strokeDashoffset: C }, { strokeDashoffset: c.getAttribute('stroke-dashoffset') }], { ...feel('pane'), delay: 120 + i * 50, fill: 'backwards', id: 'w:ring' }) })
    if (id === 'wifi') { const b = m.querySelector('.wn-wifi .wn-big.lit'); if (b) pop(b, .86) }
  }
  const arrived = new Set(), visitOf = {}, pct = new Count(0, x => Math.round(x) + '%')
  const after = id => requestAnimationFrame(() => { if (!arrived.has(id) && D[id] && !D[id].error) { arrived.add(id); arrive(id) } })
  /* a reading is the page's arrival the first time after it was gone to; readings after that (news, a change) only redraw it */
  const entering = id => { const v = t.visit?.() ?? 0; if (visitOf[id] === v) return false; visitOf[id] = v; arrived.delete(id); if (id === 'network') usageDrawn = false; return true }

  /* the readings: each page reads what it shows, and quick settings' state for the live parts */
  /* the page's own reading first: if that fails the page says so; the others fill in what they can */
  const both = async parts => { const rs = await Promise.all(parts.map(([, p]) => p)); if (!rs[0]?.ok) return rs[0]; const data = {}; parts.forEach(([k], i) => { if (rs[i]?.ok) data[k] = rs[i].data }); return { ok: true, data } }
  const read = {
    network: async () => { entering('network'); if (usage === undefined || Date.now() - usageAt > 120000) { usageAt = Date.now(); ask('netset.usage', {}, 20000).then(u => { usage = u.ok ? u.data : { why: u.error }; if (here('network')) soft() }) } const r = await both([['status', ask('netset.status')], ['quick', ask('quick.state')]]); lastRead.network = Date.now(); after('network'); return r },
    wifi: async () => { const fresh = entering('wifi'); const r = await both([['list', ask('wifi.list')], ['quick', ask('quick.state')], ['saved', ask('wifiset.saved')], ['props', ask('wifiset.props')]]); after('wifi'); if (fresh && r.ok && r.data.quick?.wifi?.on !== false && r.data.list?.on) setTimeout(() => scan(true), 0) /* arriving: the list shown at once is Windows' last look; a new look starts by itself */; return r },
    bluetooth: async () => { entering('bluetooth'); const r = await both([['devices', ask('btset.devices')], ['quick', ask('quick.state')]]); after('bluetooth'); return r },
    power: async () => { entering('power'); const r = await both([['state', ask('powerset.state')], ['quick', ask('quick.state')]]); after('power'); return r },
  }

  /* news from the shell: quick settings' live state, Wi-Fi joining, devices found and pairing */
  hear('shell.ev', m => {
    const d = m.data ?? {}
    if (m.ev === 'quick.changed') {
      for (const id of ['network', 'wifi', 'bluetooth', 'power']) if (D[id]?.quick && d[d.what]) D[id].quick[d.what] = d[d.what]
      if (d.what === 'wifi') {
        if (d.event === 'scanned' || d.event === 'scan-failed') { if (D.wifi) listAgain() }
        else if (d.event === 'connected' && joining) { const j = joining; joining = null; pick = null; pw = ''; toast('Connected to ' + j.ssid + '.'); if (j.isNew && j.auto === false) ask('wifiset.auto', { profile: j.profile ?? j.ssid, on: false }); if (here('wifi')) load('wifi') }
        else if (d.event === 'failed' && joining) { joining = { ssid: joining.ssid, stage: 'failed', why: d.wrongPassword ? 'That password isn\'t right. Check it and try again.' : d.reason || 'It could not join.' }; if (here('wifi')) { draw(); shake(document.querySelector('.winset .wn-net.open .wn-join')) } }
        else if (d.event === 'connected' || d.event === 'disconnected') { if (here('wifi')) load('wifi'); else if (here('network')) load('network') }
        else if (here('wifi') || here('network')) soft()
      }
      else if (d.what === 'net' && here('network') && Date.now() - (lastRead.network ?? 0) > 1500) load('network')
      else if (d.what === 'bluetooth' && here('bluetooth')) load('bluetooth')
      else if ((d.what === 'radios' && (here('network') || here('wifi') || here('bluetooth'))) || ((d.what === 'battery' || d.what === 'power') && here('power'))) soft()
    }
    else if (m.ev === 'btset.found') { found.set(d.id, d); if (here('bluetooth')) soft() }
    else if (m.ev === 'btset.lost') { if (!pairing.has(d.id)) { found.delete(d.id); if (here('bluetooth')) soft() } }
    else if (m.ev === 'btset.finding') { finding = false; if (here('bluetooth')) soft() }
    else if (m.ev === 'btset.pair') {
      pairing.set(d.id, { step: d.step, pin: d.pin, why: d.why })
      if (d.step === 'done') { toast((d.name || 'The device') + ' is paired.'); setTimeout(() => { found.delete(d.id); pairing.delete(d.id); if (here('bluetooth')) load('bluetooth') }, 1400) }
      if (here('bluetooth')) { draw(); if (d.step === 'pin-enter') requestAnimationFrame(() => document.querySelector(`.winset [data-k="pin:${CSS.escape(d.id)}"]`)?.focus()); if (d.step === 'pin-show' || d.step === 'pin-match') requestAnimationFrame(() => pop(document.querySelector(`.winset .wn-find[data-row="${CSS.escape('f:' + d.id)}"] .wn-pin`), 1.3)) }
    }
  })
  /* leaving the Bluetooth page stops the looking (it makes Bluetooth headphones stutter) */
  let was = null
  setInterval(() => { const p = t.page(); if (was === 'bluetooth' && p !== 'bluetooth' && finding) find(false); was = p }, 500)
  /* how each page's card stands, to answer a change of it (settle) */
  const HERO = {
    network: d => { const S = d.status ?? {}; return !S.kind || S.kind === 'none' ? 'off' : S.internet === false ? 'need' : 'on' },
    wifi: d => { const W = d.quick?.wifi ?? {}; return !W.on ? 'off' : W.state === 'connected' ? 'on:' + (W.ssid ?? '') : 'need' },
    bluetooth: d => d.quick?.bluetooth?.on ? 'on' : 'off',
    power: d => { const B = d.state?.battery ?? d.quick?.battery ?? {}; return !B.present ? 'on' : ((B.percent ?? 0) <= 20 && !B.plugged ? 'need' : 'on') + ':' + (B.charging ? 'c' : B.plugged ? 'p' : 'b') },
  }
  const drawn = (id, f) => d => { measure(); const o = f(d); settle(id, HERO[id](d)); return o }
  return { read, body: { network: drawn('network', network), wifi: drawn('wifi', wifi), bluetooth: drawn('bluetooth', bluetooth), power: drawn('power', power) } }
}
