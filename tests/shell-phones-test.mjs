// Phones and cameras (Phones.cs) against the test-mode shell core: Windows' device watch for portable devices, plug-in and unplug
// messages (built exactly as Windows builds them and sent only to the test core's own hidden window), USB sticks' portable-device faces
// left to the drive watch, and Import photos by the day they were taken. No phone is plugged in here, so the imports read stand-ins
// through Windows' own items: a folder laid out like an Android phone's storage, and the same inside a zip (a place with no file system
// under it, read as streams, as a phone is). Everything is made in, and imported into, a temp folder this test removes.
//   node tests/shell-phones-test.mjs          (BENCH=1 adds the long timing runs)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'; import zlib from 'node:zlib'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe')
const TID = process.env.WS_SHELL_TEST_ID || 'phones', tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wsphones-')))
let good = 0, bad = 0; const is = (n, ok, why) => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok || why === undefined ? '' : '   (got ' + JSON.stringify(why)?.slice(0, 700) + ')')) }
const note = s => console.log('note  ' + s), sleep = ms => new Promise(r => setTimeout(r, ms)), J = (...p) => path.join(tmp, ...p), exists = p => fs.existsSync(p)
const WPD = '{6ac27878-a6fa-4155-ba85-f98f491d4f33}', PC = '::{20D04FE0-3AEA-1069-A2D8-08002B30309D}'
const pid = n => `\\\\?\\usb#vid_18d1&pid_4ee1#pretend${n}#${WPD}`

function png(w, h, seed = 0) {
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; for (let x = 0; x < w; x++) { const o = y * (w * 4 + 1) + 1 + x * 4; raw[o] = (x * 255 / w + seed) & 255; raw[o + 1] = y * 255 / h; raw[o + 2] = 160; raw[o + 3] = 255 } }
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([l, td, c]) }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const setTime = (p, d) => fs.utimesSync(p, d, d)

// ---- a stand-in phone: what an Android phone's "Internal shared storage" looks like to a PC
const PH = J('Pixel 8 stand-in', 'Internal shared storage'), mk = (...p) => { fs.mkdirSync(path.dirname(path.join(PH, ...p)), { recursive: true }); return path.join(PH, ...p) }
fs.writeFileSync(mk('DCIM', 'Camera', 'PXL_20261225_101500123.jpg'), png(64, 48, 1))
fs.writeFileSync(mk('DCIM', 'Camera', 'PXL_20261225_184500999.jpg'), png(64, 48, 2))
fs.writeFileSync(mk('DCIM', 'Camera', 'PXL_20261224_090000000.mp4'), Buffer.alloc(300000, 7))
fs.writeFileSync(mk('DCIM', 'Camera', 'clip.mov'), Buffer.alloc(1000, 3)); setTime(path.join(PH, 'DCIM', 'Camera', 'clip.mov'), new Date(2025, 5, 15, 14, 0, 0)) /* no date in its name: the day it was last changed */
fs.writeFileSync(mk('DCIM', '.thumbnails', 'thumb1.jpg'), png(8, 8)) /* the phone's own small copies: left out */
fs.writeFileSync(mk('Pictures', 'Screenshots', 'Screenshot_2026-01-05-09-10-11.png'), png(40, 80, 3))
fs.writeFileSync(mk('Android', 'media', 'com.whatsapp', 'WhatsApp', 'Media', 'WhatsApp Images', 'IMG-20251103-WA0001.jpg'), png(30, 30, 4)) /* chat apps' photos: kept */
fs.writeFileSync(mk('Android', 'data', 'com.some.app', 'cache', 'ad.jpg'), png(8, 8)) /* apps' own files: left out */
fs.writeFileSync(mk('Download', 'notes.txt'), 'not a photo')
fs.writeFileSync(mk('Download', 'odd name 20261399.jpg'), png(10, 10, 5)); setTime(path.join(PH, 'Download', 'odd name 20261399.jpg'), new Date(2024, 1, 29, 12, 0, 0)) /* not a real date in its name */
/* a camera's photo with its real "date taken" in it (EXIF), made by Windows' own picture library; its file time says something else */
const EXIF = mk('DCIM', '100CANON', 'IMG_0001.JPG')
const ps = spawnSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Drawing; $b = New-Object System.Drawing.Bitmap 64,48; $g=[System.Drawing.Graphics]::FromImage($b); $g.Clear([System.Drawing.Color]::Teal); $p = [System.Runtime.Serialization.FormatterServices]::GetUninitializedObject([System.Drawing.Imaging.PropertyItem]); $v=[Text.Encoding]::ASCII.GetBytes("2024:07:04 10:00:00" + [char]0); $p.Id=0x9003; $p.Type=2; $p.Len=$v.Length; $p.Value=$v; $b.SetPropertyItem($p); $b.Save('${EXIF.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Jpeg); 'ok'`], { encoding: 'utf8', windowsHide: true })
setTime(EXIF, new Date(2026, 0, 1, 12, 0, 0)); is('a photo with a real "date taken" in it was made for the check', ps.stdout.includes('ok') && exists(EXIF), ps.stderr)
const WANT = { 'PXL_20261225_101500123.jpg': '2026-12-25', 'PXL_20261225_184500999.jpg': '2026-12-25', 'PXL_20261224_090000000.mp4': '2026-12-24', 'clip.mov': '2025-06-15', 'Screenshot_2026-01-05-09-10-11.png': '2026-01-05', 'IMG-20251103-WA0001.jpg': '2025-11-03', 'odd name 20261399.jpg': '2024-02-29', 'IMG_0001.JPG': '2024-07-04' }
/* the same phone inside a zip: Windows' own zip folder has no file system under it, so it is read only as Windows' items and streams, as a phone is */
const ZIP = J('phone.zip'); const z = spawnSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('${PH.replace(/'/g, "''")}', '${ZIP.replace(/'/g, "''")}'); 'ok'`], { encoding: 'utf8', windowsHide: true })
is('the same stand-in phone inside a zip', z.stdout.includes('ok') && exists(ZIP), z.stderr)

const kids = []
const done = async () => { for (const k of kids) try { k.kill() } catch { } try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { } is('the test folder is gone at the end', !exists(tmp)); console.log(`${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0) }
process.on('uncaughtException', e => { is('no unexpected error: ' + e.stack, false); done() })

is('the shell core is built', exists(exe))
const core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID } }); kids.push(core)
const ready = await new Promise(r => { const t = setTimeout(() => r(null), 8000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r(JSON.parse(l).data) } }) })
is('test mode starts', !!ready); if (!ready) await done()
const sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) })
const waits = new Map(), evs = [], evWait = []; let id = 0
readline.createInterface({ input: sock }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.ev) { m.seen = performance.now(); evs.push(m); for (const w of [...evWait]) if (w.f(m)) { evWait.splice(evWait.indexOf(w), 1); w.r(m) } } else waits.get(m.id)?.(m) })
const ask = (q, ms = 15000) => new Promise(r => { const n = ++id; const t = setTimeout(() => r({ ok: false, error: 'no answer' }), ms); waits.set(n, m => { clearTimeout(t); r(m) }); sock.write(JSON.stringify({ id: n, ...q }) + '\n') })
const ev = (f, ms = 5000) => new Promise(r => { const old = evs.find(f); if (old) { evs.splice(evs.indexOf(old), 1); return r(old) } const w = { f: m => { if (!f(m)) return false; evs.splice(evs.indexOf(m), 1); return true }, r }; evWait.push(w); setTimeout(() => { const i = evWait.indexOf(w); if (i >= 0) { evWait.splice(i, 1); r(null) } }, ms) })
const quiet = async (f, ms = 600) => { await sleep(ms); return !evs.some(f) }

// ==== 1. the watch
let a = await ask({ do: 'hello' }); is('the phones part started', a?.data?.parts?.includes('phones'), a?.data?.parts)
a = await ask({ do: 'phones.status' }); is('Windows took the device watch for portable devices (phones and cameras) on the core\'s window', a.ok && a.data.watching === true, a)
is('Windows\' Portable Devices manager is there and answers', a.ok && a.data.manager === true && a.data.windowsSees >= 0, a.data)
note('Windows lists ' + a.data?.windowsSees + ' portable device(s) now, ' + a.data?.volumes + ' of them USB sticks\' faces (drives, left to the drive watch)')
a = await ask({ do: 'phones' }); is('the phones plugged in now are a list, and no USB stick is in it', a.ok && Array.isArray(a.data) && a.data.every(p => !/WPDBUSENUM|USBSTOR/i.test(p.id)), a.data)
const before = a.data?.length ?? 0

// ==== 2. plugged in and unplugged
const t0 = performance.now(); a = await ask({ do: 'phones.pretend', ev: 'added', device: pid(1), name: 'Pixel 8' })
let e = await ev(m => m.ev === 'phone.added' && m.data.id === pid(1)); const round = e ? e.seen - t0 : null
is('a phone plugged in is told at once, with its name and kind', e?.data?.name === 'Pixel 8' && e.data.kind === 'phone', e?.data ?? a)
is('with the path Files opens it by: This PC\'s own item for it', e?.data?.path === PC + '\\' + pid(1), e?.data?.path)
is('the core says how long it took from Windows\' message (under 50 ms)', typeof e?.data?.ms === 'number' && e.data.ms < 50, e?.data?.ms)
is('Files is told This PC changed, so an open This PC shows it', !!await ev(m => m.ev === 'files.changed' && m.data.path === 'this-pc'))
note(`plug-in message to the event on the pipe: ${round?.toFixed(1)} ms round trip (the core's own part ${e?.data?.ms} ms)`)
a = await ask({ do: 'phones' }); is('it is in the list of phones', a.data?.some(p => p.id === pid(1) && p.name === 'Pixel 8'), a.data)
is('nothing more is said for a pretend one (no storage look)', await quiet(m => m.ev === 'phone.ready' && m.data.id === pid(1), 400))
await ask({ do: 'phones.pretend', ev: 'added', device: pid(1), name: 'Pixel 8' }); await ev(m => m.ev === 'phone.added' && m.data.id === pid(1))
a = await ask({ do: 'phones' }); is('the same phone told twice is still one phone', a.data?.filter(p => p.id === pid(1)).length === 1, a.data)
await ask({ do: 'phones.pretend', ev: 'added', device: `\\\\?\\usb#vid_04a9&pid_32d4#cam1#${WPD}`, name: 'Canon EOS R6' })
e = await ev(m => m.ev === 'phone.added' && m.data.name === 'Canon EOS R6'); is('a camera is told as a camera', e?.data?.kind === 'camera', e?.data)
await ask({ do: 'phones.pretend', ev: 'added', device: `\\\\?\\usb#vid_05ac&pid_12a8#ipad#${WPD}`, name: 'Apple iPad' })
e = await ev(m => m.ev === 'phone.added' && m.data.name === 'Apple iPad'); is('an iPad counts with the phones', e?.data?.kind === 'phone', e?.data)

await ask({ do: 'phones.pretend', ev: 'added', device: `\\\\?\\SWD#WPDBUSENUM#_??_USBSTOR#DISK&VEN_LEXAR&PROD_USB_FLASH_DRIVE&REV_PMAP#9000358555427E11&0#{53F56307-B6BF-11D0-94F2-00A0C91EFB8B}#${WPD}`, name: 'ESD-USB' })
is('a USB stick\'s portable-device face is left to the drive watch (no phone.added)', await quiet(m => m.ev === 'phone.added' && m.data.name === 'ESD-USB'))
await ask({ do: 'phones.pretend', ev: 'added', device: pid(9), name: 'Not a phone', guid: '{a5dcbf10-6530-11d2-901f-00c04fb951ed}' })
is('a device message of another kind (any USB device) is not a phone', await quiet(m => m.ev === 'phone.added' && m.data.name === 'Not a phone'))
// what Windows carries over from another program is only the message's fixed part: the name cut to one letter. Left alone, never a phone
// (as one it matched every item under This PC); the Sandbox proof run's plug-in message from a script was exactly that
await ask({ do: 'phones.pretend', ev: 'added', device: '\\', name: 'Cut short' })
is('a device message with its name cut short ("\\") is left alone', await quiet(m => m.ev === 'phone.added' && (m.data.name === 'Cut short' || m.data.id === '\\')))
// a phone Windows' Portable Devices manager has never heard of (no pretend name: the real lookup, on its own thread, time-limited)
{ const s = performance.now(), u = `\\\\?\\usb#vid_18d1&pid_4ee1#unknown42#${WPD}`; await ask({ do: 'phones.pretend', ev: 'added', device: u })
  const x = await ev(m => m.ev === 'phone.added' && m.data.id === u, 8000); const h0 = performance.now(); const h = await ask({ do: 'hello' }, 3000)
  is(`a phone Windows' manager doesn't know is still announced, named from its maker's number (${Math.round(h0 - s)} ms; the lookup waits 3 s at most)`, x?.data?.name === 'Google phone' && h0 - s < 4500, x?.data)
  is(`  and the core answers at once meanwhile and after (${Math.round(performance.now() - h0)} ms)`, h.ok && performance.now() - h0 < 500, h)
  await ask({ do: 'phones.pretend', ev: 'removed', device: u }); await ev(m => m.ev === 'phone.removed' && m.data.id === u) }

a = await ask({ do: 'phones.pretend', ev: 'removed', device: pid(1) })
e = await ev(m => m.ev === 'phone.removed' && m.data.id === pid(1)); is('unplugged: told at once, by its name, with its path (so Files can let it go)', e?.data?.name === 'Pixel 8' && e.data.path === PC + '\\' + pid(1), e?.data)
a = await ask({ do: 'phones' }); is('and it is out of the list', !a.data?.some(p => p.id === pid(1)), a.data)
await ask({ do: 'phones.pretend', ev: 'removed', device: `\\\\?\\usb#vid_18d1&pid_4ee2#never#${WPD}` })
e = await ev(m => m.ev === 'phone.removed' && /never/.test(m.data.id)); is('a phone unplugged that was never heard of still goes, named by its maker\'s number (Google phone)', e?.data?.name === 'Google phone', e?.data)
for (const n of ['Canon EOS R6', 'Apple iPad']) { const p = (await ask({ do: 'phones' })).data.find(x => x.name === n); await ask({ do: 'phones.pretend', ev: 'removed', device: p.id }); await ev(m => m.ev === 'phone.removed' && m.data.name === n) }
a = await ask({ do: 'phones' }); is('all pretend ones gone again: the list is as it was', a.data?.length === before, a.data)

// timing: many plug-ins in a row (Windows' message to the event, in the core; and the whole way round to this test)
{
  const N = process.env.BENCH ? 300 : 60, core = [], all = []
  for (let i = 0; i < N; i++) {
    if (process.env.DEBUG) note('plug ' + i); const s = performance.now(); await ask({ do: 'phones.pretend', ev: 'added', device: pid(100 + i), name: 'Phone ' + i }); const x = await ev(m => m.ev === 'phone.added' && m.data.id === pid(100 + i)); all.push(x.seen - s); core.push(x.data.ms)
    await ask({ do: 'phones.pretend', ev: 'removed', device: pid(100 + i) }); await ev(m => m.ev === 'phone.removed' && m.data.id === pid(100 + i))
  }
  const med = l => l.slice().sort((p, q) => p - q)[l.length >> 1], p95 = l => l.slice().sort((p, q) => p - q)[Math.floor(l.length * .95)]
  note(`${N} plug-ins: in the core median ${med(core).toFixed(2)} ms (95% under ${p95(core).toFixed(2)}), the whole way to the screen's pipe median ${med(all).toFixed(1)} ms (95% under ${p95(all).toFixed(1)})`)
  is('every one of them told, each under 50 ms in the core', core.length === N && core.every(x => x < 50), core)
  a = await ask({ do: 'phones' }); is('and all let go again', a.data?.length === before)
}

// ==== 3. Import photos by day
const IN = J('Pictures'), imp = async (q, ms = 30000) => { const a = await ask({ do: 'phones.import', ...q }); if (!a.ok) return { a }; const n = a.data.job, d = await ev(m => m.ev === 'phones.import' && m.data.job === n && (m.data.state === 'done' || m.data.state === 'failed'), ms); return { a, d: d?.data, steps: evs.filter(m => m.ev === 'phones.import' && m.data.job === n).map(m => m.data) } }
const tree = dir => { const out = {}; if (!exists(dir)) return out; for (const d of fs.readdirSync(dir)) { const p = path.join(dir, d); if (fs.statSync(p).isDirectory()) out[d] = fs.readdirSync(p).sort() } return out }
a = await ask({ do: 'phones.import', path: PH, name: 'Pixel 8' }); is('test mode never imports into your real Pictures: it asks for a folder in the temp folder', !a.ok && /temp folder/i.test(a.error), a)
a = await ask({ do: 'phones.import', path: PH, name: 'Pixel 8', to: 'C:\\Users\\Public\\Pictures\\x' }); is('nor anywhere outside it', !a.ok && /temp folder/i.test(a.error), a)
a = await ask({ do: 'phones.import', name: 'Pixel 8', to: J('x') }); is('it needs to know what to import', !a.ok && /path/i.test(a.error), a)

let r = await imp({ path: PH, name: 'Pixel 8', to: path.join(IN, 'From Pixel 8') }), t = tree(path.join(IN, 'From Pixel 8'))
is('Import photos: done, every photo and video found', r.d?.state === 'done' && r.d.total === 8 && r.d.copied === 8 && r.d.skipped === 0 && r.d.failed === 0, r.d ?? r.a)
is('each in a folder for the day it was taken', Object.entries(WANT).every(([f, day]) => t[day]?.includes(f)), t)
is('the day from the photo\'s own "date taken" (EXIF), not its file time', t['2024-07-04']?.includes('IMG_0001.JPG'), t)
is('from a phone\'s file name (PXL_..., IMG-...-WA, Screenshot_...)', t['2026-12-25']?.length === 2 && t['2025-11-03']?.includes('IMG-20251103-WA0001.jpg') && t['2026-01-05']?.length === 1, t)
is('a name that only looks like a date (month 13) is not believed: its file time', t['2024-02-29']?.includes('odd name 20261399.jpg'), t)
is('the phone\'s thumbnail caches, apps\' own files and non-photos are left out', !JSON.stringify(t).includes('thumb1') && !JSON.stringify(t).includes('ad.jpg') && !JSON.stringify(t).includes('notes.txt'), t)
is('the days it found are told, in order, with how many each', JSON.stringify(r.d?.days?.map(d => d.day)) === JSON.stringify(Object.keys(t).sort()) && r.d.days.find(d => d.day === '2026-12-25')?.n === 2, r.d?.days)
is('every byte arrived the same', Object.entries(WANT).every(([f, day]) => { const src = fs.readdirSync(PH, { recursive: true }).find(x => path.basename(x) === f); return fs.readFileSync(path.join(PH, src)).equals(fs.readFileSync(path.join(IN, 'From Pixel 8', day, f))) }))
is('the copies keep the time they had on the phone', Math.abs(fs.statSync(path.join(IN, 'From Pixel 8', '2025-06-15', 'clip.mov')).mtime - new Date(2025, 5, 15, 14, 0, 0)) < 2000)
is('no half-written file is left behind', !fs.readdirSync(IN, { recursive: true }).some(f => f.endsWith('.part')))
is('how it goes is told: finding, then copying with a count, the bytes and a percentage', r.steps.some(s => s.state === 'finding') && r.steps.some(s => s.state === 'copying' && s.total === 8 && typeof s.pct === 'number' && s.all > 300000) && r.steps.filter(s => s.state === 'copying').every((s, i, l) => !i || s.bytes >= l[i - 1].bytes), r.steps)
is('the phone is not changed', exists(path.join(PH, 'DCIM', 'Camera', 'clip.mov')) && fs.readdirSync(PH, { recursive: true }).length >= 20)

r = await imp({ path: PH, name: 'Pixel 8', to: path.join(IN, 'From Pixel 8') })
is('importing again brings nothing twice: all 8 were there already', r.d?.state === 'done' && r.d.copied === 0 && r.d.skipped === 8, r.d)
fs.writeFileSync(path.join(PH, 'DCIM', 'Camera', 'PXL_20261225_101500123.jpg'), png(80, 60, 9)) /* the phone has a new photo with the same name */
fs.writeFileSync(mk('DCIM', 'Camera', 'PXL_20261226_080000000.jpg'), png(20, 20, 6))
r = await imp({ path: PH, name: 'Pixel 8', to: path.join(IN, 'From Pixel 8') }); t = tree(path.join(IN, 'From Pixel 8'))
is('only what is new comes: a new day, and a different photo with a taken name beside the first as "(2)", never over it', r.d?.copied === 2 && r.d.skipped === 7 && t['2026-12-26']?.includes('PXL_20261226_080000000.jpg') && t['2026-12-25']?.includes('PXL_20261225_101500123 (2).jpg') && t['2026-12-25'].length === 3, [r.d, t])

r = await imp({ path: ZIP + '\\DCIM', name: 'Zip phone', to: path.join(IN, 'From Zip phone') }); t = tree(path.join(IN, 'From Zip phone'))
is('from a place with no file system under it (Windows\' zip folder, read as streams like a phone): found and copied by day', r.d?.state === 'done' && r.d.copied === 5 && t['2026-12-25']?.length === 2 && t['2024-07-04']?.includes('IMG_0001.JPG'), [r.d, t])
is('and the bytes are right', fs.readFileSync(path.join(IN, 'From Zip phone', '2024-07-04', 'IMG_0001.JPG')).equals(fs.readFileSync(EXIF)))

r = await imp({ items: [path.join(PH, 'DCIM', 'Camera', 'clip.mov'), path.join(PH, 'Download', 'notes.txt')], name: 'Picked', to: path.join(IN, 'From Picked') }); t = tree(path.join(IN, 'From Picked'))
is('only the items picked (any kind of file, when picked by hand)', r.d?.copied === 2 && t['2025-06-15']?.includes('clip.mov') && Object.values(t).flat().includes('notes.txt'), [r.d, t])
r = await imp({ path: J('no such phone'), name: 'Gone', to: path.join(IN, 'From Gone') })
is('a phone that is not there: a plain word, not a crash', r.d?.state === 'failed' && /not there/i.test(r.d.why), r.d ?? r.a)
fs.mkdirSync(J('empty phone', 'DCIM'), { recursive: true }); r = await imp({ path: J('empty phone'), name: 'Empty', to: path.join(IN, 'From Empty') })
is('a phone with no photos: done, none found, and no empty folder left in Pictures', r.d?.state === 'done' && r.d.total === 0 && r.d.copied === 0 && !exists(path.join(IN, 'From Empty')), r.d)

// stopping part way: 400 photos, stopped after the first ones
{
  const MANY = J('many', 'DCIM'); fs.mkdirSync(MANY, { recursive: true }); for (let i = 0; i < 400; i++) fs.writeFileSync(path.join(MANY, `IMG_2026120${1 + i % 9}_1200${String(i % 60).padStart(2, '0')}_${i}.jpg`), Buffer.alloc(200000, i & 255))
  const a = await ask({ do: 'phones.import', path: J('many'), name: 'Many', to: path.join(IN, 'From Many') })
  await ev(m => m.ev === 'phones.import' && m.data.job === a.data.job && m.data.state === 'copying' && m.data.done >= 5, 20000); await ask({ do: 'phones.stop', job: a.data.job })
  const d = (await ev(m => m.ev === 'phones.import' && m.data.job === a.data.job && m.data.state === 'done', 20000))?.data
  const got = fs.readdirSync(path.join(IN, 'From Many'), { recursive: true }).filter(f => f.endsWith('.jpg'))
  is('Stop stops it: what was copied stays, whole; nothing half-written', d?.stopped === true && d.copied > 0 && d.copied < 400 && got.length === d.copied && !fs.readdirSync(path.join(IN, 'From Many'), { recursive: true }).some(f => f.endsWith('.part')), d)
  const again = await imp({ path: J('many'), name: 'Many', to: path.join(IN, 'From Many') }, 60000)
  is('and the next import carries on where it stopped', again.d?.copied === 400 - d.copied && again.d.skipped === d.copied, again.d)
}

// ==== 4. speed: our import against Windows' own copy engine (Explorer's) on the same files
{
  const SET = J('speed', 'DCIM', 'Camera'); fs.mkdirSync(SET, { recursive: true }); const N = process.env.BENCH ? 400 : 150
  for (let i = 0; i < N; i++) fs.writeFileSync(path.join(SET, `PXL_202612${String(1 + i % 28).padStart(2, '0')}_1200${String(i % 60).padStart(2, '0')}${i}.jpg`), Buffer.alloc(1 << 20, i & 255)) /* 1 MB each, like a phone's photos */
  const zip = J('speed.zip'); spawnSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory('${J('speed')}', '${zip}', 'NoCompression', $false)`], { windowsHide: true })
  const zipKids = (await ask({ do: 'files.list', path: zip + '\\DCIM\\Camera' }, 60000)).data?.items?.map(i => i.path) ?? []
  /* each three times, taking turns (so neither gets the warmer cache), each into a fresh folder; the best time of each counts */
  const runOurs = async k => { const s = performance.now(); const r = await imp({ path: zip + '\\DCIM', name: 'Speed', to: path.join(IN, 'From Speed ' + k) }, 120000); return { ms: performance.now() - s, d: r.d } }
  const runEngine = async k => { fs.mkdirSync(J('engine' + k), { recursive: true }); const s = performance.now(); const a = await ask({ do: 'files.op', op: 'copy', items: zipKids, to: J('engine' + k) }); const d = await ev(m => m.ev === 'files.job' && m.data.job === a.data?.job && m.data.state === 'done', 120000); return { ms: performance.now() - s, d: d?.data, n: fs.readdirSync(J('engine' + k)).length } }
  const o1 = await runOurs(1), e1 = await runEngine(1), e2 = await runEngine(2), o2 = await runOurs(2), o3 = await runOurs(3), e3 = await runEngine(3)
  const best = l => l.reduce((a, b) => a.ms <= b.ms ? a : b), ours = best([o1, o2, o3]), eng = best([e1, e2, e3]), oursMs = ours.ms, engMs = eng.ms
  is(`speed check: both copied all ${N} photos (${N} MB) out of a place read as streams`, [o1, o2, o3].every(o => o.d?.copied === N) && [e1, e2, e3].every(e => e.d?.ok && e.n === N), [o1.d, o2.d, o3.d, e1.d, e2.d, e3.d])
  is('ours is faster than Windows\' copy engine here, while sorting by day too', oursMs < engMs, [oursMs, engMs])
  note(`import by day, ${N} x 1 MB from a stream-only place: ours ${Math.round(oursMs)} ms (${(N / oursMs * 1000).toFixed(0)} MB/s, sorted into ${ours.d?.days?.length} day folders; runs ${[o1, o2, o3].map(o => Math.round(o.ms)).join(', ')}) vs Windows' copy engine (what Explorer uses) ${Math.round(engMs)} ms (${(N / engMs * 1000).toFixed(0)} MB/s, all in one folder; runs ${[e1, e2, e3].map(e => Math.round(e.ms)).join(', ')}); ours spent ${JSON.stringify(ours.d?.spent)}`)
  let s = performance.now(); const again = await imp({ path: zip + '\\DCIM', name: 'Speed', to: path.join(IN, 'From Speed 1') }, 120000)
  note(`importing the same ${N} again (all there already): ${Math.round(performance.now() - s)} ms, ${again.d?.copied} copied`)
  s = performance.now(); const l = await ask({ do: 'files.list', path: zip + '\\DCIM\\Camera' }, 60000); note(`listing ${l.data?.items?.length} photos in a stream-only folder through Windows' items: ${Math.round(performance.now() - s)} ms`)
}

await ask({ do: 'quit' }); sock.destroy(); await done()
