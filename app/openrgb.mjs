// Talks to OpenRGB's local server (127.0.0.1:6742) so the desktop's colour can be sent to the PC's RGB lights.
// Only the parts of the protocol needed: list the devices, switch them to direct control, set every light to one colour.
import net from 'node:net'
const MAGIC = Buffer.from('ORGB'), COUNT = 0, DATA = 1, NAME = 50, RESIZE = 1000, UPDATE = 1050, CUSTOM = 1100
export function openrgb({ port = 6742, host = '127.0.0.1', name = 'Workstation' } = {}) {
  let sock = null, buf = Buffer.alloc(0), waits = [], devs = [], ready = null
  const head = (dev, id, size) => { const h = Buffer.alloc(16); MAGIC.copy(h); h.writeUInt32LE(dev, 4); h.writeUInt32LE(id, 8); h.writeUInt32LE(size, 12); return h }
  const send = (dev, id, body = Buffer.alloc(0)) => sock?.write(Buffer.concat([head(dev, id, body.length), body]))
  const ask = (dev, id, body) => new Promise((ok, no) => { waits.push({ id, ok }); send(dev, id, body); setTimeout(() => no(new Error('no answer')), 4000) })
  function read(d) { buf = Buffer.concat([buf, d]); while (buf.length >= 16) { const size = buf.readUInt32LE(12); if (buf.length < 16 + size) return; const id = buf.readUInt32LE(8), body = buf.subarray(16, 16 + size); buf = buf.subarray(16 + size); const i = waits.findIndex(w => w.id === id); if (i >= 0) waits.splice(i, 1)[0].ok(body) } }
  function parse(b) { // controller data, protocol 0: enough to know its name and how many lights it has
    let o = 4; const u16 = () => { const v = b.readUInt16LE(o); o += 2; return v }, u32 = () => { const v = b.readUInt32LE(o); o += 4; return v }, str = () => { const n = u16(), s = b.toString('utf8', o, o + Math.max(0, n - 1)); o += n; return s }
    const type = u32(), nm = str(), vendor = ''; str(); str(); str(); str(); const modes = []; /* protocol 0 has no vendor */ const nmodes = u16(); u32()
    for (let m = 0; m < nmodes; m++) { const mn = str(); const value = u32(), flags = u32(); o += 4 * 7; const nc = u16(); o += 4 * nc; modes.push({ name: mn, value, flags }) }
    const zones = [], nz = u16(); for (let z = 0; z < nz; z++) { const zn = str(), zt = u32(), min = u32(), max = u32(), count = u32(), ml = u16(); if (ml) o += ml; zones.push({ name: zn, type: zt, min, max, count }) } const leds = u16(); return { type, name: nm, vendor, leds, modes, zones }
  }
  async function connect() { if (ready) return ready; return ready = new Promise((ok, no) => { sock = net.connect(port, host); sock.once('connect', async () => { try { const nb = Buffer.from(name + '\0'); send(0, NAME, nb); const n = (await ask(0, COUNT)).readUInt32LE(0); devs = []; for (let i = 0; i < n; i++) devs.push(parse(await ask(i, DATA))); devs.forEach((_, i) => send(i, CUSTOM)); ok(devs) } catch (e) { ready = null; sock?.destroy(); sock = null; no(e) } }); sock.on('data', read); sock.on('error', e => { ready = null; sock = null; no(e) }); sock.on('close', () => { ready = null; sock = null }) }) }
  /// every light on every device to one colour (r, g, b 0..255)
  function paint(r, g, b) { if (!sock) return false; devs.forEach((d, i) => { if (!d.leds) return; const body = Buffer.alloc(6 + 4 * d.leds); body.writeUInt32LE(body.length, 0); body.writeUInt16LE(d.leds, 4); for (let k = 0; k < d.leds; k++) { body[6 + k * 4] = r; body[7 + k * 4] = g; body[8 + k * 4] = b } send(i, UPDATE, body) }); return true }
  /// light headers that report no lights (fans on ARGB headers) are given `n`, so colour reaches whatever is plugged in
  async function fill(n = 40) { for (let i = 0; i < devs.length; i++) { const d = devs[i]; let changed = false; d.zones.forEach((z, k) => { if (z.count === 0 && z.max > 0) { const b = Buffer.alloc(8); b.writeInt32LE(k, 0); b.writeInt32LE(Math.min(n, z.max), 4); send(i, RESIZE, b); changed = true } }); if (changed) { await new Promise(r => setTimeout(r, 300)); devs[i] = parse(await ask(i, DATA)); send(i, CUSTOM) } } return devs }
  return { connect, fill, paint, devices: () => devs, close: () => { sock?.destroy(); sock = null; ready = null } }
}
