// Quick settings checks against the test-mode shell core: the state answer is complete and matches what Windows itself says,
// and every change only answers with what it would do. Nothing on this PC changes: volume, sound device, Wi-Fi, radios,
// power mode and brightness are read before and after and must be the same.   node tests/shell-quick-test.mjs  (VERBOSE=1: all)
import { spawn, execFileSync } from 'node:child_process'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), id = process.env.WS_SHELL_TEST_ID || 'quick'
let good = 0, bad = 0; const is = (n, ok) => { ok ? good++ : bad++; if (!ok || process.env.VERBOSE) console.log((ok ? 'pass  ' : 'FAIL  ') + n) }
const note = s => console.log('note  ' + s)
const run = (f, a) => { try { return execFileSync(f, a, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: id } })
await new Promise(r => readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) r() }))
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + id); await new Promise(r => sock.once('connect', r))
const waiting = new Map(), events = []; let n = 0
readline.createInterface({ input: sock }).on('line', l => { const o = JSON.parse(l); if (o.id && waiting.has(o.id)) { waiting.get(o.id)(o); waiting.delete(o.id) } else if (o.ev) events.push(o) })
const ask = q => new Promise(r => { const i = ++n; waiting.set(i, r); sock.write(JSON.stringify({ id: i, ...q }) + '\n') })
const pct = v => Number.isInteger(v) && v >= 0 && v <= 100, bool = v => typeof v === 'boolean', str = v => typeof v === 'string', opt = (v, f) => v === null || f(v)

let a = await ask({ do: 'hello' }); is('the quick settings part is loaded', a.data.parts.includes('quick')); is('it runs in test mode', a.data.test === true)
let t0 = Date.now(); a = await ask({ do: 'quick.state' }); const first = Date.now() - t0
is('quick.state answers', a.ok === true); const S = a.data; is('and says it is the test copy', S.test === true)
for (const k of ['sound', 'wifi', 'net', 'radios', 'bluetooth', 'battery', 'power', 'brightness', 'nightLight']) is(`the answer has ${k}`, S[k] !== undefined)
is(`the first answer is quick (${first} ms)`, first < 6000)
t0 = Date.now(); a = await ask({ do: 'quick.state' }); is(`a later answer is quicker (${Date.now() - t0} ms)`, Date.now() - t0 < 1500)
is('quick.state is small (under 20 KB)', JSON.stringify(a.data).length < 20000)

/* Sound */
const snd = S.sound; is('sound is read', snd && typeof snd === 'object')
if (snd) {
    is('outputs is a list', Array.isArray(snd.outputs)); is('inputs is a list', Array.isArray(snd.inputs))
    for (const d of [...snd.outputs, ...snd.inputs]) { is(`device has an id: ${d.name}`, str(d.id) && d.id.length > 5); is(`device has a name: ${d.name}`, str(d.name) && d.name.length > 0); is(`device says if it is the default: ${d.name}`, bool(d.default)) }
    is('outputs have different ids', new Set(snd.outputs.map(d => d.id)).size === snd.outputs.length)
    is('at most one default output', snd.outputs.filter(d => d.default).length <= 1); is('at most one default input', snd.inputs.filter(d => d.default).length <= 1)
    if (snd.output) {
        is('the output has a volume 0-100', pct(snd.output.volume)); is('the output says if it is muted', bool(snd.output.muted))
        is('the output is the one marked default', snd.outputs.find(d => d.default)?.id === snd.output.id); is('the output has a name', str(snd.output.name) && snd.output.name.length > 0)
        note(`sound: ${snd.output.name}, volume ${snd.output.volume}${snd.output.muted ? ', muted' : ''}; ${snd.outputs.length} outputs, ${snd.inputs.length} inputs`)
    } else note('sound: no output device')
    if (snd.input) { is('the microphone has a volume 0-100', pct(snd.input.volume)); is('the microphone says if it is muted', bool(snd.input.muted)); is('the microphone is the one marked default', snd.inputs.find(d => d.default)?.id === snd.input.id) }
}

/* Wi-Fi and network */
const wf = S.wifi; is('wifi says if there is Wi-Fi', bool(wf.present)); is('wifi says if it is on', bool(wf.on))
is('wifi has a state', ['none', 'not-ready', 'connected', 'ad-hoc', 'disconnecting', 'disconnected', 'connecting', 'discovering', 'authenticating', 'unknown'].includes(wf.state))
is('wifi why is plain', opt(wf.why, v => ['no-adapter', 'no-service', 'location'].includes(v) || v.startsWith('error')))
if (wf.state === 'connected') { is('connected Wi-Fi has a name', str(wf.ssid) && wf.ssid.length > 0 || wf.why === 'location'); is('connected Wi-Fi has a signal 0-100', pct(wf.signal) || wf.why === 'location'); is('connected Wi-Fi says if secured', bool(wf.secured) || wf.why === 'location') }
const ni = run('netsh', ['wlan', 'show', 'interfaces'])
if (wf.present && ni) {
    const st = (ni.match(/^\s*State\s*:\s*(.+)$/m) || [])[1]?.trim(), ss = (ni.match(/^\s*SSID\s*:\s*(.+)$/m) || [])[1]?.trim()
    if (st) is(`Wi-Fi state matches netsh (${st})`, (st === 'connected') === (wf.state === 'connected'))
    if (ss && wf.ssid) is('Wi-Fi name matches netsh', ss === wf.ssid)
} else if (!wf.present) is('no Wi-Fi: netsh agrees', !/^\s*State\s*:/m.test(ni))
note(`wifi: ${wf.present ? (wf.on ? 'on' : 'off') + ', ' + wf.state + (wf.ssid ? ' to ' + wf.ssid + ' (' + wf.signal + '%)' : '') : 'none (' + wf.why + ')'}`)
is('net kind is wired, wifi or none', ['wired', 'wifi', 'none'].includes(S.net.kind)); is('net says if there is internet', opt(S.net.internet, bool))
is('net kind agrees with Wi-Fi', S.net.kind !== 'wifi' || wf.state === 'connected'); note(`network: ${S.net.kind}, internet ${S.net.internet}`)

a = await ask({ do: 'wifi.list' }); const L = a.data; is('wifi.list answers', a.ok === true); is('wifi.list has a networks list', Array.isArray(L.networks))
is('wifi.list agrees there is Wi-Fi', L.present === wf.present)
for (const x of L.networks) {
    is(`network has a name: ${x.ssid}`, str(x.ssid) && x.ssid.length > 0); is(`network has a signal 0-100: ${x.ssid}`, pct(x.signal))
    is(`network says its security: ${x.ssid}`, ['open', 'owe', 'personal', 'enterprise', 'wep'].includes(x.security)); is(`network secured matches its security: ${x.ssid}`, x.secured === (x.security !== 'open'))
    is(`network says connected and known: ${x.ssid}`, bool(x.connected) && bool(x.known)); is(`a known network has its profile: ${x.ssid}`, x.known === (str(x.profile) && x.profile.length > 0))
    is(`canJoin follows security: ${x.ssid}`, x.canJoin === !['enterprise', 'wep'].includes(x.security))
}
is('one line per network name', new Set(L.networks.map(x => x.ssid)).size === L.networks.length)
is('at most one connected network', L.networks.filter(x => x.connected).length <= 1)
is('the connected network comes first', L.networks.findIndex(x => x.connected) <= 0)
const rest = L.networks.filter(x => !x.connected); is('the rest are strongest first', rest.every((x, i) => i === 0 || rest[i - 1].signal >= x.signal))
if (wf.state === 'connected' && wf.ssid) is('the connected network is the one wifi says', L.networks.find(x => x.connected)?.ssid === wf.ssid)
a = await ask({ do: 'wifi.list', scan: true }); is('test mode never asks the adapter to scan', a.ok && a.data.scanned === false)
note(`wifi networks in range: ${L.networks.length} (${L.networks.filter(x => x.known).length} known)`)

/* Radios and Bluetooth */
const R = S.radios; is('radios is read', R && typeof R === 'object')
const rs = ['on', 'off', 'disabled', 'none', 'unknown']; for (const k of ['wifi', 'bluetooth', 'mobile']) is(`radio ${k} state is plain`, rs.includes(R[k]))
is('airplane mode is true, false or unknown', opt(R.airplane, bool))
const air = run('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\RadioManagement\\SystemRadioState', '/ve']), airSaved = (air.match(/REG_DWORD\s+0x([0-9a-f]+)/i) || [])[1]
if (airSaved !== undefined && R.airplane !== null) is('airplane mode matches Windows\' saved setting', R.airplane === (parseInt(airSaved, 16) === 1))
is('test mode never asks for radio access', R.access === 'not-asked')
if (wf.present) is('the Wi-Fi radio and Wi-Fi agree', (R.wifi === 'on') === wf.on || R.wifi === 'unknown')
const B = S.bluetooth; is('bluetooth says if it is on', bool(B.on)); is('bluetooth links to Settings for pairing', B.open === 'ms-settings:bluetooth')
is('bluetooth on matches its radio', B.on === (R.bluetooth === 'on')); is('bluetooth devices is a list', Array.isArray(B.devices))
for (const d of B.devices || []) { is(`paired device has a name: ${d.name}`, str(d.name) && d.name.length > 0); is(`paired device says if connected: ${d.name}`, bool(d.connected)); is(`paired device kind: ${d.name}`, ['classic', 'le', 'both'].includes(d.kind)) }
t0 = Date.now(); a = await ask({ do: 'bluetooth.list' }); is(`bluetooth.list answers quickly (${Date.now() - t0} ms)`, a.ok && Date.now() - t0 < 3000 && Array.isArray(a.data.devices))
note(`radios: wifi ${R.wifi}, bluetooth ${R.bluetooth}, mobile ${R.mobile}, airplane ${R.airplane} (${R.airplaneFrom}); paired: ${(B.devices || []).map(d => d.name + (d.connected ? ' (connected)' : '')).join(', ') || 'none'}`)

/* Battery and power */
const bat = S.battery; is('battery says if there is one', bool(bat.present))
if (!bat.present) { is('no battery: no percent', bat.percent === null); is('no battery: no time left', bat.minutesLeft === null); is('no battery: not charging', bat.charging === false) }
else { is('battery percent 0-100', pct(bat.percent)); is('battery says if charging', bool(bat.charging)); is('time left is minutes or unknown', opt(bat.minutesLeft, v => Number.isInteger(v) && v >= 0)) }
is('saver is on or off', bool(bat.saver))
const wb = run('powershell', ['-NoProfile', '-Command', '@(Get-CimInstance Win32_Battery).Count']).trim()
if (wb !== '') is(`battery agrees with Windows' battery list (${wb})`, bat.present === (+wb > 0))
const pw = S.power; is('power plan has a name', str(pw.plan) && pw.plan.length > 0); is('power plan has an id', /^[0-9a-f-]{36}$/.test(pw.planId))
const pc = (run('powercfg', ['/getactivescheme']).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0]
if (pc) is('power plan matches powercfg', pc.toLowerCase() === pw.planId)
is('power mode is plain', ['efficiency', 'balanced', 'performance', 'other'].includes(pw.mode)); is('the mode in use is plain', ['efficiency', 'balanced', 'performance', 'other'].includes(pw.effective))
is('power mode can change only with the Balanced plan', pw.canChange === (pw.planId === '381b4222-f694-41f0-9685-ff5bb260df2e'))
note(`battery: ${bat.present ? bat.percent + '%' + (bat.charging ? ' charging' : '') : 'none'}; saver ${bat.saver}; power plan ${pw.plan}, mode ${pw.mode}${pw.canChange ? '' : ' (fixed by the plan)'}`)

/* Brightness and night light */
const br = S.brightness; is('brightness is read', br && Array.isArray(br.screens))
for (const x of br?.screens || []) {
    is(`screen has an id: ${x.name}`, str(x.id) && /^(builtin|ddc):/.test(x.id)); is(`screen has a name: ${x.name}`, str(x.name) && x.name.length > 0); is(`screen is builtin or external: ${x.name}`, ['builtin', 'external'].includes(x.kind))
    is(`screen says if supported: ${x.name}`, bool(x.supported)); is(`screen brightness is 0-100 when supported: ${x.name}`, x.supported ? pct(x.value) : x.value === null)
}
is('every screen of this PC is listed', (br?.screens || []).length >= 1)
note(`brightness: ${(br?.screens || []).map(x => x.name + ' (' + x.kind + ') ' + (x.supported ? x.value + '%' : 'not supported')).join(', ') || 'no screens'}`)
is('night light is on, off or unknown', opt(S.nightLight.on, bool)); is('night light links to Settings', S.nightLight.open === 'ms-settings:nightlight'); note(`night light: ${S.nightLight.on}`)

/* Night light records (pure). Off and on, as Windows writes them; the on record has 10 00 and is 2 bytes longer. */
const offRec = '43 42 01 00 0a 02 01 00 2a 06 9b ea 8e d9 06 2a 2b 0e 13 43 42 01 00 d0 0a 02 c6 14 d2 8d 87 f2 ae 8a d1 ee 01 00 00 00 00'
const onRec = '43 42 01 00 0a 02 01 00 2a 06 9c ea 8e d9 06 2a 2b 0e 15 43 42 01 00 10 00 d0 0a 02 c6 14 d2 8d 87 f2 ae 8a d1 ee 01 00 00 00 00'
const perDev = '43 42 01 00 0a 02 01 00 2a 06 81 94 bc d5 06 2a 2b 0e 14 43 42 01 00 d0 0a 02 c6 14 d2 8d 87 f2 ae 8a d1 ee 01 01 00 00 00 00'
const night = async hex => (await ask({ do: 'quick.nightlight.parse', hex })).data
a = await night(offRec); is('night light record: off reads off', a.on === false); is('its time stamp is read (seconds since 1970)', a.stamp > 1600000000 && a.stamp < 2100000000)
a = await night(onRec); is('night light record: on reads on', a.on === true); is('and is a second later', a.stamp === (await night(offRec)).stamp + 1)
a = await night(perDev); is('per-screen record: off reads off', a.on === false)
a = await night(perDev.replace('0e 14 43 42 01 00', '0e 16 43 42 01 00 10 00')); is('per-screen record: on reads on', a.on === true)
for (const [name, hex] of [['empty', ''], ['too short', '43 42 01 00'], ['not a record', 'de ad be ef '.repeat(10)], ['no inner block', offRec.slice(0, 50)]]) is(`night light record ${name}: unknown, not a guess`, (await night(hex)).on === null)
for (let i = 1; i <= 20; i++) { const ts = (1700000000 + i * 7919).toString(16); /* a few time stamps: the reading must not depend on them */
    const v = []; let x = 1700000000 + i * 7919; while (x > 127) { v.push((x & 127) | 128); x = Math.floor(x / 128) } v.push(x)
    const rec = '43 42 01 00 0a 02 01 00 2a 06 ' + v.map(b => b.toString(16).padStart(2, '0')).join(' ') + ' 2a 2b 0e 15 43 42 01 00 10 00 d0 0a 02 c6 14 00 00 00 00'
    const r = await night(rec); is(`night light on, time stamp ${ts}`, r.on === true && r.stamp === 1700000000 + i * 7919) }

/* Wi-Fi profiles we would make for a new network (pure). */
const xml = async q => (await ask({ do: 'wifi.profile.xml', ...q })).data
a = await xml({ ssid: 'Home', auth: 'WPA2PSK', cipher: 'AES', password: 'correct horse' })
is('profile: has the name', a.xml.includes('<name>Home</name>')); is('profile: has the name in hex', a.xml.includes('<hex>486F6D65</hex>')); is('profile: WPA2 personal', a.xml.includes('<authentication>WPA2PSK</authentication>') && a.xml.includes('<encryption>AES</encryption>'))
is('profile: a pass phrase', a.xml.includes('<keyType>passPhrase</keyType>') && a.xml.includes('<keyMaterial>correct horse</keyMaterial>')); is('profile: joins by itself next time', a.xml.includes('<connectionMode>auto</connectionMode>')); is('a good password is accepted', a.keyOk === true)
a = await xml({ ssid: 'Tom & <Jerry>', auth: 'WPA3SAE', cipher: 'AES', password: 'p<a>s&s"w\'d!' }); is('profile: special characters are escaped', a.xml.includes('<name>Tom &amp; &lt;Jerry&gt;</name>') && !a.xml.includes('<Jerry>') && a.xml.includes('p&lt;a&gt;s&amp;s'))
is('profile: WPA3 personal', a.xml.includes('<authentication>WPA3SAE</authentication>'))
a = await xml({ ssid: 'Café ☕', auth: 'WPA2PSK', cipher: 'AES', password: '12345678' }); is('profile: non-English names are UTF-8 in hex', a.xml.includes('<hex>436166C3A920E29895</hex>'))
a = await xml({ ssid: 'Library', auth: 'open', cipher: 'none' }); is('profile: an open network has no password', !a.xml.includes('sharedKey') && a.xml.includes('<authentication>open</authentication>'))
a = await xml({ ssid: 'X', auth: 'WPA2PSK', cipher: 'AES', password: 'ab'.repeat(32) }); is('profile: a 64-digit key is a raw key', a.xml.includes('<keyType>networkKey</keyType>') && a.keyOk)
for (const [p, ok] of [['1234567', false], ['12345678', true], ['x'.repeat(63), true], ['x'.repeat(64), false], ['g'.repeat(64), false], ['A1'.repeat(32), true], ['', false]]) is(`password of ${p.length} characters is ${ok ? 'fine' : 'refused'}`, (await xml({ ssid: 'X', auth: 'WPA2PSK', cipher: 'AES', password: p })).keyOk === ok)

/* Every change answers dry, and nothing changes. */
const before = (await ask({ do: 'quick.state', fresh: true })).data, profilesBefore = run('netsh', ['wlan', 'show', 'profiles'])
const dry = async (q, check = () => true) => { const r = await ask(q); is(`${q.do} ${JSON.stringify(q).slice(0, 80)} answers dry`, r.ok === true && r.data && r.data.dry === true && check(r.data)); return r }
const refused = async (q, why) => { const r = await ask(q); is(`${q.do} is refused: ${why}`, r.ok === false && str(r.error) && r.error.length > 5); return r }
if (snd?.output) {
    const v = snd.output.volume, other = v > 50 ? v - 10 : v + 10
    await dry({ do: 'sound.set', volume: other }, d => d.would.volume === other)
    for (const x of [0, 1, 50, 99, 100, 37.4]) await dry({ do: 'sound.set', volume: x }, d => d.would.volume === Math.round(x))
    await dry({ do: 'sound.set', mute: !snd.output.muted }, d => d.would.mute === !snd.output.muted)
    const otherDev = snd.outputs.find(d => !d.default) || snd.outputs[0]; await dry({ do: 'sound.set', device: otherDev.id }, d => d.would.device === otherDev.id)
    await dry({ do: 'sound.set', device: otherDev.id, volume: 20, mute: true }, d => Object.keys(d.would).length === 3)
    for (const x of [101, -1, 1000, 'loud', null, true]) await refused({ do: 'sound.set', volume: x }, `volume ${JSON.stringify(x)}`)
    for (const x of ['yes', 1, null]) await refused({ do: 'sound.set', mute: x }, `mute ${JSON.stringify(x)}`)
    for (const x of ['nope', '', snd.input?.id || 'x']) await refused({ do: 'sound.set', device: x }, `device that is not an output (${String(x).slice(0, 20)})`)
}
await refused({ do: 'sound.set' }, 'nothing to change')
if (snd?.input) { await dry({ do: 'sound.set', mic: !snd.input.muted }, d => d.would.mic === !snd.input.muted); await dry({ do: 'sound.set', micVolume: 40 }, d => d.would.micVolume === 40); await refused({ do: 'sound.set', mic: 'off' }, 'mic is true or false') }
if (wf.present) {
    if (wf.state === 'connected') { await dry({ do: 'wifi.disconnect' }, d => d.would === 'disconnect'); if (wf.profile) await dry({ do: 'wifi.connect', profile: wf.profile }, d => d.would === 'connect' && d.profile === wf.profile) }
    const known = L.networks.find(x => x.known); if (known) await dry({ do: 'wifi.connect', ssid: known.ssid }, d => d.would === 'connect' && d.profile === known.profile)
    await refused({ do: 'wifi.connect', profile: 'No Such Network ' + Date.now() }, 'unknown profile')
    await refused({ do: 'wifi.connect', ssid: 'Not In Range ' + Date.now(), password: '12345678' }, 'network not in range')
    await refused({ do: 'wifi.connect' }, 'no network named')
    const fresh = L.networks.find(x => !x.known && x.security === 'personal')
    if (fresh) {
        a = await ask({ do: 'wifi.connect', ssid: fresh.ssid }); is('a new secured network says plainly it needs a password', a.ok && a.data.needs === 'password' && a.data.ssid === fresh.ssid)
        await refused({ do: 'wifi.connect', ssid: fresh.ssid, password: 'short' }, 'password too short')
        await dry({ do: 'wifi.connect', ssid: fresh.ssid, password: 'not-the-real-one' }, d => d.would === 'join' && d.withPassword === true)
    } else note('no new secured network in range to try joining (dry)')
    const work = L.networks.find(x => x.security === 'enterprise' || x.security === 'wep')
    if (work) { a = await ask({ do: 'wifi.connect', ssid: work.ssid }); is('a work or school network hands over to Settings', a.ok && a.data.needs === 'settings' && a.data.open === 'ms-settings:network-wifi') }
} else { await refused({ do: 'wifi.connect', profile: 'x' }, 'no Wi-Fi'); await refused({ do: 'wifi.disconnect' }, 'no Wi-Fi') }
for (const k of ['wifi', 'bluetooth']) {
    if (R[k] === 'none') await refused({ do: 'radio.set', kind: k, on: true }, `no ${k} radio`)
    else for (const on of [true, false]) await dry({ do: 'radio.set', kind: k, on }, d => d.would === `${k} ${on ? 'on' : 'off'}`)
}
if (R.mobile === 'none') await refused({ do: 'radio.set', kind: 'mobile', on: true }, 'no mobile data radio')
if (R.airplane !== null) for (const on of [true, false]) await dry({ do: 'radio.set', kind: 'airplane', on }, d => d.would === `airplane ${on ? 'on' : 'off'}`)
await refused({ do: 'radio.set', kind: 'toaster', on: true }, 'unknown radio'); await refused({ do: 'radio.set', kind: 'wifi' }, 'on not given'); await refused({ do: 'radio.set', kind: 'wifi', on: 'yes' }, 'on not true/false')
for (const m of ['efficiency', 'balanced', 'performance']) {
    if (pw.canChange) await dry({ do: 'power.mode', mode: m }, d => d.would === 'power mode ' + m)
    else { a = await refused({ do: 'power.mode', mode: m }, `mode ${m} with the ${pw.plan} plan`); is('and the reason names the plan', a.error.includes('Balanced') && a.error.includes(pw.plan)) }
}
await refused({ do: 'power.mode', mode: 'turbo' }, 'unknown mode'); await refused({ do: 'power.mode' }, 'no mode')
for (const x of br?.screens || []) {
    if (x.supported) { for (const v of [0, 25, x.value > 50 ? x.value - 20 : x.value + 20, 100]) await dry({ do: 'brightness.set', screen: x.id, value: v }, d => d.would === 'brightness ' + v && d.screen === x.id) }
    else await refused({ do: 'brightness.set', screen: x.id, value: 50 }, `${x.name} doesn't support it`)
    for (const v of [101, -5, 'bright']) await refused({ do: 'brightness.set', screen: x.id, value: v }, `brightness ${v}`)
}
await refused({ do: 'brightness.set', screen: 'ddc:nope', value: 50 }, 'unknown screen'); await refused({ do: 'brightness.set', screen: 'builtin:nope', value: 50 }, 'unknown built-in screen')
for (const p of ['sound', 'wifi', 'bluetooth', 'battery', 'power', 'display', 'nightlight', 'location', 'airplane', 'network', 'radios']) await dry({ do: 'quick.open', page: p }, d => d.would.startsWith('open ms-settings:'))
{ const r = await ask({ do: 'quick.open', page: 'sound' }), w = await ask({ do: 'quick.open', page: 'wifi' }); is('with no Explorer the sound page would open Windows\' older Sound window (Settings can\'t show without it); pages with no such window have none', r.data?.classic === 'mmsys.cpl' && w.data?.classic === null, [r.data, w.data]) }
await refused({ do: 'quick.open', page: 'calc' }, 'not a Settings page'); await refused({ do: 'quick.open', page: 'ms-settings:..' }, 'only names, not addresses')

await new Promise(r => setTimeout(r, 1500)); /* anything a real change would have set off has arrived by now */
const after = (await ask({ do: 'quick.state', fresh: true })).data, profilesAfter = run('netsh', ['wlan', 'show', 'profiles'])
if (snd?.output) {
    is('the volume did not change', after.sound.output?.volume === before.sound.output.volume); is('mute did not change', after.sound.output?.muted === before.sound.output.muted)
    is('the sound device did not change', after.sound.output?.id === before.sound.output.id)
}
if (snd?.input) { is('the microphone mute did not change', after.sound.input?.muted === before.sound.input.muted); is('the microphone volume did not change', after.sound.input?.volume === before.sound.input.volume) }
is('Wi-Fi is still in the same state', after.wifi.state === before.wifi.state && after.wifi.ssid === before.wifi.ssid && after.wifi.on === before.wifi.on)
is('no Wi-Fi profile was added or removed', profilesAfter === profilesBefore)
for (const k of ['wifi', 'bluetooth', 'mobile', 'airplane']) is(`the ${k} radio did not change`, after.radios[k] === before.radios[k])
is('the power plan and mode did not change', after.power.planId === before.power.planId && after.power.modeId === before.power.modeId)
for (const x of before.brightness?.screens || []) is(`brightness of ${x.name} did not change`, after.brightness.screens.find(y => y.id === x.id)?.value === x.value)
is('no sound change was announced', !events.some(e => e.ev === 'quick.changed' && e.data.what === 'sound' && (e.data.sound.output?.volume !== before.sound?.output?.volume || e.data.sound.output?.muted !== before.sound?.output?.muted)))

/* Steady: many reads in a row all answer, the same. */
const same = JSON.stringify({ s: before.sound, r: before.radios, p: before.power })
let steady = true; for (let i = 0; i < 25; i++) { const x = (await ask({ do: 'quick.state' })).data; if (JSON.stringify({ s: x.sound, r: x.radios, p: x.power }) !== same) steady = false }
is('25 reads in a row give the same answer', steady)
is('unknown quick requests are refused', (await ask({ do: 'quick.nothing' })).ok === false)

await ask({ do: 'quit' }); sock.destroy(); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
