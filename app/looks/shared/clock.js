// The Clock app of the whole-desktop edition (Windows' Alarms & Clock needs Explorer to show, so this is our own): alarms, timers, a
// stopwatch with laps, and world clocks. The shell core keeps the schedule (src/shell/Clock.cs), so alarms and timers ring even while
// this page is busy or restarting: a sound and a card of glass over everything with Snooze and Stop. This page only shows and changes
// what the core keeps, and shows the same Snooze and Stop while something rings.
// It is a page module that fills whatever box it is given: a floating window on the desktop today (tools.js), or a window of its own.
//   clockApp({ ask, hear, toast }) -> { title, node, head, key(e), shown(), hidden(), size() }
//     ask(what, o) -> Promise<{ok, data, error}>   a request to the shell core (clock.state, clock.alarm.save...)
//     hear(fn)    every clock event from the core: fn(ev, data) for clock.changed, clock.ringing and clock.done
import { el } from './link.js'
import { feel, Spring, loop } from './motion.js'
import { knob, carry, rise, lightUnder, calm } from './own.js' /* the shared weight: switches' knobs, redraws that don't cut motion off */

const DAY = 864e5, H = 36e5, MIN = 6e4
// cities for the world clocks: the name shown and its time zone
const CITIES = [['London', 'Europe/London'], ['Dublin', 'Europe/Dublin'], ['Lisbon', 'Europe/Lisbon'], ['Paris', 'Europe/Paris'], ['Berlin', 'Europe/Berlin'], ['Madrid', 'Europe/Madrid'], ['Rome', 'Europe/Rome'], ['Amsterdam', 'Europe/Amsterdam'], ['Stockholm', 'Europe/Stockholm'], ['Warsaw', 'Europe/Warsaw'], ['Athens', 'Europe/Athens'], ['Helsinki', 'Europe/Helsinki'], ['Istanbul', 'Europe/Istanbul'], ['Moscow', 'Europe/Moscow'], ['Kyiv', 'Europe/Kyiv'],
  ['Cairo', 'Africa/Cairo'], ['Lagos', 'Africa/Lagos'], ['Nairobi', 'Africa/Nairobi'], ['Johannesburg', 'Africa/Johannesburg'], ['Casablanca', 'Africa/Casablanca'], ['Dubai', 'Asia/Dubai'], ['Riyadh', 'Asia/Riyadh'], ['Tehran', 'Asia/Tehran'], ['Karachi', 'Asia/Karachi'], ['Mumbai', 'Asia/Kolkata'], ['New Delhi', 'Asia/Kolkata'], ['Kathmandu', 'Asia/Kathmandu'], ['Dhaka', 'Asia/Dhaka'], ['Bangkok', 'Asia/Bangkok'], ['Jakarta', 'Asia/Jakarta'], ['Singapore', 'Asia/Singapore'], ['Kuala Lumpur', 'Asia/Kuala_Lumpur'], ['Manila', 'Asia/Manila'], ['Hong Kong', 'Asia/Hong_Kong'], ['Shanghai', 'Asia/Shanghai'], ['Beijing', 'Asia/Shanghai'], ['Taipei', 'Asia/Taipei'], ['Seoul', 'Asia/Seoul'], ['Tokyo', 'Asia/Tokyo'],
  ['Perth', 'Australia/Perth'], ['Adelaide', 'Australia/Adelaide'], ['Brisbane', 'Australia/Brisbane'], ['Sydney', 'Australia/Sydney'], ['Melbourne', 'Australia/Melbourne'], ['Auckland', 'Pacific/Auckland'], ['Honolulu', 'Pacific/Honolulu'], ['Anchorage', 'America/Anchorage'], ['Vancouver', 'America/Vancouver'], ['Los Angeles', 'America/Los_Angeles'], ['San Francisco', 'America/Los_Angeles'], ['Seattle', 'America/Los_Angeles'], ['Phoenix', 'America/Phoenix'], ['Denver', 'America/Denver'], ['Chicago', 'America/Chicago'], ['Dallas', 'America/Chicago'], ['Mexico City', 'America/Mexico_City'], ['Toronto', 'America/Toronto'], ['New York', 'America/New_York'], ['Miami', 'America/New_York'], ['Bogotá', 'America/Bogota'], ['Lima', 'America/Lima'], ['Santiago', 'America/Santiago'], ['Buenos Aires', 'America/Argentina/Buenos_Aires'], ['São Paulo', 'America/Sao_Paulo'], ['Rio de Janeiro', 'America/Sao_Paulo'], ['Reykjavík', 'Atlantic/Reykjavik'], ['UTC', 'UTC']]
const TABS = [['alarms', 'Alarms'], ['timers', 'Timers'], ['watch', 'Stopwatch'], ['world', 'World']]
const PRESETS = [[MIN, '1 min'], [3 * MIN, '3 min'], [5 * MIN, '5 min'], [10 * MIN, '10 min'], [15 * MIN, '15 min'], [30 * MIN, '30 min'], [H, '1 hour']]
const two = n => String(n).padStart(2, '0')
const firstDay = () => { try { const l = new Intl.Locale(navigator.language), w = l.getWeekInfo?.() ?? l.weekInfo; return (w?.firstDay ?? 7) % 7 } catch { return 0 } }
const twelve = () => { try { return /h1[12]/.test(new Intl.DateTimeFormat([], { hour: 'numeric' }).resolvedOptions().hourCycle ?? '') } catch { return false } }
const timeOf = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }
const dayName = (d, style = 'short') => new Date(2023, 0, 1 + d).toLocaleDateString([], { weekday: style }) /* 1 Jan 2023 was a Sunday */
/* how long until, in plain words: "in 7 hours 12 minutes" */
export function until(ms) {
  if (ms < MIN) return 'in less than a minute'
  const d = Math.floor(ms / DAY), h = Math.floor(ms % DAY / H), m = Math.floor(ms % H / MIN), p = (n, w) => n + ' ' + w + (n === 1 ? '' : 's')
  return 'in ' + (d ? p(d, 'day') + (h ? ' ' + p(h, 'hour') : '') : h ? p(h, 'hour') + (m ? ' ' + p(m, 'minute') : '') : p(m, 'minute'))
}
/* the days an alarm repeats on, in plain words */
export function daysWords(days) {
  const s = [...new Set(days ?? [])].sort()
  if (!s.length) return 'Once'
  if (s.length === 7) return 'Every day'
  if (s.join() === '1,2,3,4,5') return 'Weekdays'
  if (s.join() === '0,6') return 'Weekends'
  const f = firstDay(); return s.sort((a, b) => (a - f + 7) % 7 - (b - f + 7) % 7).map(d => dayName(d)).join(', ')
}
/* a length of time as a clock: 1:02:03, 02:03, and hundredths for the stopwatch */
export function span(ms, hundredths = false) {
  ms = Math.max(0, ms); const t = hundredths ? Math.floor(ms / 10) : Math.ceil(ms / 1000) * 100, hs = t % 100, s = Math.floor(t / 100) % 60, m = Math.floor(t / 6000) % 60, h = Math.floor(t / 360000)
  return (h ? h + ':' + two(m) : two(m)) + ':' + two(s) + (hundredths ? '.' + two(hs) : '')
}

export function clockApp({ ask, hear, toast = () => {} }) {
  let st = null, skew = 0, tab = 'alarms', edit = null, adding = false, find = '', tick = 0, raf = 0, open = false, busy = false
  const now = () => Date.now() + skew
  const node = el('div', { class: 'ck', role: 'application', 'aria-label': 'Clock', tabindex: -1 })
  const tabs = el('div', { class: 'cktabs', role: 'tablist', 'aria-label': 'Clock' }, TABS.map(([k, t]) => el('button', { type: 'button', role: 'tab', class: 'cktab', 'data-tab': k, 'aria-selected': 'false', onclick: () => go(k) }, t)))
  const rings = el('div', { class: 'ckrings', 'aria-live': 'assertive' })
  const body = el('div', { class: 'ckbody', role: 'tabpanel' })
  node.append(tabs, rings, body)
  // ---- weight: the light behind the chosen tab glides to the next one, its leading edge a little ahead (two springs, stepped only
  // while it moves); the new tab's page comes in from the side it is on; buttons sink with a soft light under the finger
  const glide = el('i', { class: 'cktglide', 'aria-hidden': 'true' }); tabs.prepend(glide); lightUnder(node, '.ckbtn,.ckchip,.cktab')
  let gl = null, gr = null, lastTab = null, lapsSeen = -1
  const paintGlide = () => { const a = Math.min(gl.x[0], gr.x[0]), b = Math.max(gl.x[0], gr.x[0]); glide.style.transform = `translateX(${a.toFixed(1)}px)`; glide.style.width = (b - a).toFixed(1) + 'px' }
  const glider = loop(dt => { const m = [gl.step(dt), gr.step(dt)].some(Boolean); paintGlide(); return m })
  function placeGlide(jump) {
    const b = tabs.querySelector('.cktab[aria-selected=true]'); if (!b || !b.offsetWidth) return
    const L = b.offsetLeft, R = L + b.offsetWidth; glide.style.top = b.offsetTop + 'px'; glide.style.height = b.offsetHeight + 'px'
    if (!gl || jump || calm()) { gl = new Spring(L); gr = new Spring(R); glider.stop(); paintGlide(); return }
    const right = L > gl.to[0], S = [620, 44], W = [290, 27]
    ;[gl.k, gl.c] = right ? W : S; [gr.k, gr.c] = right ? S : W
    gl.set(L); gr.set(R); glider.go()
  }
  new ResizeObserver(() => requestAnimationFrame(() => placeGlide(true))).observe(tabs)

  // ---- talking to the shell core
  function take(d) { if (!d || !Array.isArray(d.alarms)) return; st = d; skew = d.now - Date.now(); if (open) paint() }
  async function load() { const r = await ask('clock.state'); if (r.ok) take(r.data); else if (!st) body.replaceChildren(el('p', { class: 'cknote' }, 'The clock could not be read: ' + (r.error ?? 'no answer'))) }
  async function act(what, o, done) { if (busy && what !== 'clock.watch') return; busy = true; const r = await ask(what, o); busy = false; if (r.ok) { take(r.data); done?.(r.data) } else toast(r.error || 'That did not work.'); return r }
  hear((ev, d) => { if (ev === 'clock.changed') take(d); else if (ev === 'clock.ringing' || ev === 'clock.done') load() })

  function go(k) { tab = k; edit = null; adding = false; paint(); body.querySelector('button,input')?.focus({ preventScroll: true }) }

  // ---- drawing
  function paint() {
    const f = document.activeElement, inside = node.contains(f), keep = inside ? f.dataset?.k : null
    for (const b of tabs.querySelectorAll('.cktab')) { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1 }
    const moved = lastTab !== null && lastTab !== tab, dir = TABS.findIndex(t => t[0] === tab) - TABS.findIndex(t => t[0] === lastTab); lastTab = tab; placeGlide(!moved)
    paintRings()
    if (!st) { body.replaceChildren(el('p', { class: 'cknote' }, 'Reading the clock…')); return }
    /* drawn again without cutting off what moves in it (a knob on its way, a lap arriving): own.js carry */
    carry(body, () => body.replaceChildren(...(tab === 'alarms' ? (edit ? editor() : alarms()) : tab === 'timers' ? timers() : tab === 'watch' ? watch() : world())))
    if (moved && !calm()) { for (const a of body.getAnimations()) if (a.id === 'w:tab') a.cancel(); body.animate([{ transform: `translateX(${dir > 0 ? 28 : -28}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { ...feel('pane', 1.5), id: 'w:tab' }) }
    /* a new lap drops in at the top of the list; the ones below make room */
    const laps = st.watch?.laps?.length ?? 0
    if (tab === 'watch' && laps > lapsSeen && lapsSeen >= 0 && !moved) { const li = body.querySelector('.cklaps li'); if (li) rise([li], { by: -12, name: 'drop' }); if (li && !calm()) body.querySelector('.cklaps').animate([{ transform: `translateY(${-(li.offsetHeight + 2)}px)` }, { transform: 'none' }], { ...feel('glide'), id: 'w:laps', composite: 'add' }) }
    lapsSeen = laps
    if (inside && !node.contains(document.activeElement)) ([...node.querySelectorAll('[data-k]')].find(x => keep && x.dataset.k === keep) ?? node).focus({ preventScroll: true }) /* the keyboard stays in the app when what it was on is redrawn */
    live()
  }
  function paintRings() {
    const l = (st?.ringing ?? []).filter(r => !r.until)
    rings.replaceChildren(...l.map(r => el('div', { class: 'ckring', role: 'alert' }, el('i', { class: 'ckbell', 'aria-hidden': 'true' }),
      el('span', { class: 'ckrt' }, el('small', {}, r.kind === 'timer' ? 'Timer is done' : 'Alarm'), el('b', {}, r.kind === 'timer' ? (r.label || 'Time\'s up') : timeOf(r.time) + (r.label ? ' · ' + r.label : ''))),
      el('button', { class: 'ckbtn', type: 'button', 'data-k': 'snooze:' + r.id, onclick: () => act('clock.snooze', { ring: r.id }) }, r.kind === 'timer' ? 'Again in 1 min' : `Snooze ${r.snooze ?? 10} min`),
      el('button', { class: 'ckbtn main', type: 'button', 'data-k': 'stop:' + r.id, onclick: () => act('clock.stop', { ring: r.id }) }, 'Stop'))))
    rings.hidden = !l.length
  }
  const sw = (on, label, k, go) => el('button', { class: 'cksw', type: 'button', role: 'switch', 'aria-checked': String(on), 'aria-label': label, 'data-k': k, onclick: e => { e.stopPropagation(); const b = e.currentTarget, to = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(to)); b.closest('.ckalarm')?.classList.toggle('off', !to); knob(b, to, { part: b.firstChild }) /* the knob travels at once, with weight; the core's answer redraws it in place (carry) */; go() } }, el('i'))
  const empty = (t, s) => el('div', { class: 'ckempty' }, el('b', {}, t), el('p', {}, s))

  // alarms
  function alarms() {
    const l = [...st.alarms].sort((a, b) => a.time.localeCompare(b.time))
    const list = l.length ? el('div', { class: 'cklist' }, l.map(a => el('div', { class: 'ckalarm' + (a.on ? '' : ' off'), role: 'button', tabindex: 0, 'data-k': 'alarm:' + a.id, 'aria-label': `Alarm ${timeOf(a.time)}${a.label ? ', ' + a.label : ''}, ${daysWords(a.days)}, ${a.on ? 'on' : 'off'}. Change it`, onclick: () => { edit = { ...a }; paint() }, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edit = { ...a }; paint() } } },
      el('span', { class: 'ckat' }, el('b', { class: 'cktime' }, timeOf(a.time)), el('span', { class: 'cksub' }, [a.label, daysWords(a.days)].filter(Boolean).join(' · ')), el('small', { class: 'cknext', 'data-next': a.id }, a.on && a.next ? 'Rings ' + until(a.next - now()) : 'Off')),
      sw(a.on, (a.on ? 'Switch off' : 'Switch on') + ' the ' + timeOf(a.time) + ' alarm', 'on:' + a.id, () => act('clock.alarm.on', { alarm: a.id, on: !a.on })))))
      : empty('No alarms yet', 'Add one and it rings at that time, even when a game or video fills the screen.')
    return [list, el('div', { class: 'ckfoot' }, el('button', { class: 'ckbtn main', type: 'button', 'data-k': 'add-alarm', onclick: () => { const d = new Date(now() + H); edit = { time: two(d.getHours()) + ':00', label: '', days: [], on: true, sound: 'Alarm01', snooze: 10 }; paint(); body.querySelector('[data-k=h]')?.focus() } }, '+ Add an alarm'))]
  }
  function editor() {
    const e = edit, [h0, m0] = e.time.split(':').map(Number), tw = twelve(), pm = h0 >= 12
    const setTime = (h, m) => { e.time = two((h + 24) % 24) + ':' + two((m + 60) % 60); paint() }
    const num = (k, v, max, label, set) => el('input', { class: 'cknum', type: 'text', inputmode: 'numeric', maxlength: 2, 'data-k': k, 'aria-label': label, value: two(v), onfocus: ev => ev.target.select(),
      onkeydown: ev => { if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); set(ev.key === 'ArrowUp' ? 1 : -1) } },
      onchange: ev => { const n = parseInt(ev.target.value, 10); if (!Number.isFinite(n) || n < 0 || n > max) { ev.target.value = two(v); return } set(0, n) } })
    const step = (k, d, label, set) => el('button', { class: 'ckstep', type: 'button', 'data-k': k, 'aria-label': label, onclick: () => set(d) }, d > 0 ? '▲' : '▼')
    const hourShown = tw ? (h0 % 12 || 12) : h0
    const setH = (d, n) => n == null ? setTime(h0 + d, m0) : setTime(tw ? (n % 12) + (pm ? 12 : 0) : n, m0)
    const setM = (d, n) => n == null ? setTime(h0, m0 + d * 1) : setTime(h0, n)
    const days = Array.from({ length: 7 }, (_, i) => (firstDay() + i) % 7)
    const snoozes = [5, 10, 15, 20, 30]
    return [el('div', { class: 'ckedit', role: 'form', 'aria-label': e.id ? 'Change the alarm' : 'A new alarm' },
      el('h3', {}, e.id ? 'Change the alarm' : 'A new alarm'),
      el('div', { class: 'ckpick' },
        el('div', { class: 'ckcol' }, step('h+', 1, 'An hour later', d => setH(d)), num('h', hourShown, tw ? 12 : 23, 'Hour', setH), step('h-', -1, 'An hour earlier', d => setH(d))),
        el('b', { class: 'ckcolon' }, ':'),
        el('div', { class: 'ckcol' }, step('m+', 1, 'A minute later', d => setM(d)), num('m', m0, 59, 'Minute', setM), step('m-', -1, 'A minute earlier', d => setM(d))),
        tw && el('div', { class: 'ckampm', role: 'group', 'aria-label': 'Morning or afternoon' }, ['AM', 'PM'].map((t, i) => el('button', { type: 'button', class: 'ckchip', 'data-k': 'ampm:' + t, 'aria-pressed': String(pm === !!i), onclick: () => { if (pm !== !!i) setTime(h0 + (i ? 12 : -12), m0) } }, t)))),
      el('label', { class: 'cklab' }, el('span', {}, 'Name'), el('input', { class: 'ckin', type: 'text', maxlength: 80, 'data-k': 'label', placeholder: 'Wake up, Gym, Pick up the kids…', value: e.label ?? '', oninput: ev => { e.label = ev.target.value } })),
      el('div', { class: 'cklab' }, el('span', {}, 'Repeat'), el('div', { class: 'ckdays', role: 'group', 'aria-label': 'Repeat on' }, days.map(d => el('button', { type: 'button', class: 'ckchip day', 'data-k': 'day:' + d, 'aria-label': dayName(d, 'long'), 'aria-pressed': String(e.days.includes(d)), onclick: () => { e.days = e.days.includes(d) ? e.days.filter(x => x !== d) : [...e.days, d]; paint() } }, dayName(d, 'narrow')))), el('small', { class: 'ckhint' }, daysWords(e.days) + (e.days.length ? '' : ': it switches itself off after ringing'))),
      el('div', { class: 'cklab' }, el('span', {}, 'Sound'), el('div', { class: 'ckrow' }, el('select', { class: 'ckin', 'data-k': 'sound', 'aria-label': 'Sound', onchange: ev => { e.sound = ev.target.value } }, (st.sounds ?? []).map(s => el('option', { value: s.id, selected: s.id === e.sound }, s.name))), el('button', { class: 'ckbtn', type: 'button', 'data-k': 'play', onclick: () => ask('clock.preview', { sound: e.sound }) }, 'Play'))),
      el('div', { class: 'cklab' }, el('span', {}, 'Snooze'), el('div', { class: 'ckdays', role: 'group', 'aria-label': 'Snooze for' }, snoozes.map(n => el('button', { type: 'button', class: 'ckchip', 'data-k': 'snz:' + n, 'aria-pressed': String((e.snooze ?? 10) === n), onclick: () => { e.snooze = n; paint() } }, n + ' min'))))),
      el('div', { class: 'ckfoot' }, e.id && el('button', { class: 'ckbtn danger', type: 'button', 'data-k': 'delete', onclick: () => act('clock.alarm.delete', { alarm: e.id }, () => { edit = null; paint() }) }, 'Delete'), el('span', { class: 'ckgap' }),
        el('button', { class: 'ckbtn', type: 'button', 'data-k': 'cancel', onclick: () => { edit = null; paint() } }, 'Cancel'),
        el('button', { class: 'ckbtn main', type: 'button', 'data-k': 'save', onclick: () => act('clock.alarm.save', { alarm: { id: e.id, time: e.time, label: e.label, days: e.days, on: true, sound: e.sound, snooze: e.snooze } }, d => { edit = null; paint(); if (d.alarm?.next) toast(`Alarm set for ${timeOf(d.alarm.time)}, ${until(d.alarm.next - now())}`) }) }, 'Save'))].filter(Boolean)
  }

  // timers
  let custom = { h: 0, m: 5, s: 0, label: '' }
  function timers() {
    const cards = st.timers.map(t => { const left = t.running ? Math.max(0, t.endsAt - now()) : t.left, frac = t.ms ? left / t.ms : 0, R = 46, C = 2 * Math.PI * R
      return el('div', { class: 'cktimer' + (t.running ? ' run' : ''), 'data-timer': t.id },
        el('div', { class: 'ckdial' }, el('i', { class: 'ckdialsvg', 'aria-hidden': 'true', innerHTML: `<svg viewBox="0 0 110 110"><circle cx="55" cy="55" r="${R}" class="ckt0"/><circle cx="55" cy="55" r="${R}" class="ckt1" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - frac)).toFixed(2)}" transform="rotate(-90 55 55)"/></svg>` }),
          el('b', { class: 'ckleft', 'data-left': t.id }, span(left))),
        el('span', { class: 'cktl', title: t.label || span(t.ms) }, t.label || span(t.ms) + ' timer'),
        el('div', { class: 'ckrow' }, el('button', { class: 'ckbtn main', type: 'button', 'data-k': 'go:' + t.id, onclick: () => act(t.running ? 'clock.timer.pause' : 'clock.timer.start', { timer: t.id }) }, t.running ? 'Pause' : left < t.ms ? 'Go on' : 'Start'),
          el('button', { class: 'ckbtn', type: 'button', 'data-k': 'reset:' + t.id, disabled: !t.running && left === t.ms, onclick: () => act('clock.timer.reset', { timer: t.id }) }, 'Reset'),
          el('button', { class: 'ckx', type: 'button', 'data-k': 'del:' + t.id, 'aria-label': 'Delete the ' + (t.label || span(t.ms)) + ' timer', onclick: () => act('clock.timer.delete', { timer: t.id }) }, '×'))) })
    const add = ms => act('clock.timer.save', { timer: { ms, label: custom.label } }, d => { custom.label = ''; if (d.timer) act('clock.timer.start', { timer: d.timer.id }); adding = false })
    const box = (k, label, max) => el('label', { class: 'ckhms' }, el('input', { class: 'cknum small', type: 'text', inputmode: 'numeric', maxlength: 2, 'data-k': 'c' + k, 'aria-label': label, value: two(custom[k]), onfocus: e => e.target.select(), onchange: e => { const n = parseInt(e.target.value, 10); custom[k] = Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; e.target.value = two(custom[k]) } }), el('small', {}, label))
    const maker = el('div', { class: 'ckmake' }, el('h3', {}, 'A new timer'),
      el('div', { class: 'ckdays', role: 'group', 'aria-label': 'Quick timers' }, PRESETS.map(([ms, t]) => el('button', { class: 'ckchip', type: 'button', 'data-k': 'pre:' + ms, onclick: () => add(ms) }, t))),
      el('div', { class: 'ckrow' }, box('h', 'hours', 99), box('m', 'minutes', 59), box('s', 'seconds', 59)),
      el('input', { class: 'ckin', type: 'text', maxlength: 80, 'data-k': 'tlabel', placeholder: 'Name (Tea, Pasta, Break…)', 'aria-label': 'Timer name', value: custom.label, oninput: e => { custom.label = e.target.value } }),
      el('div', { class: 'ckfoot' }, st.timers.length > 0 && el('button', { class: 'ckbtn', type: 'button', 'data-k': 'tcancel', onclick: () => { adding = false; paint() } }, 'Cancel'), el('span', { class: 'ckgap' }), el('button', { class: 'ckbtn main', type: 'button', 'data-k': 'tstart', onclick: () => { const ms = ((custom.h * 60 + custom.m) * 60 + custom.s) * 1000; if (ms < 1000) return toast('Give the timer some time first.'); add(ms) } }, 'Start')))
    if (!st.timers.length || adding) return [maker]
    return [el('div', { class: 'cktimers' }, cards), el('div', { class: 'ckfoot' }, el('button', { class: 'ckbtn main', type: 'button', 'data-k': 'add-timer', onclick: () => { adding = true; paint() } }, '+ Add a timer'))]
  }

  // stopwatch
  function watch() {
    const w = st.watch, el0 = w.running ? w.banked + (now() - w.since) : w.elapsed, laps = w.laps ?? []
    const each = laps.map((t, i) => t - (i ? laps[i - 1] : 0)), fast = each.length > 1 ? Math.min(...each) : null, slow = each.length > 1 ? Math.max(...each) : null
    return [el('div', { class: 'ckwatch' }, el('b', { class: 'ckbig', 'data-watch': '', 'aria-live': 'off' }, span(el0, true)),
      el('div', { class: 'ckrow center' },
        el('button', { class: 'ckbtn', type: 'button', 'data-k': 'lap', disabled: !w.running && !el0, onclick: () => act('clock.watch', { action: w.running ? 'lap' : 'reset' }) }, w.running || !el0 ? 'Lap' : 'Reset'),
        el('button', { class: 'ckbtn main', type: 'button', 'data-k': 'run', onclick: () => act('clock.watch', { action: w.running ? 'pause' : 'start' }) }, w.running ? 'Pause' : el0 ? 'Go on' : 'Start')),
      el('small', { class: 'ckhint center' }, 'Space starts and pauses · L marks a lap · R resets')),
      laps.length ? el('ol', { class: 'cklaps', 'aria-label': 'Laps' }, laps.map((t, i) => el('li', { class: each[i] === fast ? 'fast' : each[i] === slow ? 'slow' : '' }, el('span', {}, 'Lap ' + (i + 1)), el('em', {}, each[i] === fast ? 'Fastest' : each[i] === slow ? 'Slowest' : ''), el('b', {}, span(each[i], true)), el('small', {}, span(t, true)))).reverse()) : el('p', { class: 'cknote center' }, 'Laps show here.')]
  }

  // world clocks
  function world() {
    const here = new Date(now()), zones = st.zones ?? []
    const off = tz => { const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(here).find(x => x.type === 'timeZoneName')?.value ?? 'GMT', m = /GMT([+-])(\d+)(?::(\d+))?/.exec(p); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +(m[3] ?? 0)) : 0 }
    const mine = -here.getTimezoneOffset()
    const day = tz => { const d = new Date(here.toLocaleString('en-US', { timeZone: tz })), l = new Date(here.toLocaleString('en-US')); const diff = Math.round((new Date(d.toDateString()) - new Date(l.toDateString())) / DAY); return diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'short' }) }
    const hrs = mins => { if (!mins) return 'same time'; const a = Math.abs(mins), h = Math.floor(a / 60), m = a % 60; return (mins > 0 ? '+' : '−') + (h ? h + ' h' : '') + (m ? (h ? ' ' : '') + m + ' min' : '') }
    const save = z => act('clock.zones', { zones: z })
    const rows = zones.map(z => el('div', { class: 'ckzone' }, el('span', { class: 'ckat' }, el('b', { class: 'ckcity' }, z.name), el('small', {}, day(z.tz) + ', ' + hrs(off(z.tz) - mine))),
      el('b', { class: 'cktime', 'data-zone': z.tz }, here.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: z.tz })),
      el('button', { class: 'ckx', type: 'button', 'data-k': 'unzone:' + z.id, 'aria-label': 'Take ' + z.name + ' off', onclick: () => save(zones.filter(x => x.id !== z.id)) }, '×')))
    const q = find.trim().toLowerCase(), hits = q ? CITIES.filter(([n]) => n.toLowerCase().includes(q)).slice(0, 8) : []
    const search = el('input', { class: 'ckin', type: 'text', 'data-k': 'find', placeholder: 'Add a city: Tokyo, New York, Sydney…', 'aria-label': 'Add a city', value: find, oninput: e => { find = e.target.value; paint() }, onkeydown: e => { if (e.key === 'Enter' && hits[0]) { e.preventDefault(); addCity(hits[0]) } } })
    const addCity = ([name, tz]) => { find = ''; if (zones.some(z => z.name === name)) return paint(); save([...zones, { tz, name }]) }
    return [el('div', { class: 'ckhere' }, el('small', {}, 'Here · ' + here.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })), el('b', { class: 'ckbig', 'data-here': '' }, here.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }))),
      rows.length ? el('div', { class: 'cklist' }, rows) : el('p', { class: 'cknote center' }, 'Add the cities you call or work with.'),
      el('div', { class: 'ckfind' }, search, hits.length > 0 && el('div', { class: 'ckhits', role: 'listbox', 'aria-label': 'Cities' }, hits.map(c => el('button', { class: 'ckhit', type: 'button', role: 'option', 'data-k': 'city:' + c[0], onclick: () => addCity(c) }, el('b', {}, c[0]), el('small', {}, new Date(now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: c[1] }))))))].filter(Boolean)
  }

  // ---- what moves: only the numbers change; the rest is drawn when the state changes. Less motion: a calm pace.
  function live() {
    clearInterval(tick); cancelAnimationFrame(raf); if (!open || !st) return
    const still = document.body.classList.contains('still'), fast = tab === 'watch' && st.watch.running
    const step = () => {
      const n = now()
      for (const b of body.querySelectorAll('[data-left]')) { const t = st.timers.find(x => x.id === b.dataset.left); if (!t) continue; const left = t.running ? Math.max(0, t.endsAt - n) : t.left; b.textContent = span(left); const c = b.parentElement.querySelector('.ckt1'); if (c && t.ms) { const C = 2 * Math.PI * 46; c.setAttribute('stroke-dashoffset', (C * (1 - left / t.ms)).toFixed(2)) } }
      const w = body.querySelector('[data-watch]'); if (w) w.textContent = span(st.watch.running ? st.watch.banked + (n - st.watch.since) : st.watch.elapsed, true)
      const h = body.querySelector('[data-here]'); if (h) h.textContent = new Date(n).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })
      for (const z of body.querySelectorAll('[data-zone]')) z.textContent = new Date(n).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: z.dataset.zone })
      for (const x of body.querySelectorAll('[data-next]')) { const a = st.alarms.find(y => y.id === x.dataset.next); if (a?.on && a.next) x.textContent = 'Rings ' + until(a.next - n) }
    }
    if (fast && !still) { const f = () => { step(); raf = requestAnimationFrame(f) }; raf = requestAnimationFrame(f) } else tick = setInterval(step, fast ? 100 : 500)
  }

  function key(e) {
    if (e.target.matches?.('input,select') && e.key !== 'Escape') return false
    if (e.key === 'Escape') { if (edit) { edit = null; paint(); return true } if (adding) { adding = false; paint(); return true } if (find) { find = ''; paint(); return true } return false }
    if (tab === 'watch' && !e.ctrlKey && !e.altKey) {
      const w = st?.watch; if (!w) return false
      if (e.key === ' ' && e.target.tagName !== 'BUTTON') { act('clock.watch', { action: w.running ? 'pause' : 'start' }); return true }
      if (e.key.toLowerCase() === 'l' && w.running) { act('clock.watch', { action: 'lap' }); return true }
      if (e.key.toLowerCase() === 'r' && !w.running) { act('clock.watch', { action: 'reset' }); return true }
    }
    if (e.target.closest?.('.cktabs') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { const i = TABS.findIndex(t => t[0] === tab), n = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length][0]; go(n); tabs.querySelector(`[data-tab=${n}]`).focus(); return true }
    return false
  }
  const api = { title: 'Clock', node, head: [], key, size: () => ({ w: 480, h: 640 }),
    shown() { open = true; paint(); load() }, hidden() { open = false; clearInterval(tick); cancelAnimationFrame(raf) },
    show(t) { if (t && TABS.some(x => x[0] === t)) tab = t; edit = null; adding = false; if (open) paint() } }
  window.__clock = { get tab() { return tab }, go, state: () => st, get editing() { return edit }, edit: a => { edit = a; paint() }, adding: v => { adding = v; paint() }, find: t => { find = t; paint() } }
  return api
}
