// Three Windows apps that can't show without Explorer, as pages of Workstation's Windows settings (winset.js draws them with these):
// Get apps (instead of the Microsoft Store: Windows' own package manager, winget, finds and installs apps and their updates),
// Windows Security (virus protection, scans, threats, the firewall) and Backup (OneDrive folder backup, File History, restore
// points). Each takes what the shell core read (src/shell/SysApps.cs) and gives back rows to tap; anything that installs, scans or
// changes a setting asks first, with answers to tap. t: winset.js's own small helpers, so these look and work like the others.
import { sure } from './dialog.js'
import { on as hear } from './link.js'

export const SYS_PAGES = [['getapps', 'Get apps', 'Find and install apps, updates'], ['security', 'Windows Security', 'Virus protection, scans, firewall'], ['backup', 'Backup', 'Your files, restore points']]
const SRC = { winget: 'winget', msstore: 'Microsoft Store' }
const STEP = { starting: 'Getting ready…', download: 'Downloading…', verify: 'Checking the download…', install: 'Installing… The app\'s own installer may ask Windows for permission.', installed: 'Done.', failed: 'It didn\'t work.' }
const LEVEL = { bad: 'Needs you now', fix: 'To fix', warn: 'Good to know' }
const css = () => { if (document.querySelector('link[data-winset-sys]')) return; const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('./winset-sys.css', import.meta.url).href; l.setAttribute('data-winset-sys', ''); document.head.append(l) }
const secs = s => s < 60 ? Math.round(s) + ' s' : Math.floor(s / 60) + ' min' + (s % 60 >= 1 && s < 600 ? ' ' + Math.round(s % 60) + ' s' : '')
const dayOf = iso => { if (!iso) return 'never'; const d = new Date(iso); if (isNaN(d)) return iso; const n = new Date(), y = new Date(+n - 864e5), t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); return d.toDateString() === n.toDateString() ? 'today, ' + t : d.toDateString() === y.toDateString() ? 'yesterday, ' + t : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === n.getFullYear() ? undefined : 'numeric' }) }

export function sysPages(t) {
  const { el, say, btn, row, flip, select, ask, toast, plural, bytes, D, draw, load } = t
  css()
  /* Get apps: what was searched and found, the app looked at, the updates (they take a while), and an install going on */
  let q = '', src = '', found = null, searching = false, note = null, pick = null, detail = null, ups = null, upsAsked = false, prog = null
  /* Windows Security: a scan going on, an update going on */
  let scan = null, updating = false
  const now = () => t.page()
  const meter = (pc, label) => el('div', { class: 'ws-bar ws-pbar' + (pc == null ? ' busy' : ''), role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pc ?? null }, el('i', { style: pc == null ? '' : `width:${Math.max(2, Math.min(100, pc))}%` }))
  const status = (level, title, ...small) => el('div', { class: 'ws-status ' + ({ ok: 'on', warn: 'on', fix: 'need', bad: 'bad', off: 'off' }[level] ?? 'on'), 'data-level': level }, el('b', {}, title), ...small.filter(Boolean).map(s => typeof s === 'string' ? el('small', {}, s) : s))
  const dry = (r, what) => { if (!r.ok) { toast(r.error || 'That did not work.'); return false } if (r.data?.dry) { toast('Test copy: nothing was ' + what + '.'); return false } return true }

  // ---- Get apps
  function getapps(d) {
    const out = []
    if (!d.winget?.present) {
      out.push(status('fix', 'winget isn\'t on this PC', d.winget?.why, d.winget?.how, el('div', { class: 'btns' }, btn('Get winget', getWinget, true, { 'data-k': 'getwinget' }))))
      return out
    }
    if (!upsAsked) { upsAsked = true; ask('store.updates', {}, 180000).then(r => { ups = r.ok ? r.data : { error: r.error }; if (now() === 'getapps') draw() }) }
    const p = prog ?? d.busy
    if (p) out.push(progress(p))
    const box = el('input', { class: 'dlg-in ws-search', type: 'search', value: q, placeholder: 'Find an app to install', 'aria-label': 'Find an app to install', 'data-k': 'find', oninput: e => { q = e.target.value }, onkeydown: e => { if (e.key === 'Enter') search() } })
    out.push(el('div', { class: 'ws-tools' }, box, select('Where to look', [['', 'Everywhere'], ['winget', 'winget'], ['msstore', 'Microsoft Store']], src, v => { src = v; if (q.trim()) search() }), btn('Search', search, true, { 'data-k': 'search' })))
    if (pick) out.push(...details())
    else if (searching) out.push(say('Looking for "' + q.trim() + '"…'))
    else if (found) {
      if (found.error) out.push(say(found.error), btn('Try again', search, false, { 'data-k': 'again' }))
      else if (!found.results.length) out.push(say('Nothing called "' + found.query + '" was found. Try fewer or different words.'))
      else {
        out.push(say(plural(found.results.length, 'app', 'apps') + ' for "' + found.query + '"' + (found.more ? ' (the first ones: add a word to narrow it down)' : '') + '.' + (note ? ' ' + note : '')))
        out.push(el('div', { class: 'ws-list' }, found.results.map(a => el('div', { class: 'ws-app ws-find', 'data-app': a.source + ':' + a.id },
          el('span', { class: 'ws-name' }, el('b', { title: a.name }, a.name), el('small', { title: a.id }, [a.id, a.version ? 'version ' + a.version : null, SRC[a.source] ?? a.source, a.match ?? null].filter(Boolean).join(' · '))),
          btn('Details', () => open(a), false, { 'data-k': 'more:' + a.id }),
          a.cut ? el('small', { class: 'ws-size' }, 'Name cut short') : btn('Install', () => install(a), false, { 'data-k': 'get:' + a.id })))))
      }
    }
    out.push(...updates())
    return out
  }
  function progress(p) {
    const words = p.kind === 'winget' ? 'Setting up winget…' : (p.kind === 'update' ? 'Updating ' : 'Installing ') + (p.name ?? p.app) + (p.n > 1 ? ' (' + p.i + ' of ' + p.n + ')' : '')
    const amount = p.total ? bytes(p.got ?? 0) + ' of ' + bytes(p.total) + (p.percent != null ? ' · ' + p.percent + '%' : '') : p.percent != null ? p.percent + '%' : ''
    return el('div', { class: 'ws-status ws-prog' + (p.step === 'failed' ? ' need' : ''), 'aria-live': 'polite' }, el('b', {}, words), el('small', {}, p.step === 'failed' ? p.error || STEP.failed : STEP[p.step] ?? 'Working…'),
      p.step === 'installed' || p.step === 'failed' ? '' : meter(p.step === 'download' ? p.percent : null, words), amount ? el('small', { class: 'ws-amount' }, amount) : '',
      p.step === 'installed' || p.step === 'failed' ? '' : el('div', { class: 'btns' }, btn('Stop', stopInstall, false, { 'data-k': 'stop' })))
  }
  function details() {
    const back = btn('Back to results', () => { pick = null; detail = null; draw() }, false, { 'data-k': 'back' })
    if (!detail) return [back, say('Asking winget about ' + pick.name + '…')]
    if (detail.error) return [back, say(detail.error)]
    const a = detail, inst = a.installed, out = [back]
    out.push(el('div', { class: 'ws-detail' }, el('div', { class: 'ws-badge', 'aria-hidden': 'true' }, (a.name ?? '?').trim()[0]?.toUpperCase() ?? '?'),
      el('div', { class: 'ws-dhead' }, el('b', {}, a.name ?? pick.name), el('small', {}, [a.publisher, a.version ? 'version ' + a.version : null, 'from ' + (SRC[a.source] ?? a.source)].filter(Boolean).join(' · ')),
        el('div', { class: 'btns' }, inst ? (a.update ? btn('Update to ' + a.update, () => install({ ...pick, update: true }), true, { 'data-k': 'update' }) : el('small', { class: 'ws-have' }, 'Installed' + (inst !== 'installed' ? ': version ' + inst : ''))) : btn('Install', () => install(pick), true, { 'data-k': 'install' }),
          inst ? btn('Uninstall in Apps', () => t.findApp(a.name ?? pick.name), false, { 'data-k': 'uninstall' }) : ''))))
    if (a.description) out.push(...a.description.split(/\n\s*\n/).map(p => el('p', { class: 'ws-say ws-desc' }, p)))
    const facts = [['Price', a.pricing], ['Kind', a.category], ['Licence', a.license], ['Home page', a.homepage], ['Installer', a.installerType], ['Released', a.released], ['Id', a.id]].filter(f => f[1])
    out.push(el('h4', {}, 'About it'), ...facts.map(([k, v]) => row(k, null, el('small', { class: 'ws-fact', title: v }, v))))
    if (a.tags?.length) out.push(el('p', { class: 'ws-tags' }, a.tags.slice(0, 12).map(x => el('span', {}, x))))
    return out
  }
  function updates() {
    if (pick) return []
    if (!ups) return [el('h4', {}, 'Updates'), say('Asking winget which of your apps have updates… (this takes a few seconds)')]
    if (ups.error) return [el('h4', {}, 'Updates'), say(ups.error)]
    const u = ups.updates ?? [], all = u.filter(x => !x.explicit)
    if (!u.length) return [el('h4', {}, 'Updates'), say('Every app winget knows about is up to date.')]
    return [el('div', { class: 'ws-h4row' }, el('h4', {}, 'Updates (' + u.length + ')'), all.length && !(prog ?? D.getapps?.busy) ? btn('Update all', updateAll, true, { 'data-k': 'all' }) : ''),
      say(plural(u.length, 'app has', 'apps have') + ' a newer version.' + (ups.unknown ? ' ' + plural(ups.unknown, 'more app doesn\'t', 'more apps don\'t') + ' say which version they are, so winget can\'t tell.' : '')),
      el('div', { class: 'ws-list' }, u.map(x => el('div', { class: 'ws-app ws-find', 'data-app': 'up:' + x.id }, el('span', { class: 'ws-name' }, el('b', { title: x.name }, x.name), el('small', {}, (x.version ?? '?') + ' → ' + x.available + ' · ' + (SRC[x.source] ?? x.source) + (x.explicit ? ' · update it on its own' : ''))),
        el('span', {}), btn('Update', () => install({ ...x, update: true }), false, { 'data-k': 'up:' + x.id }))))]
  }
  async function search() {
    const w = q.trim(); if (!w) return
    pick = null; detail = null; searching = true; found = null; draw()
    const r = await ask('store.search', { query: w, ...(src ? { source: src } : {}) }, 120000)
    searching = false; found = r.ok ? r.data : { error: r.error }; note = r.data?.note ?? null
    if (now() === 'getapps') draw()
  }
  async function open(a) {
    pick = a; detail = null; draw(); t.top()
    const r = await ask('store.details', { app: a.id, source: a.source }, 120000)
    if (pick !== a) return
    detail = r.ok ? r.data : { error: r.error }; if (now() === 'getapps') draw()
  }
  async function install(a) {
    const up = !!a.update, from = SRC[a.source] ?? a.source
    const yes = await sure({ title: (up ? 'Update ' : 'Install ') + a.name + '?', text: (up ? 'From ' + (a.version ?? 'this version') + ' to ' + (a.available ?? a.update ?? 'the newest') + '. ' : (a.version ? 'Version ' + a.version + ', ' : '') + 'from ' + from + '. ') + 'winget downloads it and runs its own installer. Windows may ask for your permission.', ok: up ? 'Update' : 'Install', no: 'Not now' })
    if (!yes) return
    const r = await ask(up ? 'store.update' : 'store.install', { app: a.id, source: a.source ?? 'winget', name: a.name })
    if (dry(r, up ? 'updated' : 'installed')) { prog = { kind: up ? 'update' : 'install', app: a.id, name: a.name, i: 1, n: 1, step: 'starting' }; draw() }
  }
  async function updateAll() {
    const n = (ups?.updates ?? []).filter(x => !x.explicit).length
    if (!await sure({ title: 'Update ' + plural(n, 'app', 'apps') + '?', text: 'winget updates them one after another. Some installers may ask Windows for permission, and an app that is open may need closing first.', ok: 'Update all', no: 'Not now' })) return
    const r = await ask('store.update', { all: true }, 180000)
    if (dry(r, 'updated')) { if (r.data?.nothing) toast('Nothing to update.'); else { prog = { kind: 'update', i: 1, n: r.data?.n ?? n, step: 'starting', name: 'your apps' }; draw() } }
  }
  async function stopInstall() { const r = await ask('store.cancel'); if (dry(r, 'stopped')) toast('Stopped. An installer that already started finishes by itself.') }
  async function getWinget() {
    if (!await sure({ title: 'Set up winget?', text: 'Windows sets up Microsoft\'s App Installer, which brings winget. It needs the internet and takes a minute or two.', ok: 'Set it up', no: 'Not now' })) return
    const r = await ask('store.getwinget'); if (dry(r, 'installed')) { prog = { kind: 'winget', name: 'App Installer (winget)', i: 1, n: 1, step: 'install' }; draw() }
  }

  // ---- Windows Security
  function security(d) {
    const v = d.verdict ?? {}, def = d.defender ?? {}, out = [], s = scan ?? d.scanning
    out.push(status(v.level === 'ok' ? 'ok' : v.level ?? 'ok', v.title ?? 'Asking Windows…', v.by ? (v.ok ? 'Protected by ' + v.by + '.' : 'Virus protection is on (' + v.by + '), but see below.') : v.ok ? '' : 'Nothing is protecting this PC from viruses right now.'))
    out.push(...fixes(v.fix ?? []))
    out.push(el('h4', {}, 'Scan'))
    if (s && s.step === 'scanning') out.push(el('div', { class: 'ws-status ws-prog', 'aria-live': 'polite' }, el('b', {}, (s.kind === 'full' ? 'Full' : 'Quick') + ' scan running… about ' + s.percent + '%'),
      el('small', {}, secs(s.seconds ?? 0) + ' so far' + (s.asked ? ' · running as administrator, as Windows asked' : '') + '. You can carry on using the PC.'), meter(s.percent, 'Scan'), el('small', { class: 'ws-amount' }, 'How far it is, from how long the last scan took.'), el('div', { class: 'btns' }, btn('Stop scan', stopScan, false, { 'data-k': 'stopscan' }))))
    else out.push(row('Quick scan', 'A few minutes: the places threats usually hide. Last: ' + ago(def.quickScan), btn('Quick scan', () => startScan('quick'), true, { 'data-k': 'quick', disabled: !def.running })),
      row('Full scan', 'An hour or more: every file on every drive. Last: ' + ago(def.fullScan), btn('Full scan', () => startScan('full'), false, { 'data-k': 'full', disabled: !def.running })))
    out.push(el('h4', {}, 'Virus protection'))
    out.push(row('Microsoft Defender', !def.present ? 'Not on this PC.' : def.running ? (def.mode === 'Passive' ? 'Running beside another antivirus, which is in charge.' : 'Running.') : 'Not running.' + (d.others?.length ? '' : ' Nothing else is protecting the PC either.')))
    if (def.running) out.push(row('Real-time protection', def.realtime ? 'On: files are checked as they arrive and open.' : 'Off: nothing checks files as they arrive.', def.realtime ? el('small', { class: 'ws-on' }, 'On') : btn('Turn on', () => act({ do: 'security.realtime', on: true, label: 'Turn on' }), true, { 'data-k': 'realtime' })),
      row('Virus definitions', (def.signatures?.version ? 'Version ' + def.signatures.version + ' · ' : '') + 'updated ' + dayOf(def.signatures?.updated) + (def.signatures?.age > 3 ? ' (' + def.signatures.age + ' days ago)' : ''), updating ? el('small', { class: 'ws-size' }, 'Updating…') : btn('Update now', updateDefs, false, { 'data-k': 'defs' })),
      row('Controlled folder access', { on: 'On: only apps you trust can change your Documents, Pictures and Desktop.', off: 'Off. It stops unknown apps (like ransomware) changing your files.', audit: 'Only noting what it would block.', partly: 'Partly on.' }[def.cfa] ?? 'Windows didn\'t say.'),
      row('Tamper protection', def.tamper ? 'On: other apps can\'t switch Defender\'s settings off.' : 'Off. Only Windows\' own Security app can turn it on.'))
    for (const o of d.others ?? []) out.push(row(o.name, (o.on ? 'On' : 'Switched off') + ' · ' + (o.upToDate ? 'definitions up to date' : 'definitions out of date')))
    out.push(el('h4', {}, 'Threats found'))
    const th = d.threats ?? []
    if (d.threatsWhy && !th.length) out.push(say(d.threatsWhy))
    else if (!th.length) out.push(say('No threats found.'))
    else out.push(el('div', { class: 'ws-list' }, th.slice(0, 30).map(x => el('div', { class: 'ws-app ws-threat' + (x.active ? ' live' : ''), 'data-threat': x.id }, el('span', { class: 'ws-name' }, el('b', { title: x.name }, x.name), el('small', { title: (x.files ?? []).join('\n') }, [x.severity !== 'unknown' ? x.severity[0].toUpperCase() + x.severity.slice(1) + ' risk' : null, dayOf(x.when), x.files?.[0]].filter(Boolean).join(' · '))), el('span', { class: 'ws-act' }, x.action)))))
    out.push(el('h4', {}, 'Firewall'), say('The firewall blocks connections nobody asked for. Windows uses a different setting for each kind of network.'))
    const fw = d.firewall ?? {}
    if (fw.why) out.push(say(fw.why))
    for (const p of fw.profiles ?? []) out.push(flip(p.name + (p.active ? ' · you\'re on one now' : ''), p.on ? 'On.' : 'Off: nothing is blocking unwanted connections on ' + p.plural + '.', p.on, on => firewall(p, on), { 'data-k': 'fw:' + p.id }))
    for (const o of fw.others ?? []) out.push(row(o.name, o.on ? 'On: another firewall is in charge.' : 'Switched off.'))
    return out
  }
  const ago = s => s?.end ? dayOf(s.end) : s?.age != null ? (s.age === 0 ? 'today' : plural(s.age, 'day', 'days') + ' ago') : 'never'
  function fixes(list) {
    if (!list.length) return []
    return [el('div', { class: 'ws-fixes' }, list.map((f, i) => el('div', { class: 'set ws-row ws-fix', 'data-level': f.level, style: 'cursor:default' }, el('span', {}, el('b', {}, f.title), el('small', {}, LEVEL[f.level] + ' · ' + f.text)),
      f.action ? el('div', { class: 'ws-right' }, btn(f.action.label, () => act(f.action), f.level !== 'warn', { 'data-k': 'fix:' + i })) : '')))]
  }
  /* an action offered in the list of things to fix */
  async function act(a) {
    if (a.do === 'security.scan') return startScan(a.kind)
    if (a.do === 'security.update') return updateDefs()
    if (a.do === 'backup.restorepoint') return restorePoint()
    if (a.do === 'backup.open') return openIt(a.what)
    const words = { 'security.realtime': ['Turn real-time protection on?', 'Windows asks for your permission first.'], 'security.firewall': ['Turn the firewall on?', 'Windows asks for your permission first.'], 'security.remove': ['Remove the threats?', 'Microsoft Defender removes what it found and hasn\'t dealt with. Windows asks for your permission first.'] }[a.do] ?? [a.label + '?', '']
    if (!await sure({ title: words[0], text: words[1], ok: a.label, no: 'Not now' })) return
    const { do: what, label, ...o } = a, r = await ask(what, o, 600000)
    if (dry(r, 'changed')) toast('Done.')
    load('security')
  }
  async function firewall(p, on) {
    if (!on && !await sure({ title: 'Turn the firewall off for ' + p.plural + '?', text: 'Nothing would block unwanted connections on them. Only do this if an app you trust tells you to. Windows asks for your permission first.', ok: 'Turn off', no: 'Keep it on', danger: true })) return load('security')
    const r = await ask('security.firewall', { profile: p.id, on }, 600000); dry(r, 'changed'); load('security')
  }
  async function startScan(kind) {
    if (!await sure({ title: (kind === 'full' ? 'Run a full scan?' : 'Run a quick scan?'), text: kind === 'full' ? 'It checks every file on every drive: an hour or more. You can carry on using the PC.' : 'It checks the places threats usually hide, in a few minutes.', ok: 'Scan', no: 'Not now' })) return
    const r = await ask('security.scan', { kind }, 600000)
    if (dry(r, 'scanned')) { scan = { step: 'scanning', kind, percent: 0, seconds: 0 }; draw() }
  }
  async function stopScan() { const r = await ask('security.scan.stop'); dry(r, 'stopped') }
  async function updateDefs() { const r = await ask('security.update'); if (dry(r, 'updated')) { updating = true; draw() } }

  // ---- Backup
  function backup(d) {
    const v = d.verdict ?? {}, od = d.onedrive ?? {}, fh = d.fileHistory ?? {}, rp = d.restore ?? {}, out = []
    out.push(status(v.level === 'ok' ? 'ok' : v.level ?? 'ok', v.title ?? 'Asking Windows…', v.ok ? 'If this PC broke, your files would still be safe somewhere else.' : 'If this PC broke or was stolen, files that are only on it would be lost.'))
    out.push(...fixes(v.fix ?? []))
    out.push(el('h4', {}, 'OneDrive folder backup'), say('OneDrive can keep your Desktop, Documents and Pictures in your Microsoft account, so they are safe if this PC isn\'t.'))
    for (const f of od.folders ?? []) out.push(row(f.name, (f.backedUp ? 'Backed up to OneDrive' : 'Only on this PC') + (f.path ? ' · ' + f.path : ''), el('small', { class: f.backedUp ? 'ws-on' : 'ws-size' }, f.backedUp ? 'Backed up' : 'Not backed up')))
    out.push(row('OneDrive', !od.installed ? 'Not installed.' : [od.signedIn ? 'Signed in' + (od.accounts?.find(a => a.email)?.email ? ' as ' + od.accounts.find(a => a.email).email : '') : 'Not signed in', od.running ? 'running' : 'not running'].join(' · ') + '. Choose which folders it backs up in its own settings: Sync and back up, Manage backup.',
      od.installed ? btn('Open OneDrive', () => openIt('onedrive'), false, { 'data-k': 'onedrive' }) : ''))
    out.push(el('h4', {}, 'File History'), row('File History', { on: 'On: it copies your files to ' + (fh.target?.name ?? 'a backup drive') + ' every hour.', off: 'Off.', 'not-set-up': 'Not set up. It copies your files to a USB drive every hour, and keeps the older versions.', policy: 'Switched off by your organisation.', unknown: 'Windows didn\'t say.' }[fh.state] ?? 'Windows didn\'t say.',
      el('small', { class: fh.state === 'on' ? 'ws-on' : 'ws-size' }, fh.state === 'on' ? 'On' : 'Off')))
    if (fh.state === 'on') out.push(row('Last copied', dayOf(fh.last) + (fh.target?.path ? ' · to ' + fh.target.path : '')))
    if (fh.problem) out.push(say(fh.problem))
    out.push(el('h4', {}, 'Restore points'), say('A restore point lets Windows go back to how its own files and settings were (your files stay as they are) if an update, a driver or an app goes wrong.'))
    out.push(row('Last restore point', rp.last ? dayOf(rp.last.when) + (rp.last.name ? ' · ' + rp.last.name : '') : 'None lately.', btn('Create a restore point', restorePoint, true, { 'data-k': 'restore' })))
    for (const x of (rp.recent ?? []).slice(1, 5)) out.push(row(x.name ?? 'Restore point', dayOf(x.when)))
    out.push(row('System Protection', 'Windows\' own box: switch restore points on for a drive, choose how much space they use, or go back to one.', btn('System Protection', () => openIt('protection'), false, { 'data-k': 'protection' })))
    out.push(el('h4', {}, 'Only in Windows\' own Settings'), say('Remembering your apps, preferences and Wi-Fi passwords on your Microsoft account (the other half of Windows Backup), and choosing File History\'s drive, are only in Windows\' own Settings and Control Panel, which can\'t open without Explorer. They stay as they were set; "Show normal desktop" brings Explorer back if you need them.'))
    return out
  }
  async function restorePoint() {
    if (!await sure({ title: 'Create a restore point?', text: 'Windows saves how its own files and settings are now, as "Made in Workstation". It asks for your permission first, and makes at most one a day.', ok: 'Create', no: 'Not now' })) return
    const r = await ask('backup.restorepoint', {}, 900000)
    if (dry(r, 'made')) toast(r.data?.made ? 'Restore point made.' : r.data?.why || 'Windows didn\'t make one.')
    load('backup')
  }
  async function openIt(what) { const r = await ask('backup.open', { what }); if (r.ok && r.data?.dry) toast('Test copy: nothing was opened.'); else if (!r.ok) toast(r.error || 'It didn\'t open.') }

  /* news from the shell core */
  hear('shell.ev', m => {
    const d = m.data ?? {}
    if (m.ev === 'store.progress') { prog = d; if (now() === 'getapps') draw() }
    else if (m.ev === 'store.done') {
      prog = null; const ok = d.ok?.length ?? 0, bad = d.failed ?? []
      toast(bad.length ? (bad.length === 1 ? (bad[0].name ?? bad[0].id) + ': ' + (bad[0].error ?? 'it didn\'t work.') : plural(bad.length, 'app', 'apps') + ' didn\'t ' + (d.kind === 'update' ? 'update' : 'install') + '.') : d.kind === 'winget' ? 'winget is set up.' : ok > 1 ? plural(ok, 'app', 'apps') + ' updated.' : d.kind === 'update' ? 'Updated.' : 'Installed.')
      ups = null; upsAsked = false; if (pick) open(pick); load('getapps')
    }
    else if (m.ev === 'security.scan') { scan = d.step === 'scanning' ? d : null; if (d.step === 'done') toast(d.threats ? plural(d.threats, 'threat', 'threats') + ' found. See Windows Security.' : 'Scan finished: no threats found.'); else if (d.step === 'failed') toast(d.error || 'The scan didn\'t finish.'); if (now() === 'security') d.step === 'scanning' ? draw() : load('security') }
    else if (m.ev === 'security.update') { updating = d.step === 'updating'; if (d.step === 'done') toast('Virus definitions updated.'); else if (d.step === 'failed') toast(d.error); if (now() === 'security') d.step === 'updating' ? draw() : load('security') }
    else if (m.ev === 'security.changed') { if (now() === 'security') load('security') }
    else if (m.ev === 'backup.changed') { if (now() === 'backup') load('backup') }
  })

  return {
    pages: SYS_PAGES,
    read: { getapps: () => ask('store.state'), security: () => ask('security.state'), backup: () => ask('backup.state', {}, 90000) },
    body: { getapps, security, backup },
  }
}
