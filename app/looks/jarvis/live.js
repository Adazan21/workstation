// Turns the PC's readings into numbers the scenes draw with, each from 0 (nothing) to 1 (the limit).
const span = (v, a, b) => v == null ? 0 : Math.min(1, Math.max(0, (v - a) / (b - a)))
// cool blue, calm green, warm amber, hot red
const STOPS = [[.2, .46, 1], [.16, .8, .72], [1, .62, .14], [1, .17, .07]]
export const ramp = (v, o = []) => { const k = Math.min(2.999, Math.max(0, v) * 3), i = k | 0, f = k - i; for (let j = 0; j < 3; j++) o[j] = STOPS[i][j] + (STOPS[i + 1][j] - STOPS[i][j]) * f; return o }
export const feel = v => v < .34 ? 'cool' : v < .62 ? 'warm' : v < .84 ? 'hot' : 'very hot'
// how close memory or a drive is to being a problem: calm until three quarters full
export const tight = v => v < .7 ? v * .2 : .14 + (v - .7) / .3 * .86
export function read(s, where = '') {
  const g = s.gpu ?? {}, c = s.cpu, d = (s.disks ?? []).find(x => where.toUpperCase().startsWith(x.name.toUpperCase())) ?? s.disks?.[0]
  const r = { hot: g.hot ?? g.edge ?? null, vramTemp: g.vramTemp ?? null, cpuTemp: c.coreTemp ?? c.socTemp ?? null, core: c.coreTemp != null, rpm: g.fanRpm ?? (g.fanPct != null ? g.fanPct * 30 : 0) /* NVIDIA gives its fan as a share: full speed read as 3000 rpm */, watts: g.watts ?? 0, mem: s.mem.used / s.mem.total, vram: g.vramTotal ? g.vramUsed / g.vramTotal : 0, disk: d ? d.used / d.total : 0, drive: d?.name ?? '' }
  // the graphics chip slows itself down near 110 degrees, its memory near 105, the processor near 95
  r.level = () => { r.hG = span(r.hot, 40, 100); r.hV = span(r.vramTemp, 50, 102); r.hC = r.core ? span(r.cpuTemp, 45, 92) : span(r.cpuTemp, 38, 80); r.heat = Math.max(r.hG, r.hV * .9, r.hC); r.fan = span(r.rpm, 0, 3000); r.power = span(r.watts, 20, 190); return r }
  return r.level()
}
