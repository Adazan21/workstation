// Files search, measured on this PC against Windows' own search (read only). A test copy of the shell core builds our index of every
// fixed drive (reading names only, at background priority), keeps it in a temp folder (never data\), then the same names are searched
// with ours and with Windows Search (its SystemIndex, through the Search.CollatorDSO provider Explorer's search box uses). The temp index
// is removed at the end and the test core stopped: no indexer is left running. Nothing on the PC is changed.
//   WS_SHELL_TEST_ID=bench node tests/shell-search-bench.mjs [--quick]   (--quick: only the drive this repository is on)
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import net from 'node:net'; import readline from 'node:readline'
const root = path.resolve(import.meta.dirname, '..'), exe = path.join(root, 'app', 'WorkstationShell.exe'), TID = process.env.WS_SHELL_TEST_ID || 'bench'
const store = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'wsfiles-index-'))), quick = process.argv.includes('--quick')
const out = [], log = s => { console.log(s); out.push(s) }, sleep = ms => new Promise(r => setTimeout(r, ms))
let core, sock
async function start() {
  core = spawn(exe, ['--test'], { windowsHide: true, env: { ...process.env, WS_SHELL_TEST_ID: TID } })
  await new Promise(r => { const t = setTimeout(r, 8000); readline.createInterface({ input: core.stdout }).on('line', l => { if (l.includes('"ev":"ready"')) { clearTimeout(t); r() } }) })
  sock = net.connect('\\\\.\\pipe\\workstation-shell-test' + TID); await new Promise((r, j) => { sock.once('connect', r); sock.once('error', j) })
  readline.createInterface({ input: sock }).on('line', l => { let m; try { m = JSON.parse(l) } catch { return } if (m.ev) { for (const f of ears) f(m) } else waits.get(m.id)?.(m) })
}
const waits = new Map(), ears = new Set(); let id = 0
const ask = (q, ms = 60000) => new Promise(r => { const n = ++id; const t = setTimeout(() => r({ ok: false, error: 'no answer' }), ms); waits.set(n, m => { clearTimeout(t); r(m) }); sock.write(JSON.stringify({ id: n, ...q }) + '\n') })
async function stopCore() { try { await ask({ do: 'files.index.stop' }, 5000) } catch { } try { sock.end() } catch { } try { core.kill() } catch { } await sleep(500) }
const mb = b => (b / 1048576).toFixed(1) + ' MB'
try {
  await start()
  const roots = quick ? [path.parse(root).root] : ['fixed']
  const t0 = Date.now(); let st = (await ask({ do: 'files.index', roots, store })).data
  log(`index: building ${JSON.stringify(st?.roots)} (background priority)`)
  for (;;) { await sleep(2000); st = (await ask({ do: 'files.index.status' })).data; if (st && !st.building && st.drives?.length === st.roots?.length) break; process.stdout.write(`  … ${st?.buildingRoot ?? ''} ${st?.buildingCount ?? 0} entries\r`); if (Date.now() - t0 > 40 * 60000) break }
  const wall = Date.now() - t0
  log(`index built in ${(wall / 1000).toFixed(1)} s: ${st.files.toLocaleString()} files, ${st.folders.toLocaleString()} folders, ${mb(st.bytes)} in memory`)
  for (const d of st.drives) log(`  ${d.root}  ${d.entries.toLocaleString()} entries  read in ${(d.ms / 1000).toFixed(1)} s  memory ${mb(d.bytes)}  on disk ${mb(d.disk)}`)
  // the names to look for: some from this PC (read from the index itself), a few typed loosely
  const words = ['report', 'invoice', 'readme', 'package.json', 'workstation', 'screenshot', 'notepad.exe', 'fileswin', 'resume', 'tax', 'prj rep', 'wrkstation', 'kind:pictures date:week', 'ext:pdf', 'size:>1GB', 'the pdf i downloaded last month']
  log('\nquery                              ours (core ms / round trip ms, matches)     Windows Search (ms, matches)')
  const ws = q => { const r = spawnSync('powershell', ['-NoProfile', '-Command', `$t=[Diagnostics.Stopwatch]::StartNew(); try { $c=New-Object -ComObject ADODB.Connection; $c.Open("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';"); $r=$c.Execute("SELECT TOP 500 System.ItemPathDisplay FROM SystemIndex WHERE System.FileName LIKE '%${q.replace(/'/g, "''")}%'"); $n=0; while(-not $r.EOF){$n++; $r.MoveNext()}; $t.Stop(); "$($t.ElapsedMilliseconds) $n" } catch { "-1 0" }`], { encoding: 'utf8', windowsHide: true }); return (r.stdout || '-1 0').trim().split(/\s+/).map(Number) }
  const rows = []
  for (const q of words) {
    await ask({ do: 'files.search', q, max: 50 }); /* warm */ const times = []; let last
    for (let i = 0; i < 5; i++) { const a = Date.now(); last = await ask({ do: 'files.search', q, max: 50 }); times.push([last.data?.ms ?? -1, Date.now() - a]) }
    times.sort((a, b) => a[0] - b[0]); const [cms, rt] = times[2]
    const plainName = /:|\s/.test(q) ? null : q, [wms, wn] = plainName ? ws(plainName) : [null, null]
    rows.push({ q, cms, rt, n: last.data?.total, top: last.data?.items?.[0]?.path, wms, wn })
    log(`${q.padEnd(34)} ${String(cms).padStart(4)} / ${String(rt).padStart(4)} ms  ${String(last.data?.total ?? '?').padStart(8)}      ${wms == null ? '(no equivalent)' : wms < 0 ? '(Windows Search not answering)' : String(wms).padStart(5) + ' ms ' + String(wn).padStart(5)}`)
    if (last.data?.items?.[0]) log(`    top: ${last.data.items[0].path}`)
  }
  // the next start: the saved index read back
  await stopCore(); await start(); const l0 = Date.now(); await ask({ do: 'files.index', roots, store })
  for (;;) { await sleep(100); const s = (await ask({ do: 'files.index.status' })).data; if (s?.ready && s.drives?.length === s.roots?.length) { log(`\nnext start: the saved index is ready in ${Date.now() - l0} ms (read from disk in ${s.loadMs} ms)`); break } if (Date.now() - l0 > 60000) break }
  const a = Date.now(); const r = await ask({ do: 'files.search', q: 'readme', max: 50 }); log(`first search after that start: ${r.data?.ms} ms in the core, ${Date.now() - a} ms round trip`)
  // a folder of 2,000 files, listed by ours and by the Shell's own folder reader (Shell.Application, what Explorer's window uses), in a temp folder
  const big = path.join(store, 'listing'); fs.mkdirSync(big); for (let i = 0; i < 2000; i++) fs.writeFileSync(path.join(big, `file ${String(i).padStart(4, '0')}.txt`), 'x')
  const ours = []; for (let i = 0; i < 5; i++) { const a = Date.now(); const r = await ask({ do: 'files.list', path: big }); ours.push(Date.now() - a); if (r.data?.items?.length !== 2000) log('listing: ours gave ' + r.data?.items?.length) }
  const shellList = spawnSync('powershell', ['-NoProfile', '-Command', `$s=New-Object -ComObject Shell.Application; $t=@(); for($i=0;$i -lt 5;$i++){ $w=[Diagnostics.Stopwatch]::StartNew(); $f=$s.NameSpace('${big.replace(/'/g, "''")}'); $n=0; foreach($it in $f.Items()){ $null=$it.Name; $null=$it.Size; $null=$it.ModifyDate; $null=$it.Type; $n++ }; $w.Stop(); $t+=$w.ElapsedMilliseconds }; ($t | Sort-Object)[2]; $n`], { encoding: 'utf8', windowsHide: true }).stdout.trim().split(/\s+/).map(Number)
  ours.sort((a, b) => a - b); log(`\nlisting 2,000 files with name, size, date and kind: ours ${ours[2]} ms (round trip), the Shell's own reader ${shellList[0]} ms (${shellList[1]} items)`)
  fs.mkdirSync(path.join(root, 'shots'), { recursive: true }); fs.writeFileSync(path.join(root, 'shots', 'search-bench.json'), JSON.stringify({ st, rows, wall, listing: { ours: ours[2], shell: shellList[0] } }, null, 1))
} catch (e) { log('bench failed: ' + e.stack) }
finally { await stopCore(); try { fs.rmSync(store, { recursive: true, force: true }) } catch { } log('temp index removed: ' + !fs.existsSync(store)) }
process.exit(0)
