// Graphics cards, whoever made them: which maker, whether it is built into the processor, which one is "the" card, and its readings in the shape the screen knows (snap.gpu).
// Sensors.exe's line (src/Sensors.cs): AMD's numbered driver sensors in "cards" (ADL); from v 2 also "gpus", one per adapter, with NVIDIA's own readings (NVML) and Windows' counters
// for the rest (Intel, and any card no maker's library reads). A line from an older Sensors.exe has no "gpus" and reads exactly as it always did. Used by collector.mjs and studio/encoders.mjs.
const PCI = { '10DE': 'nvidia', '8086': 'intel', '1002': 'amd', '1022': 'amd' }
/// which maker a card is: its own word, then its PCI vendor, then what Windows calls the maker, then its name
export const vendorOf = g => { if (['nvidia', 'intel', 'amd'].includes(g.vendor)) return g.vendor; const v = /VEN_([0-9A-F]{4})/i.exec(g.pnp ?? '')?.[1]?.toUpperCase(); if (PCI[v]) return PCI[v]; const s = `${g.maker ?? ''} ${g.name ?? ''}`; return /nvidia|geforce|quadro|tesla/i.test(s) ? 'nvidia' : /intel/i.test(s) ? 'intel' : /advanced micro|\bamd\b|radeon|\bati\b/i.test(s) ? 'amd' : 'other' }
/// built into the processor? Intel's are, except Arc A/B cards (and the old Xe MAX); AMD's "Radeon Graphics", "780M", "Vega 8" are; NVIDIA's never are
export const builtIn = g => { const v = vendorOf(g), n = String(g.name ?? ''); return v === 'intel' ? !/Arc(\(TM\))?\s+[AB]\d{3}|Xe MAX/i.test(n) : v === 'amd' ? !/\bRX\b|\bPro\b|\bVII\b|\bR[579]\b|FirePro/i.test(n) && /Radeon(\(TM\))?\s*(\d{3,4}M\s*)?Graphics|Vega\s*\d+|Radeon(\(TM\))?\s+\d{3}M\b/i.test(n) : false }
/// the name as the screen shows it: no maker in front ("Radeon RX 9060 XT", "GeForce RTX 4070", "Arc(TM) A770 Graphics")
export const shortName = n => String(n ?? '').replace(/^\s*(AMD|NVIDIA|Intel(\(R\))?)\s+/i, '').trim()
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase()
const n0 = v => Number.isFinite(v) ? v : null
/// the card to show: a separate card before a built-in one, the most video memory first. l: the line's "gpus"
export const mainOf = l => (l ?? []).map((g, i) => ({ g, i, igpu: builtIn(g), v: vendorOf(g), mem: g.vramTotal ?? g.ded ?? 0 })).filter(x => x.v !== 'other' || x.mem > 0).sort((a, b) => (a.igpu - b.igpu) || b.mem - a.mem || a.i - b.i)[0] ?? null
/// Sensors.exe's line -> { gpu: snap.gpu or null, chip: the ADL card that knows the processor's I/O die temperature, if any }
export function gpuFrom(raw, tidy = (s, n) => String(s).slice(0, n)) {
  const cards = raw?.cards ?? [], list = raw?.gpus ?? [], old = () => cards.find(c => c.s[73] != null || c.s[14] != null) ?? cards[0]
  const m = mainOf(list), card = !m ? old() : m.v === 'amd' ? cards.find(c => same(c.name, m.g.name)) ?? (cards.length && !list.some(g => vendorOf(g) === 'amd' && !builtIn(g) && g !== m.g) ? old() : null) : null
  const chip = cards.find(c => c !== card && c.s[29] != null)
  if (card && (!m || m.v === 'amd')) { const s = card.s ?? {}, g = m?.g ?? {} /* AMD: the driver's own numbers, as always */
    return { chip, gpu: { name: tidy(shortName(card.name), 40), vendor: 'amd', igpu: m ? m.igpu : builtIn({ vendor: 'amd', name: card.name }), pct: s[19] ?? n0(g.pct3d), edge: s[8] ?? null, hot: s[27] ?? null, vramTemp: s[9] ?? null, watts: s[73] ?? null, fanRpm: s[14] ?? null, fanPct: null, mhz: s[1] ?? null, vramUsed: raw.vramUsed, vramTotal: raw.vramTotal, sharedUsed: n0(g.shrUsed), sharedTotal: n0(g.shr) } } }
  if (!m) return { chip, gpu: null }
  const g = m.g, nv = g.src === 'nvml' /* NVIDIA: NVML's readings; Intel and the rest: Windows' counters, and no temperature rather than a made-up one */
  return { chip, gpu: { name: tidy(shortName(g.name), 40), vendor: m.v, igpu: m.igpu, pct: n0(g.pct) ?? n0(g.pct3d), edge: n0(g.temp), hot: null, vramTemp: null, watts: n0(g.watts) == null ? null : Math.round(g.watts), fanRpm: null, fanPct: n0(g.fan), mhz: n0(g.mhz), vramUsed: n0(g.vramUsed) ?? n0(g.dedUsed) ?? 0, vramTotal: n0(g.vramTotal) ?? n0(g.ded) ?? 0, sharedUsed: n0(g.shrUsed), sharedTotal: n0(g.shr), asleep: !!g.sleep, by: nv ? 'nvml' : 'windows' } }
}
