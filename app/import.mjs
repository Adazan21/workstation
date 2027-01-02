// AutoPlay's "Import photos" (the whole-desktop edition's quick.js asks it when a drive with pictures is plugged in): copies the
// pictures and videos on that drive into your Pictures folder, in a folder of their own ("From <drive> <date>"). It only ever copies:
// the drive itself is never changed, nothing already in Pictures is written over (a second file of the same name gets " (2)"), a file
// that is already there with the same size is left out, and Windows' own folders on the drive are skipped.
//   page -> engine:  {t: 'drive.import', root, name}          root: the drive ("E:\") or a folder on it; name: what to call it
//   engine -> page:  {t: 'drive.import', root, state: 'copying', done, total}   now and then while it copies
//                    {t: 'drive.import', root, state: 'done', copied, skipped, total, to}   to: the new folder in Pictures
//                    {t: 'drive.import', root, state: 'failed', why}             in plain words
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const KEEP = /\.(jpe?g|png|heic|heif|gif|bmp|webp|tiff?|raw|cr2|cr3|nef|arw|dng|orf|rw2|mp4|mov|m4v|avi|mkv|mts|m2ts|3gp|wmv)$/i
const SKIP = /^(\$recycle\.bin|system volume information|recycler|windows|program files.*|programdata|\$.*|\..*)$/i
const MOST = 20000, DEEP = 8

export function importer({ say }) {
  const busy = new Set()
  const day = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}` }
  const safe = s => String(s ?? '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)
  // every picture and video under the root, Windows' own folders left out, at most MOST of them and DEEP folders down
  function find(root) {
    const out = [], todo = [[root, 0]]
    while (todo.length && out.length < MOST) {
      const [dir, depth] = todo.pop(); let list = []
      try { list = fs.readdirSync(dir, { withFileTypes: true }) } catch { continue }
      for (const f of list) {
        if (f.isDirectory()) { if (depth < DEEP && !SKIP.test(f.name)) todo.push([path.join(dir, f.name), depth + 1]) }
        else if (f.isFile() && KEEP.test(f.name)) out.push(path.join(dir, f.name))
        if (out.length >= MOST) break
      }
    }
    return out
  }
  // a name not taken yet in the folder; null when the very same file (same name and size, or a numbered copy of that size) is there
  function spot(to, file, size) {
    const ext = path.extname(file), stem = path.basename(file, ext)
    for (let n = 1; n < 1000; n++) {
      const p = path.join(to, n === 1 ? stem + ext : `${stem} (${n})${ext}`)
      let st = null; try { st = fs.statSync(p) } catch {}
      if (!st) return p
      if (st.size === size) return null /* copied before (by this name or with its number) */
    }
    return null
  }
  async function run({ root, name }) {
    root = String(root ?? ''); const tell = o => say({ t: 'drive.import', root, ...o })
    let ok = false; try { ok = path.isAbsolute(root) && fs.statSync(root).isDirectory() } catch {}
    if (!ok) return tell({ state: 'failed', why: 'That drive is not there any more.' })
    if (busy.has(root)) return
    busy.add(root)
    try {
      const files = find(root), total = files.length
      if (!total) return tell({ state: 'done', copied: 0, skipped: 0, total: 0, to: null })
      const pics = path.join(os.homedir(), 'Pictures'), to = path.join(pics, `From ${safe(name) || safe(root) || 'a drive'} ${day()}`)
      fs.mkdirSync(to, { recursive: true })
      let copied = 0, skipped = 0, last = 0, err = null
      for (const f of files) {
        let size = -1; try { size = fs.statSync(f).size } catch { skipped++; continue }
        const p = spot(to, f, size)
        if (!p) { skipped++; continue }
        try { await fs.promises.copyFile(f, p, fs.constants.COPYFILE_EXCL); copied++ }
        catch (e) { if (e.code === 'ENOSPC') { err = 'Your PC ran out of space.'; break } if (e.code === 'ENOENT' && !fs.existsSync(root)) { err = 'The drive was taken out.'; break } skipped++ }
        if (Date.now() - last > 400) { last = Date.now(); tell({ state: 'copying', done: copied + skipped, total }) }
      }
      if (err) return tell({ state: 'failed', why: err + (copied ? ` ${copied} were copied first, into ${to}.` : ''), to: copied ? to : null, copied })
      tell({ state: 'done', copied, skipped, total, to })
    } catch (e) { tell({ state: 'failed', why: 'The photos could not be copied: ' + (e.message ?? e) }) }
    finally { busy.delete(root) }
  }
  return { act: { 'drive.import': m => { run(m ?? {}).catch(() => {}) } } }
}
