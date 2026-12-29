// NVIDIA, Intel and AMD, auto-detected. The encoder picker (app/studio/encoders.mjs) on stand-in cards and stand-in ffmpeg answers: NVIDIA only, Intel only, AMD only,
// an Intel + NVIDIA laptop, no hardware encoder at all, a listed but failing NVENC, and a new driver forgetting the cache. The readings (app/gpus.mjs, through collector.mjs)
// from recorded Sensors.exe lines for each maker. Sensors.new.exe going in when the collector starts. Then for real on this PC: the pick, a 1 s export, and the sensors.
//   node tests/gpu-vendors-test.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { encoderPicker, argsFor, ranked, LABEL } from '../app/studio/encoders.mjs'
import { gpuFrom, vendorOf, builtIn, shortName } from '../app/gpus.mjs'
import { fit } from '../app/local.mjs'
import { videoStudio } from '../app/studio/video.mjs'
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, '..', 'app'), FF = 'D:\\Workstation\\tools\\ffmpeg\\ffmpeg.exe', PROBE = FF.replace('ffmpeg.exe', 'ffprobe.exe')
let good = 0, bad = 0; const check = (n, ok, more = '') => { ok ? good++ : bad++; console.log((ok ? 'pass  ' : 'FAIL  ') + n + (ok ? '' : '  ' + String(more).slice(0, 700))) }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gpuv-')), nap = ms => new Promise(r => setTimeout(r, ms)), eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// ---- the cards, as Windows names them
const RTX = { name: 'NVIDIA GeForce RTX 4070', maker: 'NVIDIA', driver: '32.0.15.6094', pnp: 'PCI\\VEN_10DE&DEV_2786&SUBSYS_00000000' }
const RTXM = { name: 'NVIDIA GeForce RTX 4060 Laptop GPU', maker: 'NVIDIA', driver: '32.0.15.6094', pnp: 'PCI\\VEN_10DE&DEV_28E0' }
const UHD = { name: 'Intel(R) UHD Graphics 770', maker: 'Intel Corporation', driver: '31.0.101.5186', pnp: 'PCI\\VEN_8086&DEV_4680' }
const IRIS = { name: 'Intel(R) Iris(R) Xe Graphics', maker: 'Intel Corporation', driver: '31.0.101.5186', pnp: 'PCI\\VEN_8086&DEV_A7A0' }
const A770 = { name: 'Intel(R) Arc(TM) A770 Graphics', maker: 'Intel Corporation', driver: '32.0.101.6078', pnp: 'PCI\\VEN_8086&DEV_56A0' }
const RX = { name: 'AMD Radeon RX 9060 XT', maker: 'Advanced Micro Devices, Inc.', driver: '32.0.32029.2010', pnp: 'PCI\\VEN_1002&DEV_7590' }
const APU = { name: 'AMD Radeon(TM) Graphics', maker: 'Advanced Micro Devices, Inc.', driver: '32.0.21045.35002', pnp: 'PCI\\VEN_1002&DEV_13C0' }
const BASIC = { name: 'Microsoft Basic Display Adapter', maker: '(Standard display types)', driver: '10.0.26100.1', pnp: 'PCI\\VEN_1414&DEV_008E' }
const ALL = ['h264_nvenc', 'hevc_nvenc', 'av1_nvenc', 'h264_qsv', 'hevc_qsv', 'av1_qsv', 'h264_amf', 'hevc_amf', 'av1_amf', 'libx264', 'libx265']
/* a stand-in ffmpeg: its encoder list, and which test encodes work; every call is counted */
const fakeFf = (listed, works, log) => async args => { log.push(args); if (args.includes('-encoders')) return { ok: true, out: 'Encoders:\n V..... = Video\n ------\n' + listed.map(e => ` V....D ${e}  ${e} encoder`).join('\n'), err: '' }
  const enc = args[args.indexOf('-c:v') + 1]; return works.includes(enc) ? { ok: true, out: '', err: '' } : { ok: false, out: '', err: `[${enc} @ 0x1] Cannot load nvcuda.dll\nError while opening encoder` } }
const picker = (name, gpus, listed, works, o = {}) => { const log = [], data = o.data ?? path.join(tmp, name); return { log, p: encoderPicker({ ff: o.ff ?? 'ffmpeg-stand-in', data, gpus: async () => { if (o.noCards) throw Error('no PowerShell'); return gpus }, ffmpeg: fakeFf(listed, works, log) }) } }
const probes = log => log.filter(a => a.includes('lavfi')).map(a => a[a.indexOf('-c:v') + 1])

// ---- makers and built-in chips
check('makers: NVIDIA, Intel, AMD by PCI vendor; the basic display adapter is none of them', vendorOf(RTX) === 'nvidia' && vendorOf(UHD) === 'intel' && vendorOf(RX) === 'amd' && vendorOf(APU) === 'amd' && vendorOf(BASIC) === 'other' && vendorOf({ name: 'NVIDIA GeForce GTX 1080' }) === 'nvidia' && vendorOf({ vendor: 'intel', name: 'x' }) === 'intel')
check('built in: UHD, Iris Xe, Arc iGPU, Radeon(TM) Graphics, 780M; not: RTX, Arc A770/B580, RX 9060 XT, RX 7600M XT', [UHD, IRIS, { name: 'Intel(R) Arc(TM) Graphics' }, { name: 'Intel(R) Arc(TM) 140V GPU' }, APU, { name: 'AMD Radeon 780M Graphics' }, { name: 'AMD Radeon(TM) Vega 8 Graphics' }].every(builtIn) && ![RTX, RTXM, A770, { name: 'Intel(R) Arc(TM) B580 Graphics' }, RX, { name: 'AMD Radeon RX 7600M XT' }, { name: 'AMD Radeon PRO W7600' }].some(builtIn))
check('ranked: separate cards first, NVIDIA before Intel before AMD; the basic adapter dropped', eq(ranked([UHD, BASIC, RX, RTX, APU]).map(g => g.name), [RTX.name, RX.name, UHD.name, APU.name]))
check('names lose the maker in front', shortName(RTX.name) === 'GeForce RTX 4070' && shortName(UHD.name) === 'UHD Graphics 770' && shortName(RX.name) === 'Radeon RX 9060 XT' && shortName(A770.name) === 'Arc(TM) A770 Graphics')

// ---- the pick, on stand-in PCs
{ const { p, log } = picker('nvidia', [RTX], ALL, ['h264_nvenc', 'hevc_nvenc', 'av1_nvenc', 'libx264', 'libx265']); const h = await p.pick('h264'), v = await p.pick('hevc'), a = await p.pick('av1'), pl = await p.plan('h264', '1080p')
  check('NVIDIA only: NVENC for H.264, HEVC and AV1', h.enc === 'h264_nvenc' && v.enc === 'hevc_nvenc' && a.enc === 'av1_nvenc' && h.label === 'NVIDIA NVENC', JSON.stringify([h, v, a]))
  check('NVIDIA only: never tried Quick Sync or AMF', eq(probes(log), ['h264_nvenc', 'hevc_nvenc', 'av1_nvenc']), probes(log))
  check('NVENC settings: -preset p5 -rc vbr -cq, with the 1080p bitrates', eq(pl.hw, ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '21', '-b:v', '12M', '-maxrate', '20M', '-bufsize', '20M']) && eq(pl.sw, ['-c:v', 'libx264', '-preset', 'medium', '-crf', '19']), JSON.stringify(pl))
  check('NVENC HEVC is tagged hvc1; the processor\'s HEVC is libx265', argsFor('hevc_nvenc', 'hevc', 'hevc').join(' ').endsWith('-tag:v hvc1') && v.sw === 'libx265' && argsFor('libx265', 'hevc', 'hevc').includes('hvc1'))
  check('a proxy on NVENC is quick (p1) with no peak', eq(argsFor('h264_nvenc', 'h264', 'proxy'), ['-c:v', 'h264_nvenc', '-preset', 'p1', '-rc', 'vbr', '-cq', '30', '-b:v', '1.5M'])) }
{ const { p, log } = picker('intel', [UHD], ALL, ['h264_qsv', 'hevc_qsv', 'libx264', 'libx265']); const h = await p.pick('h264'), v = await p.pick('hevc'), a = await p.pick('av1')
  check('Intel only: Quick Sync for H.264 and HEVC; AV1 (no AV1 on a UHD 770) on the processor', h.enc === 'h264_qsv' && h.label === 'Intel Quick Sync' && v.enc === 'hevc_qsv' && a.enc === 'libx264' && !a.hw, JSON.stringify([h, v, a]))
  check('Intel only: tried only Quick Sync', probes(log).every(e => /_qsv$/.test(e)), probes(log))
  check('Quick Sync settings: -preset medium -global_quality', eq(argsFor('h264_qsv', 'h264', '1080p'), ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', '22']) && eq(argsFor('av1_qsv', 'av1', 'av1'), ['-c:v', 'av1_qsv', '-preset', 'medium', '-b:v', '6M', '-maxrate', '12M'])) }
{ const { p } = picker('amd', [RX, APU], ALL, ['h264_amf', 'hevc_amf', 'av1_amf', 'libx264', 'libx265']); const h = await p.pick('h264'), a = await p.pick('av1')
  const OLD = { '1080p': ['-c:v', 'h264_amf', '-quality', 'quality', '-rc', 'vbr_peak', '-b:v', '12M', '-maxrate', '20M'], '720p': ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'vbr_peak', '-b:v', '6M', '-maxrate', '10M'], hevc: ['-c:v', 'hevc_amf', '-quality', 'quality', '-rc', 'vbr_peak', '-b:v', '8M', '-maxrate', '14M', '-tag:v', 'hvc1'], av1: ['-c:v', 'av1_amf', '-quality', 'quality', '-rc', 'vbr_peak', '-b:v', '6M', '-maxrate', '12M'], proxy: ['-c:v', 'h264_amf', '-quality', 'speed', '-b:v', '1.5M'] }
  check('AMD only: AMF, labelled AMD AMF', h.enc === 'h264_amf' && a.enc === 'av1_amf' && h.label === 'AMD AMF')
  check('AMF settings are exactly what every preset used before', Object.entries(OLD).every(([k, v]) => eq(argsFor(v[1], { '1080p': 'h264', '720p': 'h264', proxy: 'h264' }[k] ?? k, k), v)), JSON.stringify(Object.keys(OLD).map(k => argsFor(OLD[k][1], k === 'hevc' || k === 'av1' ? k : 'h264', k))))
  check('the processor\'s settings for H.264 are what they were', eq(argsFor('libx264', 'h264', '1080p'), ['-c:v', 'libx264', '-preset', 'medium', '-crf', '19']) && eq(argsFor('libx264', 'h264', '720p'), ['-c:v', 'libx264', '-preset', 'fast', '-crf', '21']) && eq(argsFor('libx264', 'h264', 'proxy'), ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28'])) }
{ const { p, log } = picker('laptop', [IRIS, RTXM], ALL, ['h264_nvenc', 'h264_qsv', 'hevc_nvenc', 'hevc_qsv', 'libx264']); const h = await p.pick('h264')
  check('Intel + NVIDIA laptop: the NVIDIA chip\'s NVENC, not the built-in Quick Sync', h.enc === 'h264_nvenc' && eq(probes(log), ['h264_nvenc']), JSON.stringify([h, probes(log)])) }
{ const { p } = picker('ryzen-geforce', [APU, RTX], ALL, ['h264_nvenc', 'h264_amf', 'libx264']); const h = await p.pick('h264')
  check('Ryzen with Radeon graphics + GeForce card: NVENC', h.enc === 'h264_nvenc') }
{ const { p } = picker('arc', [UHD, A770], ALL, ['h264_qsv', 'av1_qsv', 'libx264']); const a = await p.pick('av1')
  check('Intel Arc card: AV1 on Quick Sync', a.enc === 'av1_qsv' && a.hw) }
{ const { p, log } = picker('none', [BASIC], ['libx264', 'libx265'], ['libx264', 'libx265']); const h = await p.pick('h264'), v = await p.pick('hevc'), a = await p.pick('av1'), pl = await p.plan('hevc', 'hevc')
  check('no hardware encoder at all: the processor (libx264, libx265; AV1 falls back to libx264 without libsvtav1)', h.enc === 'libx264' && v.enc === 'libx265' && a.enc === 'libx264' && !h.hw && h.label === 'the processor' && pl.hw === null && pl.sw[1] === 'libx265', JSON.stringify([h, v, a]))
  check('no hardware: no test encodes at all', probes(log).length === 0) }
{ const { p } = picker('svt', [], ['libx264', 'libsvtav1'], []); const a = await p.pick('av1')
  check('libsvtav1 is the processor\'s AV1 when this ffmpeg has it', a.enc === 'libsvtav1' && argsFor('libsvtav1', 'av1', 'av1').includes('-crf')) }
{ const { p, log } = picker('nvenc-broken', [RTXM, IRIS], ALL, ['h264_qsv', 'hevc_qsv', 'libx264']); const h = await p.pick('h264'), st = p.view()
  check('NVENC listed but failing: proved, refused, and Quick Sync used', h.enc === 'h264_qsv' && eq(probes(log), ['h264_nvenc', 'h264_qsv']) && st.proved.h264_nvenc === false && /nvcuda/.test(st.why.h264_nvenc), JSON.stringify([h, probes(log), st.why]))
  const again = await p.pick('h264'); check('...and not tried again in the same run', again.enc === 'h264_qsv' && probes(log).length === 2) }
{ const { p, log } = picker('nocards', [], ALL, ['h264_amf', 'libx264'], { noCards: true }); const h = await p.pick('h264')
  check('the cards unknown (PowerShell failed): each maker\'s encoder tried in turn', h.enc === 'h264_amf' && eq(probes(log), ['h264_nvenc', 'h264_qsv', 'h264_amf']), probes(log)) }
{ const data = path.join(tmp, 'cache'), works = ['h264_nvenc', 'libx264']
  const a = picker('c1', [RTX], ALL, works, { data }); await a.p.pick('h264'); const file = JSON.parse(fs.readFileSync(path.join(data, 'encoders.json'), 'utf8'))
  check('the finding is kept in data/encoders.json, with the cards and the driver', file.v === 1 && file.proved.h264_nvenc === true && file.gpus[0].driver === RTX.driver && file.gpus[0].vendor === 'nvidia', JSON.stringify(file))
  const b = picker('c2', [RTX], ALL, works, { data }); const hb = await b.p.pick('h264')
  check('same cards and driver next time: no ffmpeg asked at all', hb.enc === 'h264_nvenc' && b.log.length === 0, b.log.length)
  const c = picker('c3', [{ ...RTX, driver: '32.0.15.7000' }], ALL, ['libx264'], { data }); const hc = await c.p.pick('h264')
  check('a new driver: looks again (and this time NVENC fails, so the processor)', hc.enc === 'libx264' && c.log.some(x => x.includes('-encoders')) && probes(c.log).includes('h264_nvenc'), JSON.stringify([hc, c.log.length]))
  const d = picker('c4', [{ ...RTX, driver: '32.0.15.7000' }, RX], ALL, ['h264_amf', 'libx264'], { data }); const hd = await d.p.pick('h264')
  check('a new card: looks again', hd.enc === 'h264_amf' && d.log.some(x => x.includes('-encoders'))) }

// ---- the export: the card first, the processor when the card gives up part-way, and it says which
const CL = path.join(tmp, 'clip.mp4'); execFileSync(FF, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30:duration=1', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', CL])
const studio = (name, encoders) => { const said = []; return { said, s: videoStudio({ data: path.join(tmp, name), say: m => said.push(m), toast: t => said.push({ t: 'toast', text: t }), pace: 0, lead: 0, hand: () => false, ...(encoders ? { encoders } : {}) }) } }
const probeOf = f => JSON.parse(execFileSync(PROBE, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', f]).toString())
{ const { s, said } = studio('fallback', { plan: async () => ({ hw: ['-c:v', 'h264_nvenc', '-preset', 'p5', '-rc', 'vbr', '-cq', '21', '-b:v', '12M'], sw: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23'], enc: 'h264_nvenc', swEnc: 'libx264', label: LABEL.nvenc, fam: 'nvenc' }) })
  await s.call('video_add', { path: CL, track: 'video' }); const out = path.join(tmp, 'fallback.mp4'), r = await s.call('video_export', { path: out })
  check('NVENC that fails part-way (no NVIDIA card here): the processor finishes the export and says so', /libx264/.test(r.text) && /exported with the processor/.test(r.text) && fs.existsSync(out) && probeOf(out).streams.some(x => x.codec_name === 'h264'), r.text)
  check('...and the toast says "with the processor"', said.some(m => m.t === 'toast' && /with the processor/.test(m.text)), JSON.stringify(said.filter(m => m.t === 'toast'))) }

// ---- the readings: recorded Sensors.exe lines, for each maker
const AMD_V1 = { cards: [{ name: 'AMD Radeon(TM) Graphics', s: { 1: 600, 19: 0, 29: 42 } }, { name: 'AMD Radeon RX 9060 XT', s: { 1: 652, 8: 44, 9: 62, 14: 0, 19: 12, 27: 46, 73: 29 } }], vramUsed: 3010269184, vramTotal: 17095983104, cpuWatts: 59.6, top: [] }
const AMD_V2 = { ...AMD_V1, v: 2, gpus: [{ name: 'AMD Radeon RX 9060 XT', vendor: 'amd', dev: '7590', luid: 'luid_0x00000000_0x00012A69', ded: 16979066880, shr: 8005531648, dedUsed: 2928742400, shrUsed: 101879808 }, { name: 'AMD Radeon(TM) Graphics', vendor: 'amd', dev: '13C0', luid: 'luid_0x00000000_0x00015D9B', ded: 509353984, shr: 8005531648, dedUsed: 2019328, shrUsed: 2838528 }] }
const NV = { cards: [{ name: 'AMD Radeon(TM) Graphics', s: { 1: 600, 19: 0, 29: 47 } }], vramUsed: 2.1e9, vramTotal: 12878610432, cpuWatts: 71.2, top: [], v: 2, gpus: [{ name: 'NVIDIA GeForce RTX 4070', vendor: 'nvidia', dev: '2786', luid: 'luid_0x00000000_0x0000D1B2', ded: 12568231936, shr: 16e9, dedUsed: 2.1e9, pct3d: 33, pct: 37, temp: 61, watts: 142.4, fan: 45, mhz: 2475, memMhz: 10501, vramUsed: 2.3e9, vramTotal: 12878610432, src: 'nvml' }, { name: 'AMD Radeon(TM) Graphics', vendor: 'amd', dev: '164E', luid: 'luid_0x00000000_0x0000E001', ded: 536870912, shr: 16e9, dedUsed: 1e6 }] }
const NVLAP = { cards: [], vramUsed: 1e8, vramTotal: 8589934592, cpuWatts: null, top: [], v: 2, gpus: [{ name: 'Intel(R) Iris(R) Xe Graphics', vendor: 'intel', dev: 'A7A0', luid: 'luid_0x00000000_0x00011111', ded: 134217728, shr: 8e9, dedUsed: 9e7, shrUsed: 6e8, pct3d: 12 }, { name: 'NVIDIA GeForce RTX 4060 Laptop GPU', vendor: 'nvidia', dev: '28E0', luid: 'luid_0x00000000_0x00022222', ded: 8321499136, shr: 8e9, dedUsed: 0, pct3d: 0, sleep: true }] }
const INTEL = { cards: [], vramUsed: 1.2e8, vramTotal: 134217728, cpuWatts: 18.5, top: [{ name: 'msedgewebview2', pct: 9 }], v: 2, gpus: [{ name: 'Intel(R) UHD Graphics 770', vendor: 'intel', dev: '4680', luid: 'luid_0x00000000_0x0000A1A1', ded: 134217728, shr: 17e9, dedUsed: 1.2e8, shrUsed: 1.4e9, pct3d: 23 }] }
const ARC = { cards: [], vramUsed: 3e9, vramTotal: 17079205888, cpuWatts: null, top: [], v: 2, gpus: [{ name: 'Intel(R) UHD Graphics 770', vendor: 'intel', luid: 'luid_0x00000000_0x0000A1A1', ded: 134217728, shr: 17e9, pct3d: 2 }, { name: 'Intel(R) Arc(TM) A770 Graphics', vendor: 'intel', luid: 'luid_0x00000000_0x0000B2B2', ded: 16704737280, shr: 17e9, dedUsed: 3e9, pct3d: 54 }] }
const NONVML = { cards: [], vramUsed: 1e9, vramTotal: 0, top: [], v: 2, gpus: [{ name: 'NVIDIA GeForce GTX 1660', vendor: 'nvidia', luid: 'luid_0x00000000_0x00033333', ded: 6442450944, shr: 8e9, dedUsed: 1e9, pct3d: 41 }] }
{ const a = gpuFrom(AMD_V1).gpu, b = gpuFrom(AMD_V2), want = { name: 'Radeon RX 9060 XT', pct: 12, edge: 44, hot: 46, vramTemp: 62, watts: 29, fanRpm: 0, mhz: 652, vramUsed: 3010269184, vramTotal: 17095983104 }, pick = g => Object.fromEntries(Object.keys(want).map(k => [k, g[k]]))
  check('AMD, from an older Sensors.exe (no "gpus"): read exactly as before', eq(pick(a), want), JSON.stringify(a))
  check('AMD, from the new Sensors.exe: the same numbers, the I/O die from the built-in chip', eq(pick(b.gpu), want) && b.chip?.s[29] === 42 && b.gpu.vendor === 'amd' && !b.gpu.igpu, JSON.stringify(b)) }
{ const { gpu, chip } = gpuFrom(NV)
  check('NVIDIA desktop on a Ryzen: the GeForce, not the processor\'s Radeon graphics', gpu.name === 'GeForce RTX 4070' && gpu.vendor === 'nvidia' && !gpu.igpu, JSON.stringify(gpu))
  check('NVIDIA: NVML\'s use, temperature, watts, fan, clock and memory', gpu.pct === 37 && gpu.edge === 61 && gpu.hot === null && gpu.watts === 142 && gpu.fanPct === 45 && gpu.fanRpm === null && gpu.mhz === 2475 && gpu.vramTotal === 12878610432 && gpu.vramUsed === 2.3e9, JSON.stringify(gpu))
  check('NVIDIA on a Ryzen: the I/O die temperature still comes from the Radeon chip', chip?.s[29] === 47)
  check('local models: NVIDIA\'s video memory is what the fit reads (an 8 GB model runs fast on 12 GB)', fit(8e9, { vram: gpu.vramTotal, ram: 32e9 }) === 'fast' && fit(11.5e9, { vram: gpu.vramTotal, ram: 32e9 }) === 'slow') }
{ const { gpu } = gpuFrom(NVLAP)
  check('Intel + NVIDIA laptop, NVIDIA chip resting: shown, resting, no made-up temperature, 0% from Windows', gpu.name === 'GeForce RTX 4060 Laptop GPU' && gpu.asleep && gpu.edge === null && gpu.pct === 0 && gpu.vramTotal === 8321499136, JSON.stringify(gpu)) }
{ const { gpu } = gpuFrom(INTEL)
  check('Intel only: Windows\' 3D use, no temperature (none, not a fake one)', gpu.name === 'UHD Graphics 770' && gpu.vendor === 'intel' && gpu.igpu && gpu.pct === 23 && gpu.edge === null && gpu.hot === null && gpu.watts === null && gpu.fanRpm === null, JSON.stringify(gpu))
  check('Intel only: its own and its borrowed memory', gpu.vramTotal === 134217728 && gpu.vramUsed === 1.2e8 && gpu.sharedTotal === 17e9 && gpu.sharedUsed === 1.4e9)
  check('local models on Intel built-in graphics: judged by memory, not graphics memory', fit(4e9, { vram: gpu.vramTotal, ram: 16e9 }) === 'slow') }
{ const { gpu } = gpuFrom(ARC); check('Intel Arc card beside UHD graphics: the Arc card, its 16 GB', gpu.name === 'Arc(TM) A770 Graphics' && !gpu.igpu && gpu.pct === 54 && gpu.vramTotal === 16704737280, JSON.stringify(gpu)) }
{ const { gpu } = gpuFrom(NONVML); check('NVIDIA without NVML: Windows\' use and DXGI memory instead', gpu.pct === 41 && gpu.edge === null && gpu.vramTotal === 6442450944 && gpu.by === 'windows', JSON.stringify(gpu)) }
check('no cards at all: no graphics card shown', gpuFrom({ cards: [], v: 2, gpus: [] }).gpu === null && gpuFrom(null).gpu === null)
{ const t = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s; check('long names are trimmed by the collector\'s own tidy', gpuFrom({ v: 2, cards: [], gpus: [{ name: 'NVIDIA RTX 6000 Ada Generation with an unusually long marketing name', vendor: 'nvidia', ded: 5e10 }] }, t).gpu.name.length === 40) }

// ---- collector.mjs end to end, fed a recorded line
const collect = (line, env = {}, dir = APP) => new Promise(ok => { const f = path.join(tmp, 'line-' + Math.random().toString(36).slice(2) + '.json'); if (line) fs.writeFileSync(f, JSON.stringify(line) + '\n')
  const cfg = fs.mkdtempSync(path.join(tmp, 'cfg-')), p = spawn(process.execPath, [path.join(dir, 'collector.mjs'), '--once'], { env: { ...process.env, CLAUDE_CONFIG_DIR: cfg, CLAUDE_PLUGIN_DATA: path.join(cfg, 'data'), ...(line ? { WORKSTATION_SENSORS_LINES: f } : {}), ...env }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); let out = '', err = ''
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d); p.on('close', () => { try { ok(JSON.parse(out.split('\n')[0])) } catch { ok({ err: err || out }) } }) })
{ const [a, n, i] = await Promise.all([collect(AMD_V2), collect(NV), collect(INTEL)])
  check('collector.mjs, AMD line: snap.gpu as before', a.gpu?.name === 'Radeon RX 9060 XT' && a.gpu.edge === 44 && a.gpu.hot === 46 && a.gpu.pct === 12 && a.cpu?.socTemp === 42, JSON.stringify(a.gpu ?? a))
  check('collector.mjs, NVIDIA line: snap.gpu from NVML', n.gpu?.name === 'GeForce RTX 4070' && n.gpu.pct === 37 && n.gpu.edge === 61 && n.gpu.watts === 142 && n.gpu.vramTotal === 12878610432 && n.cpu?.socTemp === 47, JSON.stringify(n.gpu ?? n))
  check('collector.mjs, Intel line: snap.gpu from Windows\' counters, no temperature', i.gpu?.name === 'UHD Graphics 770' && i.gpu.pct === 23 && i.gpu.edge === null && i.top?.[0]?.name === 'msedgewebview2', JSON.stringify(i.gpu ?? i)) }

// ---- Sensors.new.exe goes in when the collector starts the sensors; a running one is left alone
const SENS = path.join(APP, 'Sensors.exe')
{ const d = path.join(tmp, 'swap'); fs.mkdirSync(d); for (const f of ['collector.mjs', 'gpus.mjs', 'tokens.mjs', 'prices.mjs']) fs.copyFileSync(path.join(APP, f), path.join(d, f))
  fs.writeFileSync(path.join(d, 'Sensors.exe'), 'not a program: the old one'); const fresh = Buffer.concat([fs.readFileSync(SENS), Buffer.from('new')]); fs.writeFileSync(path.join(d, 'Sensors.new.exe'), fresh)
  const r = await collect(null, {}, d)
  check('Sensors.new.exe swapped in at the collector\'s start, and it runs', !fs.existsSync(path.join(d, 'Sensors.new.exe')) && fs.readFileSync(path.join(d, 'Sensors.exe')).equals(fresh) && r.gpu?.vendor === 'amd', JSON.stringify(r.gpu ?? r).slice(0, 300))
  const run = spawn(path.join(d, 'Sensors.exe'), [], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true }); await nap(800); const newer = Buffer.concat([fresh, Buffer.from('2')]); fs.writeFileSync(path.join(d, 'Sensors.new.exe'), newer)
  const t0 = Date.now(), r2 = await collect(null, {}, d)
  check('a Sensors.exe still running keeps its file; the new one waits beside it, and the sensors still read', fs.existsSync(path.join(d, 'Sensors.new.exe')) && fs.readFileSync(path.join(d, 'Sensors.exe')).equals(fresh) && r2.gpu?.vendor === 'amd', `${Date.now() - t0} ms ${JSON.stringify(r2.gpu ?? r2).slice(0, 200)}`)
  run.stdin.end(); await new Promise(r => run.on('close', r)); await collect(null, {}, d)
  check('once it has closed, the next start takes the new one', !fs.existsSync(path.join(d, 'Sensors.new.exe')) && fs.readFileSync(path.join(d, 'Sensors.exe')).equals(newer)) }

// ---- for real, on this PC (AMD Radeon RX 9060 XT)
{ const p = encoderPicker({ ff: FF, data: path.join(tmp, 'real'), fresh: true }), h = await p.pick('h264'), st = p.view()
  check('this PC: the cards Windows lists, the RX 9060 XT first', st.gpus[0]?.name === 'AMD Radeon RX 9060 XT' && st.gpus[0].vendor === 'amd' && !st.gpus[0].igpu, JSON.stringify(st.gpus))
  check('this PC: AMF picked for H.264', h.enc === 'h264_amf' && h.hw, JSON.stringify(h))
  check('this ffmpeg lists NVENC and Quick Sync too, and neither was even tried', st.listed.includes('h264_nvenc') && st.listed.includes('h264_qsv') && !('h264_nvenc' in st.proved), JSON.stringify(st.proved))
  const { s, said } = studio('real-export'); await s.call('video_add', { path: CL, track: 'video' }); const out = path.join(tmp, 'real.mp4'), t0 = Date.now(), r = await s.call('video_export', { path: out, preset: '1080p' })
  const pr = fs.existsSync(out) ? probeOf(out) : null, v = pr?.streams.find(x => x.codec_type === 'video')
  check(`this PC: a 1 s export on the AMD card (${Date.now() - t0} ms)`, /h264_amf/.test(r.text) && /exported with AMD AMF/.test(r.text) && v?.codec_name === 'h264' && Math.abs(+pr.format.duration - 1) < .15, r.text)
  check('...and the toast says which', said.some(m => m.t === 'toast' && /with AMD AMF/.test(m.text))) }
{ const read = env => new Promise(ok => { const p = spawn(SENS, [], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true }); let out = ''; p.stdout.on('data', d => out += d); setTimeout(() => p.stdin.end(), 6500); p.on('close', () => ok(out.trim().split('\n').map(l => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean))) })
  const [lines, forced] = await Promise.all([read({}), read({ WORKSTATION_SENSORS_ENGINES: '1' })]), last = lines.at(-1) ?? {}, card = last.cards?.find(c => /RX 9060/.test(c.name)), mine = last.gpus?.find(g => /RX 9060/.test(g.name)), { gpu } = gpuFrom(last)
  check('this PC: Sensors.exe still gives the AMD driver\'s sensors (ADL)', card && card.s[8] > 15 && card.s[8] < 110 && card.s[19] != null && card.s[73] > 0, JSON.stringify(card))
  check('this PC: and v 2 lists each adapter with its maker, memory and LUID', last.v === 2 && mine?.vendor === 'amd' && mine.ded > 8e9 && /^luid_0x[0-9A-F]{8}_0x[0-9A-F]{8}$/.test(mine.luid) && mine.dedUsed > 0 && last.gpus.length >= 1, JSON.stringify(last.gpus))
  check('this PC: an AMD card ADL reads needs no extra counters (no pct3d)', last.gpus.every(g => g.pct3d == null), JSON.stringify(last.gpus))
  check('this PC: snap.gpu reads the AMD values', gpu?.name === 'Radeon RX 9060 XT' && gpu.edge === card.s[8] && gpu.hot === card.s[27] && gpu.watts === card.s[73] && gpu.vramTotal === last.vramTotal, JSON.stringify(gpu))
  const fm = forced.at(-1)?.gpus?.find(g => /RX 9060/.test(g.name))
  check('this PC: Windows\' own per-adapter 3D use works (what Intel cards are read by)', fm && fm.pct3d >= 0 && fm.pct3d <= 100, JSON.stringify(forced.at(-1)?.gpus)) }
{ const r = await collect(null); check('this PC: collector.mjs with the real Sensors.exe: the AMD card, its temperatures', r.gpu?.name === 'Radeon RX 9060 XT' && r.gpu.edge > 15 && r.gpu.hot >= r.gpu.edge && r.gpu.vramTotal > 8e9 && r.cpu?.socTemp > 0, JSON.stringify(r.gpu ?? r).slice(0, 400)) }

fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${good} passed, ${bad} failed`); process.exit(bad ? 1 : 0)
