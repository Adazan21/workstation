// The rest of the Windows settings pages (winset.js draws them with these): Storage, Time and language, Mouse and keyboard,
// Accounts and Privacy. Each takes what the shell core read (src/shell/WinMore.cs) and gives back rows to tap. t: winset.js's own
// small helpers (rows, switches, choices, asking the shell), so these pages look and work exactly like the others.
import { sure } from './dialog.js'
import { on as hear } from './link.js'

const KIND = [['documents', 'Documents'], ['pictures', 'Pictures'], ['videos', 'Videos'], ['music', 'Music'], ['downloads', 'Downloads'], ['desktop', 'Desktop'], ['temp', 'Temporary files'], ['bin', 'Recycle Bin']]
const DELAY = [[0, 'Short'], [1, 'Medium short'], [2, 'Medium long'], [3, 'Long']]
const CLICK = [[300, 'Fast'], [400, 'Quick'], [500, 'Usual'], [700, 'Slow'], [900, 'Very slow']]
const since = iso => { if (!iso) return 'not used yet'; const m = (Date.now() - Date.parse(iso)) / 60000; return m < 60 ? 'used ' + Math.max(1, Math.round(m)) + ' min ago' : m < 1440 ? 'used ' + Math.round(m / 60) + ' h ago' : 'used ' + new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' }) }

export function morePages(t) {
  const { el, say, btn, row, flip, select, change, ask, toast, plural, bytes, D, draw, load } = t
  let kinds = null
  /* sizes by kind come a little after the page (the shell measures them) */
  hear('shell.ev', m => { if (m.ev === 'win.storage.kinds') { kinds = m.data?.kinds ?? null; if (D.storage) D.storage.kinds = kinds; draw() } })
  const meter = (used, total) => el('div', { class: 'ws-bar', role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': used }, el('i', { style: `width:${Math.min(100, total ? used / total * 100 : 0).toFixed(1)}%` }))

  function storage(d) {
    const k = d.kinds ?? kinds, out = []
    for (const v of d.drives ?? []) {
      const used = v.total - v.free, name = (v.label ? v.label + ' ' : '') + '(' + v.root.replace(/\\$/, '') + ')' + (v.system ? ', where Windows is' : '')
      out.push(el('div', { class: 'set ws-row ws-drive', style: 'cursor:default;display:block' }, el('b', {}, name), meter(used, v.total), el('small', {}, bytes(used) + ' used of ' + bytes(v.total) + ' · ' + bytes(v.free) + ' free' + (v.free / v.total < .1 ? ' · nearly full' : ''))))
    }
    out.push(el('h4', {}, 'What fills your folders'))
    if (!k) out.push(say('Measuring your folders…'))
    else { const max = Math.max(1, ...KIND.map(([id]) => k[id] ?? 0)); for (const [id, label] of KIND) out.push(el('div', { class: 'set ws-row', style: 'cursor:default;display:block' }, el('b', {}, label + ' · ' + bytes(k[id] ?? 0)), meter(k[id] ?? 0, max))) }
    out.push(el('h4', {}, 'Freeing space'),
      flip('Storage Sense', 'Windows clears temporary files and old things in the Recycle Bin by itself when space runs low.', d.sense === 'on', on => change('win.storage.set', { sense: on }), { 'data-k': 'sense' }),
      row('Recycle Bin', k ? bytes(k.bin ?? 0) + ' in it' : 'Deleted files wait here until it is emptied.', btn('Empty it', async () => { if (!await sure({ title: 'Empty the Recycle Bin?', text: 'Everything in it is deleted for good.', ok: 'Empty it', no: 'Keep them', danger: true })) return; const r = await change('win.storage.clean', { what: 'bin' }); if (r.ok && !r.data?.dry) toast('Emptied: ' + bytes(r.data.freed ?? 0) + ' freed.') }, false, { 'data-k': 'bin' })),
      row('Temporary files', 'Files apps left behind more than a day ago. Anything still in use is left alone.', btn('Delete them', async () => { const r = await change('win.storage.clean', { what: 'temp' }); if (r.ok && !r.data?.dry) toast(bytes(r.data.freed ?? 0) + ' freed.') }, false, { 'data-k': 'temp' })),
      row('Disk Cleanup', 'Windows\' own tool for old updates and system files.', btn('Open', () => change('win.storage.clean', { what: 'cleanup' }), false, { 'data-k': 'cleanup' })))
    return out
  }

  function time(d) {
    return [row('Time zone', d.zone?.name ?? '', select('Time zone', (d.zones ?? []).map(z => [z.id, z.name]), d.zone?.id, v => change('win.time.set', { zone: v }), true)),
      flip('Set the time by itself', 'Windows keeps the clock right from the internet. Windows asks for your permission to change this.', d.auto?.time, on => change('win.time.set', { autoTime: on }), { 'data-k': 'autotime' }),
      flip('Set the time zone by itself', 'From where the PC is, when you travel. Windows asks for your permission to change this.', d.auto?.zone, on => change('win.time.set', { autoZone: on }), { 'data-k': 'autozone' }),
      flip('24-hour clock', 'Show 17:30 rather than 5:30 PM.', d.hours24, on => change('win.time.set', { hours24: on }), { 'data-k': 'h24' }),
      el('h4', {}, 'Keyboards'), say('Switch between them with Windows + Space.'), ...(d.keyboards ?? []).map(k => row(k.name, k.layout + (k.default ? ' · used first' : '')))]
  }

  function input(d) {
    const clicks = CLICK.some(([v]) => v === d.doubleClick) ? CLICK : [...CLICK, [d.doubleClick, d.doubleClick + ' ms']].sort((a, b) => a[0] - b[0])
    return [el('h4', {}, 'Mouse'),
      row('Pointer speed', 'How far the pointer moves when you move the mouse. Windows starts at 10.', select('Pointer speed', Array.from({ length: 20 }, (_, i) => [i + 1, String(i + 1) + (i + 1 === 10 ? ' (usual)' : '')]), d.pointerSpeed, v => change('win.input.set', { pointerSpeed: +v }))),
      flip('Enhance pointer precision', 'Faster flicks go further. Many gamers switch it off.', d.precision, on => change('win.input.set', { precision: on }), { 'data-k': 'precision' }),
      flip('Swap the buttons', 'The right button clicks, for left-handed use.', d.swap, on => change('win.input.set', { swap: on }), { 'data-k': 'swap' }),
      row('Scrolling', 'How far one notch of the wheel goes.', select('Lines to scroll', [...[1, 2, 3, 4, 5, 6, 8, 10, 15].map(n => [n, plural(n, 'line', 'lines') + (n === 3 ? ' (usual)' : '')]), [-1, 'A screen at a time']], d.scrollLines, v => change('win.input.set', { scrollLines: +v }))),
      row('Double-click speed', 'How quickly two clicks must follow each other.', select('Double-click speed', clicks, d.doubleClick, v => change('win.input.set', { doubleClick: +v }))),
      el('h4', {}, 'Keyboard'),
      row('Wait before a key repeats', 'Holding a key down types it again after this long.', select('Wait before a key repeats', DELAY, d.repeatDelay, v => change('win.input.set', { repeatDelay: +v }))),
      row('How fast it repeats', 'From slow (0) to fast (31). Windows starts at 31.', select('How fast a key repeats', Array.from({ length: 32 }, (_, i) => [i, String(i)]), d.repeatRate, v => change('win.input.set', { repeatRate: +v }))),
      /* Alt+Tab: Workstation's own switcher (live pictures of every window, Win+Tab to find one by typing) or Windows' plain one (src/shell/Switcher.cs) */
      ...(d.switcher?.altTab ? [row('Alt+Tab', d.switcher.altTab === 'windows' ? 'Windows\' own. Without Windows\' desktop (Explorer), Windows shows no switcher at all: Alt+Tab is simply left to your apps.' : 'Workstation\'s switcher: live pictures of every window. Hold Alt and tap Tab; Win+Tab keeps it open and finds a window as you type.', select('Alt+Tab', [['ours', 'Workstation\'s switcher'], ['windows', 'Windows\' own']], d.switcher.altTab, v => change('switcher.set', { altTab: v })))] : [])]
  }

  function account(d) {
    const pic = el('div', { class: 'ws-face', style: d.picture ? `background-image:url("${d.picture}")` : '' }, d.picture ? '' : (d.fullName || d.user || '?').slice(0, 1).toUpperCase())
    return [el('div', { class: 'ws-who' }, pic, el('div', {}, el('b', {}, d.fullName || d.user), el('small', {}, [d.email, d.kind === 'microsoft' ? 'Microsoft account' : d.kind === 'work' ? 'Work or school account' : 'Account on this PC only', d.admin ? 'Administrator' : 'Standard user'].filter(Boolean).join(' · ')))),
      el('h4', {}, 'Password'), say(d.howToChange), say('Windows only lets its own secure screen change a password, so nothing here can see or type it.'),
      el('h4', {}, 'Picture and name'), say(d.kind === 'microsoft' ? 'Your picture and name come from your Microsoft account; change them at account.microsoft.com and they follow here.' : 'Your picture and name are kept by Windows for this PC.')]
  }

  async function switchApp(kind, a, on) {
    let dry = false
    for (const id of a.ids ?? [a.id]) { const r = await ask('win.privacy.set', { kind, app: id, on }); if (!r.ok) { toast(r.error || 'That did not work.'); break } dry ||= !!r.data?.dry }
    if (dry) toast('Test copy: nothing was changed.')
    await load('privacy')
  }
  function privacy(d) {
    const out = [say('Which apps may use the camera, the microphone and where you are. Switching one off stops it at once.')]
    for (const k of d.kinds ?? []) {
      out.push(el('h4', {}, k.label))
      if (k.device === 'off') out.push(row(k.label + ' is off for this whole PC', 'No app or account can use it. Windows asks for your permission to change this.', btn('Allow again', () => change('win.privacy.device', { kind: k.id, on: true }), true, { 'data-k': 'dev:' + k.id })))
      out.push(flip('Let apps use the ' + k.label.toLowerCase(), k.you === 'on' ? 'Each app below can still be switched off.' : 'Off for every app.', k.you === 'on', on => change('win.privacy.set', { kind: k.id, on }), { 'data-k': 'you:' + k.id }))
      if (!k.apps.length) out.push(say('No app has asked yet.'))
      for (const a of k.apps) out.push(flip(a.name, (a.inUse ? 'Using it now' : since(a.lastUsed)) + (a.packaged ? '' : ' · desktop app'), a.on, on => switchApp(k.id, a, on), { 'data-k': 'app:' + k.id + ':' + a.id, disabled: k.you !== 'on' || k.device === 'off' }))
    }
    return out
  }

  return { storage, time, input, account, privacy }
}
