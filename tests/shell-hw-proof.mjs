// Quick settings and Safely remove on this PC's real hardware, checked against Windows' own readings and timed against them.
// A test-mode core (no windows, changes nothing) answers the same pipe calls quick settings uses; each answer is compared with a
// reading that doesn't come from the core: Core Audio, Windows' radio, Wi-Fi, Bluetooth and battery calls (the ones Settings and
// Explorer's flyouts use) through tests\hwprobe\HwProbe.exe, plus netsh, powercfg, the device list, WMI and the monitor itself.
// Only two changes are made, each put back at once: the volume nudged by 1 for 0.4 s (Windows' own listener and the core must both
// hear it, and hear it go back), and the monitor's brightness written with the value it already has. Nothing is toggled, joined,
// switched or ejected: those paths answer dry here (and are proven in Windows Sandbox where it can).
//   node tests/shell-hw-proof.mjs     (VERBOSE=1: every check; results also in data-tests\hw-proof.json)
import { spawn, execFileSync } from 'node:child_process'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
import fs from 'node:fs'; import os from 'node:os'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'hwproof'
let good = 0, bad = 0; const fails = [], report = {}, item = k => (report[k] ??= { checks: 0, failed: [], numbers: {} })
let cur = 'start'; const is = (n, ok, extra) => { ok ? good++ : bad++; item(cur).checks++; if (!ok) { item(cur).failed.push(n); fails.push(cur + ': ' + n) } if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n + (!ok && extra !== undefined ? '   ' + JSON.stringify(extra).slice(0, 300) : '')) }
const note = s => console.log('note  ' + s), num = (k, v) => { item(cur).numbers[k] = v }
const hide = { windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }
const run = (f, a) => { try { return execFileSync(f, a, hide) } catch (e) { return e.stdout || '' } }
const timed = (f, a) => { const t = performance.now(); const out = run(f, a); return { out, ms: performance.now() - t } }
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null }, r1 = v => v == null ? null : Math.round(v * 10) / 10
const sleep = ms => new Promise(r => setTimeout(r, ms))

/* The probe: built here (like build-shell.cmd) into the temp folder, rebuilt when its source changes. */
const src = path.join(root, 'tests', 'hwprobe', 'HwProbe.cs'), pdir = path.join(os.tmpdir(), 'ws-hwproof'), probeExe = path.join(pdir, 'HwProbe.exe')
if (!fs.existsSync(probeExe) || fs.statSync(probeExe).mtimeMs < fs.statSync(src).mtimeMs) {
    fs.mkdirSync(pdir, { recursive: true })
    let csc = 'C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\MSBuild\\Current\\Bin\\Roslyn\\csc.exe'; if (!fs.existsSync(csc)) csc = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
    const NET = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319', WINMD = 'C:\\Program Files (x86)\\Windows Kits\\10\\UnionMetadata\\10.0.26100.0\\Windows.winmd'
    execFileSync(csc, ['-nologo', '-target:exe', '-platform:x64', '-optimize+', '-out:' + probeExe, '-r:System.Web.Extensions.dll', '-r:' + WINMD, `-r:${NET}\\System.Runtime.WindowsRuntime.dll`, `-r:${NET}\\System.Runtime.dll`, `-r:${NET}\\System.Runtime.InteropServices.WindowsRuntime.dll`, src], { windowsHide: true, stdio: 'inherit' })
}
const probe = spawn(probeExe, [], { windowsHide: true }), pq = []
readline.createInterface({ input: probe.stdout }).on('line', l => pq.shift()?.(JSON.parse(l)))
const P = q => new Promise(r => { pq.push(r); probe.stdin.write(JSON.stringify(q) + '\n') })
const Pt = async q => { const t = performance.now(); const a = await P(q); a.trip = performance.now() - t; return a }

/* The test-mode core. */
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id } })
await new Promise(r => readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) r() }))
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
const waiting = new Map(), events = []; let n = 0
readline.createInterface({ input: sock }).on('line', l => { const at = Date.now(), o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } else if (o.ev) { o.at = performance.timeOrigin + performance.now(); o.atMs = at; events.push(o) } })
const ask = q => new Promise(r => { const i = ++n; waiting.set(i, r); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })
const askT = async q => { const t = performance.now(); const a = await ask(q); a.trip = performance.now() - t; return a }
const times = async (f, k = 7) => { const a = []; for (let i = 0; i < k; i++) a.push(await f()); return r1(median(a)) }

let a = await ask({ do: 'hello' }); is('the core runs in test mode', a.data.test === true && a.data.parts.includes('quick') && a.data.parts.includes('eject'))
const S = (await ask({ do: 'quick.state', fresh: true })).data
const coreWarm = await times(async () => (await askT({ do: 'quick.state' })).trip, 11)
note(`the core's whole quick settings answer (all sections): ${coreWarm} ms warm`)
report.coreStateMs = coreWarm

/* One PowerShell run for the WMI and device-list readings, each timed inside it. */
const psOut = run('powershell', ['-NoProfile', '-NonInteractive', '-Command', `
$o = @{}; $t = [Diagnostics.Stopwatch]::StartNew()
$o.drives = @(Get-CimInstance Win32_LogicalDisk | ForEach-Object { @{ letter = $_.DeviceID.Substring(0,1); type = [int]$_.DriveType; fs = $_.FileSystem; size = [int64]$_.Size; free = [int64]$_.FreeSpace; label = $_.VolumeName } }); $o.drivesMs = $t.Elapsed.TotalMilliseconds
$t.Restart(); $o.battery = @(Get-CimInstance Win32_Battery).Count; $o.batteryMs = $t.Elapsed.TotalMilliseconds
$t.Restart(); $o.bt = @(Get-PnpDevice -PresentOnly | Where-Object { $_.InstanceId -match '^(BTHENUM|BTHLE)\\\\DEV_' } | ForEach-Object { $p = Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName '{83DA6326-97A6-4088-9453-A1923F573B29} 15','DEVPKEY_Device_ContainerId' -ErrorAction SilentlyContinue; @{ name = $_.FriendlyName; id = $_.InstanceId; connected = [bool]($p | Where-Object KeyName -like '*} 15').Data; container = [string]($p | Where-Object KeyName -eq 'DEVPKEY_Device_ContainerId').Data } }); $o.btMs = $t.Elapsed.TotalMilliseconds
$t.Restart(); try { $o.wmiBright = @(Get-CimInstance -Namespace root/wmi WmiMonitorBrightness -ErrorAction Stop | ForEach-Object { @{ inst = $_.InstanceName; value = [int]$_.CurrentBrightness } }) } catch { $o.wmiBright = @(); $o.wmiBrightWhy = $_.Exception.Message }; $o.wmiBrightMs = $t.Elapsed.TotalMilliseconds
$o.busTypes = @(Get-PhysicalDisk | ForEach-Object { [string]$_.BusType }); $o.usbDisks = @(Get-CimInstance Win32_DiskDrive | Where-Object { $_.InterfaceType -eq 'USB' -or $_.MediaType -match 'Removable' }).Count
$o | ConvertTo-Json -Depth 5 -Compress`]).trim()
const W = JSON.parse(psOut || '{}')

/* ---------------- Sound ---------------- */
cur = 'sound'
const ps = await P({ do: 'sound' }), snd = S.sound
is('Core Audio answers the probe', !ps.error, ps.error)
if (snd?.output && ps.output) {
    is(`the output in use is the same device (${ps.output.name})`, snd.output.id === ps.output.id)
    is('its name is the same', snd.output.name === ps.output.name)
    is(`its volume is the same (${snd.output.volume} vs Windows ${ps.output.volume})`, snd.output.volume === ps.output.volume)
    is(`mute is the same (${snd.output.muted})`, snd.output.muted === ps.output.muted)
    is('the same output devices are listed', JSON.stringify(snd.outputs.map(d => d.id).sort()) === JSON.stringify(ps.outputs.map(d => d.id).sort()), [snd.outputs, ps.outputs])
    is('with the same names', snd.outputs.every(d => ps.outputs.find(x => x.id === d.id)?.name === d.name))
}
if (snd?.input && ps.input) {
    is(`the microphone in use is the same (${ps.input.name})`, snd.input.id === ps.input.id)
    is(`the microphone's volume and mute are the same (${snd.input.volume}, muted ${snd.input.muted})`, snd.input.volume === ps.input.volume && snd.input.muted === ps.input.muted)
    is('the same microphones are listed', JSON.stringify(snd.inputs.map(d => d.id).sort()) === JSON.stringify(ps.inputs.map(d => d.id).sort()))
}
num('probeMs', r1(median(await Promise.all([0, 1, 2, 3, 4].map(() => P({ do: 'sound' }))).then(x => x.map(y => y.ms)))))
/* The live check: Windows' own listener (a second probe, like Explorer's volume flyout) and the core must both hear a 1-step
   nudge and its undo. The volume is back within about 0.4 s, to the exact same value. */
if (snd?.output && ps.output) {
    const lis = spawn(probeExe, ['listen'], { windowsHide: true }), heard = []
    await new Promise(r => readline.createInterface({ input: lis.stdout }).on('line', l => { const o = JSON.parse(l); if (o.ready) r(); else heard.push(o) }))
    const lat = { core: [], windows: [], coreBack: [], windowsBack: [] }; let allBack = true
    for (let round = 0; round < 3; round++) {
        events.length = 0; heard.length = 0
        const nd = await P({ do: 'nudge', hold: 400 })
        if (nd.error) { is('the volume nudge ran', false, nd.error); break }
        allBack &&= nd.restored === true
        const end = Date.now() + 2000; let cTo, cBack
        while (Date.now() < end && !(cTo && cBack)) {
            await sleep(10)
            const se = events.filter(e => e.ev === 'quick.changed' && e.data.what === 'sound')
            cTo ??= se.find(e => e.data.sound.output?.volume === nd.to); cBack ??= se.find(e => cTo && e.at > cTo.at && e.data.sound.output?.volume === nd.from)
        }
        /* timed from the moment the change was asked for (Windows' own listener can hear it before the asking call returns) */
        const wTo = heard.find(h => h.volume === nd.to), wBack = heard.find(h => h.heard >= nd.backStart && h.volume === nd.from)
        if (cTo) lat.core.push(cTo.at - nd.setStart); if (cBack) lat.coreBack.push(cBack.at - nd.backStart)
        if (wTo) lat.windows.push(wTo.heard - nd.setStart); if (wBack) lat.windowsBack.push(wBack.heard - nd.backStart)
        is(`round ${round + 1}: the core heard ${nd.from} -> ${nd.to} and back`, !!cTo && !!cBack)
        is(`round ${round + 1}: Windows' own listener heard it too`, !!wTo && !!wBack)
        await sleep(300)
    }
    lis.stdin.end(); lis.kill()
    is('the volume went back to exactly the same value every time', allBack)
    num('heardMs', { core: r1(median(lat.core)), windows: r1(median(lat.windows)), coreBack: r1(median(lat.coreBack)), windowsBack: r1(median(lat.windowsBack)) })
    note(`volume change heard: core ${r1(median(lat.core))} ms, Windows' own listener ${r1(median(lat.windows))} ms (undo: ${r1(median(lat.coreBack))} vs ${r1(median(lat.windowsBack))} ms)`)
    /* The changes a person makes stay dry here: device switching and the microphone's mute never run on this PC. */
    const other = snd.outputs.find(d => !d.default)
    if (other) { a = await ask({ do: 'sound.set', device: other.id }); is(`switching to ${other.name} answers dry (never run here)`, a.ok && a.data.dry === true && a.data.would.device === other.id) }
    a = await ask({ do: 'sound.set', mic: !snd.input?.muted }); is('muting the microphone answers dry (never run here)', !snd.input || a.ok && a.data.dry === true)
}
note('volume keys: a test-mode core ignores them by design (Quick.cs, Key: returns when testing), so there is no stand-in on this PC; Sandbox presses them for real (quick.ps1)')
const sndEnd = (await P({ do: 'sound' })).output
is('sound is exactly as found', sndEnd && sndEnd.id === ps.output.id && sndEnd.scalar === ps.output.scalar && sndEnd.muted === ps.output.muted)

/* ---------------- Wi-Fi ---------------- */
cur = 'wifi'
const secOf = s => /owe|enhanced open/i.test(s) ? 'owe' : /open/i.test(s) ? 'open' : /enterprise/i.test(s) ? 'enterprise' : /wep/i.test(s) ? 'wep' : /personal|psk|sae/i.test(s) ? 'personal' : 'other'
const netshNets = txt => { const m = new Map(); let ssid = null, sec = null
    for (const l of txt.split(/\r?\n/)) { let x
        if ((x = l.match(/^SSID \d+ : ?(.*)$/))) { ssid = x[1].trim(); sec = null } else if ((x = l.match(/^\s+Authentication\s*: (.+)$/))) sec = secOf(x[1])
        else if ((x = l.match(/^\s+Signal\s*: (\d+)%/)) && ssid) { const o = m.get(ssid) || { ssid, signal: 0, security: sec }; o.signal = Math.max(o.signal, +x[1]); m.set(ssid, o) } }
    m.delete(''); return m }
let wl, nn, tries = 0
do { /* the core and netsh each read Windows' last look at the air; a new look can land between them, so read both again if they differ */
    wl = (await ask({ do: 'wifi.list' })).data; nn = netshNets(run('netsh', ['wlan', 'show', 'networks', 'mode=bssid']))
    if (JSON.stringify(wl.networks.map(x => x.ssid).sort()) === JSON.stringify([...nn.keys()].sort())) break; await sleep(1500)
} while (++tries < 4)
is(`the same networks are in range as netsh lists (${wl.networks.length}: ${wl.networks.map(x => x.ssid).join(', ')})`, JSON.stringify(wl.networks.map(x => x.ssid).sort()) === JSON.stringify([...nn.keys()].sort()), { core: wl.networks.map(x => x.ssid), netsh: [...nn.keys()] })
for (const x of wl.networks) { const y = nn.get(x.ssid); if (!y) continue
    is(`${x.ssid}: the same security (${x.security})`, x.security === y.security, y)
    is(`${x.ssid}: the same signal, within 10 (${x.signal}% vs ${y.signal}%)`, Math.abs(x.signal - y.signal) <= 10) }
const ni = run('netsh', ['wlan', 'show', 'interfaces']), nf = k => (ni.match(new RegExp('^\\s*' + k + '\\s*:\\s*(.+)$', 'm')) || [])[1]?.trim()
const wf = S.wifi
is(`the state is the same as netsh's (${nf('State')})`, (nf('State') === 'connected') === (wf.state === 'connected'))
if (wf.state === 'connected') {
    is(`the connected network is the same (${wf.ssid})`, wf.ssid === nf('SSID') && wf.profile === nf('Profile'))
    is(`its signal is the same, within 10 (${wf.signal}% vs ${nf('Signal')})`, Math.abs(wf.signal - parseInt(nf('Signal'))) <= 10)
    is('it is the one marked connected in the list', wl.networks.find(x => x.connected)?.ssid === wf.ssid)
}
const pw = await P({ do: 'wifi' })
is(`Windows' own Wi-Fi call (the flyout's) agrees on the connected network (${pw.connected})`, !pw.error && pw.connected === (wf.state === 'connected' ? wf.ssid : null), pw.error)
const winrtNames = [...new Set((pw.networks || []).map(x => x.ssid).filter(Boolean))].sort()
is(`and names the same networks (${winrtNames.length})`, JSON.stringify(winrtNames) === JSON.stringify(wl.networks.map(x => x.ssid).sort()), { winrt: winrtNames })
num('coreListMs', await times(async () => (await askT({ do: 'wifi.list' })).trip)); num('netshMs', r1(median([0, 1, 2].map(() => timed('netsh', ['wlan', 'show', 'networks']).ms))))
num('windowsCallMs', r1(median(await Promise.all([0, 1, 2].map(() => P({ do: 'wifi' }))).then(x => x.map(y => y.ms)))))
a = await ask({ do: 'wifi.list', scan: true }); is('a scan is never asked for here', a.data.scanned === false)
if (wf.state === 'connected') { a = await ask({ do: 'wifi.disconnect' }); is('disconnecting answers dry (never run here)', a.ok && a.data.dry === true)
    a = await ask({ do: 'wifi.connect', profile: wf.profile }); is('joining answers dry (never run here)', a.ok && a.data.dry === true) }

/* ---------------- Radios and airplane mode ---------------- */
cur = 'radios'
const pr = await P({ do: 'radios' }), R = S.radios, rk = k => { const l = (pr.radios || []).filter(x => x.Kind === k || x.kind === k); return !l.length ? 'none' : l.some(x => x.state === 'On') ? 'on' : l.some(x => x.state === 'Off') ? 'off' : l.some(x => x.state === 'Disabled') ? 'disabled' : 'unknown' }
is(`Wi-Fi radio: ${R.wifi}, as Windows says (${rk('WiFi')})`, R.wifi === rk('WiFi'))
is(`Bluetooth radio: ${R.bluetooth}, as Windows says (${rk('Bluetooth')})`, R.bluetooth === rk('Bluetooth'))
is(`mobile data radio: ${R.mobile}, as Windows says (${rk('MobileBroadband')})`, R.mobile === rk('MobileBroadband'))
const air = (run('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\RadioManagement\\SystemRadioState', '/ve']).match(/REG_DWORD\s+0x([0-9a-f]+)/i) || [])[1]
if (air !== undefined) is(`airplane mode: ${R.airplane}, as Windows' saved setting says`, R.airplane === (parseInt(air, 16) === 1))
const radioLine = (ni.match(/Radio status[\s\S]*?Software (On|Off)/) || [])[1]
if (radioLine) is(`the Wi-Fi switch agrees with netsh (software ${radioLine})`, (radioLine === 'On') === (R.wifi === 'on'))
num('windowsCallMs', { first: r1(pr.ms), again: r1(median(await Promise.all([0, 1, 2, 3, 4].map(() => P({ do: 'radios' }))).then(x => x.map(y => y.ms)))) })
num('coreMs', 'from memory, kept fresh by Windows\' own change messages (in the whole answer above)')
for (const k of ['wifi', 'bluetooth', 'airplane']) for (const on of [true, false]) { a = await ask({ do: 'radio.set', kind: k, on }); is(`${k} ${on ? 'on' : 'off'} answers dry (never run here)`, a.ok && a.data.dry === true) }

/* ---------------- Bluetooth ---------------- */
cur = 'bluetooth'
const bl = await askT({ do: 'bluetooth.list' }), cb = bl.data.devices || [], pb = await P({ do: 'bluetooth' }), pnp = W.bt || []
const pnpDevices = [...new Map(pnp.map(d => [d.container || d.id, d])).values()]
is(`the same number of paired devices as Windows' device list (${cb.length} vs ${pnpDevices.length})`, cb.length === pnpDevices.length, { core: cb, pnp })
is(`and as Windows' own Bluetooth call (Settings' list: ${(pb.devices || []).length})`, !pb.error && cb.length === new Set(pb.devices.map(d => d.address)).size, pb)
const names = l => l.map(d => d.name).sort().join('|')
is(`with the same names (${cb.map(d => d.name).join(', ')})`, names(cb) === names(pnpDevices) && names(cb) === names(pb.devices || []))
is('each connected as Windows says', cb.filter(d => d.connected).length === pnpDevices.filter(d => d.connected).length && cb.filter(d => d.connected).length === (pb.devices || []).filter(d => d.connected).length)
num('coreMs', await times(async () => (await askT({ do: 'bluetooth.list' })).trip, 5)); num('windowsCallMs', r1(median(await Promise.all([0, 1, 2].map(() => P({ do: 'bluetooth' }))).then(x => x.map(y => y.ms)))))
num('deviceListMs', r1(W.btMs))

/* ---------------- Battery, power mode, brightness ---------------- */
cur = 'battery'
const pbat = await P({ do: 'battery' }), bat = S.battery
is(`battery present: ${bat.present}, as Win32_Battery says (${W.battery})`, bat.present === (W.battery > 0))
is(`and as Windows' own battery report says (${pbat.status})`, bat.present === (pbat.status !== 'NotPresent'))
if (bat.present) { is(`percent ${bat.percent}, as Windows says (${pbat.percent})`, bat.percent === pbat.percent); is('charging as Windows says', bat.charging === ((pbat.flag & 8) !== 0)) }
is('plugged in as Windows says', bat.plugged === (pbat.ac === 1 ? true : pbat.ac === 0 ? false : null))
is('battery saver as Windows says', bat.saver === (pbat.saver === 1))
num('windowsCallMs', r1(pbat.winrtMs)); num('wmiMs', r1(W.batteryMs))
cur = 'power'
const pp = await P({ do: 'power' }), pwr = S.power, pcfg = timed('powercfg', ['/getactivescheme'])
const pcPlan = (pcfg.out.match(/[0-9a-f-]{36}/i) || [])[0], pcName = (pcfg.out.match(/\(([^)]+)\)/) || [])[1]
is(`the power plan is the one powercfg says (${pcName})`, pwr.planId === pcPlan && pwr.plan === pcName)
const modeName = g => ({ '961cc777-2547-4f9d-8174-7d86181b8a7a': 'efficiency', '00000000-0000-0000-0000-000000000000': 'balanced', 'ded574b5-45a0-4f42-8737-46345c09c238': 'performance' })[g] || 'other'
is(`the power mode is the one Windows says (${pwr.mode})`, pwr.mode === modeName(pp.actual) && pwr.effective === modeName(pp.effective))
const ov = run('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes', '/v', 'ActiveOverlayAcPowerScheme']), ovId = (ov.match(/REG_SZ\s+([0-9a-f-]{36})/i) || [])[1] || '00000000-0000-0000-0000-000000000000'
is('and the one Windows saved', pwr.mode === modeName(ovId))
is(`it can be changed only with the Balanced plan, as in Settings (${pwr.canChange ? 'can change' : 'fixed by ' + pwr.plan})`, pwr.canChange === (pcPlan === '381b4222-f694-41f0-9685-ff5bb260df2e'))
num('windowsCallMs', r1(pp.ms)); num('powercfgMs', r1(pcfg.ms))
cur = 'brightness'
const d0 = await P({ do: 'ddc' }), scr = S.brightness.screens, ext = scr.filter(x => x.kind === 'external'), bi = scr.filter(x => x.kind === 'builtin')
is(`built-in screens: ${bi.length}, as WMI says (${(W.wmiBright || []).length})`, bi.length === (W.wmiBright || []).length)
for (const x of bi) is(`${x.name}: ${x.value}%, as WMI says`, x.value === W.wmiBright.find(w => x.id === 'builtin:' + w.inst)?.value)
const mons = (d0.monitors || []).filter(m => m.ok)
is(`monitors answering over their cable: ${ext.filter(x => x.supported).length}, as the monitors themselves say (${mons.length})`, ext.filter(x => x.supported).length === mons.length)
for (const x of ext.filter(x => x.supported)) {
    const m = mons.find(m => x.id === 'ddc:' + m.device + (m.index > 0 ? '#' + m.index : ''))
    is(`${x.name}: ${x.value}%, as the monitor itself says (${m ? m.cur + ' of ' + m.max : 'not found'})`, m && x.value === Math.round(m.cur * 100 / m.max))
}
num('monitorReadMs', r1(median(mons.map(m => m.readMs))))
if (mons.length) { /* the same value written back, with the very call the core makes for a change */
    const w = await P({ do: 'ddc-rewrite' }); const m = (w.monitors || []).filter(x => x.ok)
    is('the monitor took its own brightness written back (the core\'s call), unchanged', m.length > 0 && m.every(x => x.wrote === true && x.reread === x.cur), w)
    num('monitorWriteMs', r1(median(m.map(x => x.writeMs))))
    const after = (await ask({ do: 'quick.state', fresh: true })).data.brightness.screens
    is('and the core reads the same brightness afterwards', ext.every(x => after.find(y => y.id === x.id)?.value === x.value))
}
const fresh = []; for (let i = 0; i < 3; i++) fresh.push((await askT({ do: 'quick.state', fresh: true })).trip)
num('coreFreshStateMs', r1(median(fresh)))
for (const x of ext.filter(x => x.supported)) { a = await ask({ do: 'brightness.set', screen: x.id, value: x.value > 50 ? 20 : 80 }); is('a brightness change answers dry (never run here)', a.ok && a.data.dry === true) }

/* ---------------- Drives and Safely remove ---------------- */
cur = 'drives'
const dr = await askT({ do: 'drives' }), cd = dr.data, wd = W.drives || []
const kindOf = t => ({ 2: 'removable', 3: 'fixed', 4: 'network', 5: 'cdrom', 6: 'ram' })[t] || 'unknown'
is(`the same drive letters as Win32_LogicalDisk (${cd.map(d => d.letter).join(' ')})`, cd.map(d => d.letter).sort().join() === wd.map(d => d.letter).sort().join())
for (const d of cd) { const w = wd.find(x => x.letter === d.letter); if (!w) continue
    is(`${d.letter}: the same kind (${d.kind})`, d.kind === kindOf(w.type))
    if (d.ready) { is(`${d.letter}: the same size and format (${(d.size / 1e9).toFixed(1)} GB ${d.format})`, d.size === w.size && d.format === w.fs); is(`${d.letter}: the same free space, within 0.1% (it moves)`, Math.abs(d.free - w.free) <= Math.max(50e6, w.size * 0.001)); is(`${d.letter}: the same label`, (d.label || '') === (w.label || '')) } }
const rm = await askT({ do: 'drive.removable' }), expectOut = wd.filter(d => d.type === 2).length + (W.usbDisks || 0)
is(`drives that can come out: ${rm.data.length}, as Windows says (${expectOut}: removable drives and USB disks; bus types here: ${[...new Set(W.busTypes)].join(', ')})`, rm.data.length === expectOut, rm.data)
for (const d of cd.filter(d => d.kind === 'fixed' && !rm.data.some(x => x.letter === d.letter))) { a = await ask({ do: 'drive.eject', letter: d.letter }); is(`${d.letter}: refused plainly (inside the PC)`, a.ok === false && /can't be taken out|where Windows is/.test(a.error), a) }
for (const d of rm.data) { a = await ask({ do: 'drive.eject', letter: d.letter }); is(`${d.letter}: eject answers dry (never run here)`, a.ok && a.data.dry === true) }
num('coreMs', await times(async () => (await askT({ do: 'drives' })).trip, 5)); num('wmiMs', r1(W.drivesMs)); num('coreRemovableMs', r1(rm.trip))

/* ---------------- Left as found ---------------- */
cur = 'end'
const E = (await ask({ do: 'quick.state', fresh: true })).data
is('the volume, mute and sound device are as found', E.sound.output.id === S.sound.output.id && E.sound.output.volume === S.sound.output.volume && E.sound.output.muted === S.sound.output.muted)
is('the microphone is as found', !S.sound.input || E.sound.input.muted === S.sound.input.muted && E.sound.input.volume === S.sound.input.volume)
is('Wi-Fi is as found', E.wifi.state === S.wifi.state && E.wifi.ssid === S.wifi.ssid)
is('every radio is as found', ['wifi', 'bluetooth', 'mobile', 'airplane'].every(k => E.radios[k] === S.radios[k]))
is('the power plan and mode are as found', E.power.planId === S.power.planId && E.power.modeId === S.power.modeId)
is('brightness is as found', S.brightness.screens.every(x => E.brightness.screens.find(y => y.id === x.id)?.value === x.value))

await ask({ do: 'quit' }); sock.destroy(); probe.stdin.write('{"do":"quit"}\n')
fs.mkdirSync(path.join(root, 'data-tests'), { recursive: true }); fs.writeFileSync(path.join(root, 'data-tests', 'hw-proof.json'), JSON.stringify(report, null, 2))
console.log('\n' + Object.entries(report).filter(([, v]) => v && v.checks !== undefined).map(([k, v]) => `${k.padEnd(11)} ${String(v.checks - v.failed.length).padStart(3)}/${v.checks}  ${JSON.stringify(v.numbers)}`).join('\n'))
console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
