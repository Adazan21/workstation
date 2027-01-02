# Workstation's whole desktop against Windows' own: the benchmark

Measured 2026-12-30 in Windows Sandbox (Windows 11 build 26100, 12 processors, screen 2032x1111 at 100%, 6 GB), the same Sandbox for
both sides: **Windows** = Explorer as Windows has it; **ours** = the real Workstation screen as the whole desktop, installed as Setup
does, Explorer taken away. Kit: `tests\bench\` (`prepare.cmd windows|ours [times] [parts]`, then `start-when-free.ps1 windows|ours`).

## How it is measured

- Every part is pressed or clicked for real, **10 times**; median, with fastest-slowest in the raw files.
- **The eye** (`Bench.cs`): Windows.Graphics.Capture hands over every new picture of the screen with the moment it was drawn (pointer
  never in it); every 4th line is compared with the picture from just before the press, on its own thread: exact to the frame. (Desktop
  duplication isn't there on the Sandbox's remote screen; GDI reads take 30-60 ms each there, too rough.) Without Explorer Windows can't
  *start* a screen capture, so on our side the eye starts before Explorer is taken away, and keeps going (checked each run).
- Clock starts at the deciding input (key down; Win alone: key up, as both act on release; mouse down; last letter typed).
- **first**: screen first changes. **drawn**: 90% of the final change is there (the fairest "it's there").
- A still maximised stand-in app stands behind everything (our 3D scene rests behind a covering window, as on a real desktop; on the bare
  desktop it moves and nothing can be timed by eye). Comparing one picture costs 3-6 ms on the eye's thread.

## Times (median ms, first / drawn)

| Part | Ours | Windows | Who wins |
|---|---|---|---|
| Win key → launcher / Start | 76 / 130 at 4 GB, parked (74 / 229 before it, 1 Jan; 75 / 109 on 30 Dec at 6 GB) | 56 / 135 at 4 GB, Start pre-loaded (97 / 154 on 30 Dec) | **ours** drawn, Windows first (one frame) |
| Typing "poke" → results | 61 / 78 | 59 / 63 | tie (within a frame) |
| Enter → app window | 76 / 628 | 77 / 634 | tie (the app's own start) |
| Win+E → Files / File Explorer | 66 / 100 | 289 / 324 | **ours, 3x** |
| 2,000-file folder listed | 38 / 156 | 67 / 245 | **ours** |
| Search "report" in that folder | 53 / 162 | 76 / 1,731 | **ours, 10x** |
| Win+I → Settings | 68 / 100 (one clean run) | 466 / 466 | **ours** (before the fix ours showed nothing) |
| Settings → another page | 146 / 147 | pending | ? |
| Pinned app click → window | pending | 78 / 86 | ? |
| Running app's button → front | pending | pending | ? |
| Alt+Tab held → switcher | 61-73 / 74-85 at 4 GB (was 78 / 84; before 68-135 / 123-146; re-measured 1 Jan, below) | 64 / 95 (69 / 101 the day before) | **ours** drawn, Windows first (one frame) |
| Win+A → quick settings | **62 / 77** (was 77.5 / 108.5 the same morning; re-measured below) | 72 / 75 (three runs, 1 Jan) | **ours** first (by ~10 ms), tie drawn |
| Win+N → notifications / calendar | **62 / 123** (was 84 / 113 the same morning) | 75 / 140 (three runs, 1 Jan) | **ours** |
| Win+Shift+S → snip overlay | 106 / 184 | 1,194 / 1,376 | **ours, 7x** |
| Calculator | 77 / 202 | not in Windows Sandbox | - |

## Memory and processor at rest (private working set)

| | Ours | Windows |
|---|---|---|
| Total, covered (re-measured below) | **~245 MB** (230-254 over three runs: WebView2 156-175, node 24, core 20-22, Procs 14, Beat 10, Workstation 6-8) | **255 MB** with Search's own WebView2 (91), 164 without |
| Total, bare desktop | ~300 MB (260-311: the scene moves, nothing rests) | 248 MB |
| Total, first measure (30 Dec) | ~540 MB: counted Windows Search's own WebView2 (~150 MB, SearchHost's) as ours, and a Settings window left open | ~300 MB (explorer 141 after File Explorer had run) |
| Processor, covered | ~0.4% of one core | ~0.2% |
| Processor, bare desktop | ~2.3% (3D scene moving) | ~0.2% |

## Fixed here

- **Win+I** (`src/shell/Keys.cs`, `app/looks/shared/launcher.js`, `tests/sandbox/checks/keys.ps1`): it started Windows' Settings, which
  never shows without Explorer. Now it opens our own Windows settings window.

## Re-measured 31 Dec, 9:30-11:30 pm: the three that lost (speed helper, branch shell-fast)

Same Sandbox, same kit, parts `alt-tab quick-settings idle`, 10 presses each. "Before" is plain `shell` (00aa814, built the same way)
measured the same evening; Windows measured the same evening too. Both sides draw with no animation here (Windows' "Animation effects"
is off in the Sandbox, and the bar's page sees prefers-reduced-motion), so these are the calm paths.

| | Before (ours) | After (ours) | Windows | |
|---|---|---|---|---|
| Alt+Tab, first / drawn (ms) | 156 / 168 | **78 / 84** (pooled 18 presses; runs: 78/90, 78/78) | 64 / 95 | drawn: ours by ~11 ms; first: Windows by a frame |
| Win+A, first / drawn (ms) | 77 / 91 | 71-77 / 92-128 (five runs) | 66 / 79 | Windows |
| Memory at rest, covered (MB, private working set) | 332 | **230-254** (three runs) | 255 (164 without Search's WebView2) | ours, just |
| Memory at rest, bare desktop | 342 | 260-311 | 248 | Windows |
| Private bytes (commit), covered | 512 | 518-553 | 353 | Windows |

What changed:
- **Alt+Tab** (`SwitchLogic.cs`, `Switcher.cs`, `SwitcherView.cs`): waits 20 ms, not 90 (Windows' own is on screen at 64 ms, and a window
  shown at once takes ~45-50 ms to be seen here, so Windows shows it ~15 ms after the Tab; 30 ms lost by a frame). Its first picture is
  drawn into the hidden window at the Tab, so showing it is only a flip; an exact clock for the moment it shows (.NET's timers go by
  15.6 ms: it showed at 33 ms half the time); glass and tile plates kept between times; icons never seen come just after; the entrance
  is seen from its first frame (70% and springing the rest, tiles half there and filling in); Windows' own show/hide fade disabled on it.
  The core's log says how quick it was (`switcher: alt shown 22 ms after the key`).
- **Quick settings** (`quick.js`, `barwin.js`, `app.css`, `BarWindow.cs`, `Workstation.cs`): the bar's window takes the panel's shape the
  moment Win+A or Win+N comes (the host remembers where the panel stood) and again in the same task the page puts it in place (it used to
  wait for a frame callback); no blank first frame before the entrance; the bar window's panels drop a backdrop blur that had nothing to
  blur there (their glass is 98.5% solid) but cost every first frame.
- **Memory** (`Workstation.cs`, `Core.cs`, `SwitcherView.cs`): covered 10 s, the desktop page's WebView asks for Low memory; covered a
  minute, Workstation.exe, the desktop page's renderer (never the bar's), the browser's main process and the engine give their working
  sets back once; the core does the same 45 s after the last shortcut, after the switcher lets go of its screen-sized pictures (made
  lazily: Win+Tab's backdrop only when Win+Tab first opens).
- **The kit** (`bench-run.ps1`, `Bench.cs`, `prepare.cmd`): each WebView2 process is named with whose it is (Windows Search has its own on
  both sides: it was counted as ours), windows a part left open are closed before resting, Windows' animation state and the bar page's
  reduced motion are noted, the core's log is kept, and `BENCH_SKIP_APP_BUILD=1` builds only the core.

## Re-measured 1 Jan, 6:30-7:10 am: quick settings shown ready drawn (helper shell-qsfast)

Same Sandbox and kit (`quick-settings-drawn quick-settings notifications`, 10 presses each, calm paths: the bar's page sees
prefers-reduced-motion, Windows' animations off). **Before** = plain `shell` (6ebe23e) the same morning, one run; **after** = two runs
pooled (20 presses); **Windows** = three runs pooled (30 presses; 29 showed). Medians, ms (first / drawn):

| | Before (ours) | After (ours) | Windows | |
|---|---|---|---|---|
| Win+A → quick settings | 77.5 / 108.5 | **62.1 / 77.4** (runs: 61.4 / 61.8 and 69.9 / 109) | 72.2 / 75.1 (runs: 70.2, 73.1, 73.1 first) | **ours** first, tie drawn |
| the same, drawn by the page when the key comes (parking off) | - | 62.1 / 83.6 | | |
| Win+N → calendar | 84 / 112.9 | **62.3 / 123.4** | 75.2 / 140.2 | **ours** |
| A volume change heard by the core (real PC, tests/shell-hw-proof.mjs) | 10 ms | **0 ms** | 0.3 ms (Windows' own listener) | tie |

Where the time went, hop by hop (the same clock in the core, Workstation.exe and the bar's page; medians of the after runs' 21 Win+A;
`qs-trace.json` in each run's results):

| Hop | ms after the key went down |
|---|---|
| the core's keyboard hook → "keys" written to the pipe | 0.3 |
| off the pipe in Workstation.exe (passed on as it came, no JSON work now) | +0.35 |
| onto its window thread | +0.18 |
| the bar window's shape grows to take the panel (SetWindowRgn, SetWindowPos) | +1.4 → **2.0** |
| the page told (PostWebMessage) and hearing it | +0.2 |
| the page's own work (quick.js show) | +3.5-4 |
| the page's next frame starts / the one after | ~15 / ~30 |
| DWM, and the Sandbox's screen to the eye | the rest (~45-60 ms here, in steps of ~15.6 ms) |

So the hops between the key and the page were never the problem (about 2.5 ms in all). The time went in two places: (1) the page had to
draw the panel and the browser engine had to get that frame to the screen (one to two frames, ~15-30 ms); (2) the window only took the
panel's shape a frame late, because the page's "here is where it will stand" (`__barwin.now/remember`) had been lost in a merge (31 Dec,
d6c1cc0), so `BarWindow.Pregrow` never had a shape to take.

What changed:
- **Parked panel** (`quick.js`, `barwin.js`, `BarWindow.cs`, `Workstation.cs`, `quick.css`, `app.css`): while quick settings is closed, a copy
  of it (the twin, no buttons to press) stays drawn in its place on the bar's page, and the bar window's shape leaves that place out. Win+A
  then only has to put the place into the window's shape (the host, 2 ms after the key) and the panel is on the screen, drawn already: the
  page's frame is no longer on the way to the first pixel. In the same moment the page swaps in the real panel, drawn the same (a page check
  compares them pixel for pixel). With motion on, the twin waits in the first pose of the rise out of the key, so the springs carry on from
  the very frame that showed; with Less motion it waits as it will stand. It steps aside (hidden at once, its place back in the window's
  shape a few frames later, when it is surely gone) for anything else that needs its place: the calendar, a card, a label over the keys,
  the pointer on the keys under it, the bar moving, the screen changing; it comes back ~0.3 s after it is free again. The host never shows
  a part of it by mistake and never waits on the page.
- **No state fetch before the first frame**: the twin shows what the core last said; the fresh `quick.state` asked on opening only draws
  again if something changed.
- **Lost shape restored** (`barwin.js` now/remember): for Win+N and for quick settings when it isn't parked.
- **Hops** (`Keys.cs`, `Shell.cs`): Win+A/Win+N are told first, before anything else is looked at, and timed (`keys: quick told 0.3 ms after
  the key` in the core's log); Workstation.exe passes the line on as it came.
- **Volume events** (`Quick.cs`, `QuickSound.cs`): a volume or mute change uses the level and mute Windows hands over with it
  (AUDIO_VOLUME_NOTIFICATION_DATA), told from Windows' own thread with only those two changed in the last section; it used to read the
  whole sound section again (both devices, their names, both device lists).
- **The kit** (`bench-run.ps1`): `quick-settings-drawn` (parking switched off, for the page-drawn path) and `qs-trace.json` (every press hop
  by hop).

## Re-measured 1 Jan, 7:45-11 am: memory at rest and Alt+Tab (helper shell-lean)

Sandbox at **4 GB** (what the PC could spare), same kit, parts `start-open alt-tab alt-tap quick-settings idle` on every run, both sides,
so Windows' Start process is loaded as in any session. Three runs each, the same morning: **before** = plain `shell` (5afdbcc), **after** =
`shell-lean`, **Windows**. Rest is now measured once the Files index's first reading of the fresh drive is done (it was still crawling in
some earlier runs), and every helper of ours is counted: GameAsk, Sensors and Tunes were running and left out before (+31 MB in use, +40 MB
committed on "before").

| Memory at rest (MB: private working set / private bytes) | Before | After | Windows |
|---|---|---|---|
| Covered, runs | 324 / 606, 319 / 602, 320 / 603 | **235 / 513, 231 / 509, 229 / 512** | 291 / 406, 282 / 397, 256 / 354 |
| Bare desktop, runs | 339 / 609, 326 / 608, 330 / 611 | **250 / 530, 236 / 515, 232 / 517** | 289 / 406, 286 / 400, 256 / 353 |

Working set: **ours wins** now (bare 232-250 vs 256-289; before 326-339). Private bytes (committed): **Windows still wins** (515-530 vs
353-406; before 608-611). Without Windows' Start process loaded (a run with no Win key press, 1st Windows run of the morning): Windows 204 / 288.

Where ours goes, bare desktop, after (run 2): the desktop page's renderer 51 / 75 (its scene moving), the bar page's renderer 76 / 88, the
graphics process 51 / 89, the browser 8 / 40, storage and crash helpers 5 / 10; the engine (one Node.js now, the collector inside it) 14 / 76;
the core 17 / 78 (its .NET heap 18-25 MB, the rest native: switcher, quick settings, the index); Workstation.exe 4 / 19; Tunes 7 / 14;
Sensors 2 / 14; GameAsk 1 / 13. Gone at rest: Procs (14 / 21), Beat (10 / 12), the second Node.js (12 / 50), the browser's network process (6 / 11).

| Alt+Tab (ms) | Before (wait 80) | After (wait 45) | Windows |
|---|---|---|---|
| Whole screen, first / drawn (runs) | 68 / 123, 135 / 135, 124 / 146 | **61 / 85, 73 / 74, 62 / 83** | 70 / 95, 67 / 86, 63 / 110 |
| The switcher itself first seen (its own box, median) | 137-140 | **80-109** | 88-105 |
| Quick taps that showed it, Alt let go 30 / 45 / 60 / 75 ms after the Tab (of 24 each, three runs) | 0 / 0 / 0 / 0 | **0 / 1 / 8 / 13** | 4 / 8 / 18 / 18 |
| Quick settings Win+A, first / drawn | 74 / 77, 62 / 84, 68 / 83 | 62 / 77, 60 / 62, 61 / 85 | 78 / 78, 74 / 77, 69 / 71 |

The wait swept (after, two runs; box-first median and taps seen of 8 at 30/45/60/75 ms): 20: 76, 2/5/4/5; 30: 76-86, 0/2-3/3-6/5-6; 40: 80,
0/2/4/4; **45: 91, 0/0/2/6**; 50: 107, 0/0/0/4; 60: 119-120, 0/0-1/0-1/3-4; 80: 124-141, none. The switcher is seen 35-60 ms after it is
revealed here (three or four of the screen's frames), so no wait can be both seen by ~60 ms and never flash for a 75 ms tap. Windows
doesn't manage it either: it is seen at ~90 ms and shows on most quick taps. At 45 ours is seen as soon as Windows' is and flashes less.
Caveat: the eye misses some of our switcher's appearances (a held switcher seen in 2-7 of 10, before and after alike; Windows' 8-10 of 10),
so our tap counts are lower bounds; by the core's own clock a tap let go within 45 ms is never revealed at all, and one let go at 60-75 ms
is revealed for 15-30 ms and gone at once.

What changed:
- **Rest when nobody is at the PC** (`Workstation.cs`): the desktop page goes to Low memory and the tidy-up runs also on the bare desktop
  after a minute without a key or the mouse (it kept ~52 frames a second: the scene still moves); the engine's helpers (Node.js, Procs,
  Beat, Sensors, Tunes, GameAsk) give their working sets back too; the engine is told (`idle`) and the task list's Procs.exe stops until
  someone is back (`tasks.mjs`: it comes back by itself within 5 s).
- **One Node.js** (`engine.mjs`): the collector runs as a worker thread of the engine (the same lines in and out; it still runs on its own
  for tests), with a 4 MB young generation; the engine itself starts with `--max-semi-space-size=2`.
- **Beat only with the music app running** (`engine.mjs`, `tasks.mjs`): as the task list last saw it.
- **The browser's network part in its own process no more** (`NetworkServiceInProcess2`).
- **The core tidies again after the Files index reads a drive** (`Core.cs`, `FilesIndex.cs`): it was 48 MB in use just after its first crawl.
- **Alt+Tab** (`SwitchLogic.cs`, `SwitcherView.cs`): waits 45 ms (was 80); the windows' own pictures are armed at 1 of 255 with the window at
  the Tab (they came ~60 ms after the glass); let go within 150 ms of being revealed, it is gone at once with no leaving motion.
  `switcher.state` says what its window is doing; `switcher.set {wait}` sets the wait for the benchmark's sweep (never saved).
- **The kit**: `alt-tap`/`alt-sweep` (quick taps and the held switcher watched in the switcher's own box, faint changes counted), every helper
  counted, rest measured after the index's first reading, the pages' and the core's own memory noted, `start-when-free.ps1` makes the
  Sandbox from its own worktree at 4 GB.

Tried and taken out: letting the resting scene give back its canvas and shadow map (no memory seen saved here, and the bar page would have
had to make them again to draw).

## Re-measured 1 Jan, 11:20 am-1:40 pm: the Win-key launcher and committed memory (helper shell-lean2)

Sandbox at 4 GB, same kit, parts `start-open quick-settings idle` (Windows' Start pre-loaded on its side). **Before** = this morning's three
`shell-lean` runs (the same code as `shell` now) and one more of plain `shell` (c684ed8, `start-open idle`) at 11:20; **Windows** = this
morning's three runs at 4 GB (same parts and kit); **after** = three runs of `shell-lean2` (the launcher parked in all three; runs 2 and 3
also carried a frame-pulse experiment for the blink below, taken out again as it did not help). The kit now keeps a **frame strip** of one
more press (`strip-<side>-<part>-<ms>.png`, whole pictures) and a **trace** of every press (`trace.txt`: each picture's ms and pixels changed),
and the bar page's own hop-by-hop timing of the Win key (`ln-trace.json`).

| Win key -> launcher (median ms, first / drawn) | Runs | Median of runs |
|---|---|---|
| Before | 76.3 / 210.0, 73.5 / 147.8, 69.6 / 262.6, 75.2 / 247.6 | 74.4 / 228.8 |
| After | 76.9 / 129.6, 76.3 / 77.0, 68.5 / 140.0; final code (2 pm): **62.2 / 62.2** | 72.4 / 103.3 (final run alone 62.2 / 62.2) |
| Windows' Start | 53.3 / 152.6, 56.5 / 135.2, 63.5 / 127.5 | 56.5 / 135.2 |

**What regressed** (frame strips and traces, before): the launcher was drawn in two or three pieces. Quick settings' parked copy (qsfast,
1 Jan) keeps its place cut out of the bar window's shape, and that place lies under the right half of the launcher; so the launcher showed
with its right half missing (`strip-ours-start-open-0078.png`: cut straight down at x 852) until the copy had stepped aside (3 frames, then
a new shape). On top of that, in Windows Sandbox the bar window **blinks** a moment after it takes the keyboard: the whole window (bar
included) goes blank and stays blank until the page next draws something, often the search line's caret 500 ms later. Before, that put
"drawn" at 140-640 ms. It was there for quick settings too (its traces show it now), hidden by "drawn" taking the first full picture.

What changed:
- **The launcher is parked drawn ready** (`launcher.js`, `launcher.css`, `barwin.js`, `BarWindow.cs`, `Workstation.cs`), as quick settings is:
  a copy with nothing to press (pinned, recent, the first screenful of apps, nothing typed) waits where it opens, out of the window's shape;
  the Win key makes the host put that place into the shape (`Pregrow("launcher")`, ~5 ms after the key: `ln-trace.json`) and it is on the
  screen in one picture (`results-after-2/strip-ours-start-open-0109.png`); in the same moment the page swaps in the real launcher, drawn
  the same (page check: 1% of pixels differ, the caret). With motion the copy waits in the rise's first pose; the real one rises on from it.
  It steps aside for anything that needs its place; the pointer only sends it away at the keys under its foot (over the app where it
  waits, clicks go to the app). Its copy goes out of sight at once and is removed 0.7 s later (removing it in the same frame held one frame
  of the bar's slide for 71-79 ms in the page check).
- **Several panels can be parked** (`barwin.js`): each its own place; where two overlap (quick settings' and the launcher's do), the one put
  away last keeps it (`__barwin.used`), the other waits for the place without drawing copies for nothing (`free`). Either one opened while
  the other holds the place is drawn, and the whole of it is in the shape three frames later.
- **The Win key is told first** (`Keys.cs`): like Win+A, before anything else is looked at, and timed; the window also takes the launcher's
  shape before its page draws it when it isn't parked (`remember`, `now`).
- **The bar window doesn't redo its region for the same shape** (`BarWindow.cs`: the page's settling resend).
- **Memory: no 3D world on the bar's page** (`jarvis/look.js`, `app.js`): the bar's window never shows the film, yet it kept a WebGL
  context with a screen-sized picture (2032x1111 with depth), a 2048x2048 shadow map and the wall's art. Other looks: its canvas is shrunk
  to 1x1 once the film rests (its context is kept: a lost one makes the film start the page over).

| Committed memory at rest (MB, private bytes; working set in brackets) | Covered | Bare desktop |
|---|---|---|
| Before (this morning, three runs) | 513, 509, 512 (235, 231, 229) | 530, 515, 517 (250, 236, 232) |
| After, launcher parked only (run 1) | 517 (247) | 528 (252) |
| After, with no 3D world on the bar's page (run 2) | **502** (239) | **513** (246) |
| After, final code (the launcher's copy on a layer of its own) | 511 (242) | 530 (257) |
| Windows | 406, 397, 354 (291, 282, 256) | 406, 400, 353 (289, 286, 256) |

Where it went (run 2 vs run 1, private bytes): the bar page's renderer 93.5 -> 86.2, the graphics process 93.0 -> 87.2. The launcher's
parked copy costs ~7-8 MB in the bar page's renderer (run 1 vs before: 85.6 -> 93.5), so the net is ~-8 to -10 MB against before.

| Win+A -> quick settings (median ms) | Runs | |
|---|---|---|
| After | 72.5 / 72.5, 77.7 / 77.7, 73.8 / 76.1, final 75.7 / 77.7 (parked 9 of 10 presses each) | |
| This morning (shell-lean) | 62.2 / 77.4, 60.3 / 62.3, 61.1 / 84.7 | |
| Windows | 77.6 / 77.7, 73.5 / 77.1, 68.7 / 70.7 | |

Quick settings' first picture reads ~12 ms later than this morning's runs, though it was shown parked 9 of 10 times in each; the eye sees a
new picture only every ~31 ms here and the blink hits it too, so this may be noise. Worth a re-run.

Tried and taken out: a speck (one pixel changing every frame) and then a whole-window veil (1/500 opaque, fading by a hair) for a few frames
after the window changes shape or takes the keyboard, in case the blink was the browser drawing only changed parts into a picture Windows
had emptied. Neither stopped it (the speck made it blink with every frame); the cause is still open.

## Still losing

- **Win key, first picture**: 62-77 ms over four runs (median 72; the final code's run 62) vs Windows' Start 53-64 (median 56): about one
  of the eye's 31 ms steps, sometimes level. Drawn now wins (median 103 vs 135; the final run 62). The
  launcher is revealed 5 ms after the key; what is left is Windows showing a window's new region, and the blink.
- **The bar window blinks in Sandbox** after it takes the keyboard (launcher and quick settings): blank for 30-500 ms, back at the page's
  next drawing. Not yet known whether a real PC does it too (check on the PC: open the launcher, watch the bar).
- **Memory, committed**: 511-530 MB with the final code (502-513 before the launcher's copy got a layer of its own) vs Windows' 353-406,
  i.e. no real change from this morning's 509-530 (1 Jan, shell-lean2). Untouched yet: the core's native heap (~75 MB committed, 15 MB
  .NET), the engine (~75), the graphics process (~87) and both renderers (~86 and ~69). A full-screen canvas the bar page kept is gone.

- **Memory, committed (private bytes)**: 515-530 MB vs Windows' 353-406 at rest (working set is ours now: 232-250 vs 256-289). Most is the
  two browser renderers and the graphics process (~300), the core (78) and the engine (76). (1 Jan, shell-lean)
- **Alt+Tab quick taps**: let go 45-75 ms after the Tab, the switcher can show for a frame (as Windows' own does, more often). (1 Jan)

- **Alt+Tab first frame**: one frame behind Windows (78 vs 64) because of the 20 ms wait that keeps a quick tap from flashing it; drawn
  is ahead. `SwitchMachine.DELAY` 10 would tie the first frame (tap protection then only below 10 ms).
- **Quick settings, drawn**: a tie (77 vs 75, within one picture of the eye, which comes every ~15.6 ms here). The panel itself is on the
  screen in one go at the first change now; what lands later is the stand-in app's title bar going grey when the bar's window takes the
  keyboard (about 10,000 of the 47,000 sampled pixels that change). Taking the keyboard the moment the key comes (in the host, before the
  page) was tried: it blocked Workstation.exe's thread for ~17 ms (SetForegroundWindow, AttachThreadInput) and made Win+N later (76 ms
  first), without moving "drawn"; taken out again.
- **Memory**: ~at parity covered, behind on the bare desktop (the scene moving keeps its renderer busy) and in commit (trimming gives
  working sets back, not what is committed). The bar's renderer (~55-70 MB) and the graphics process (~50 MB) are left alone: the bar
  must answer at once.
- **The core at rest**: 16-25% of one core in these runs (before and after alike): the Files index's first crawl of a fresh Sandbox.

## Left to run

Windows with the stand-in behind (+ Settings page, running-app button, hover thumbnail); ours: Win+I x10, pinned/running clicks. The
memory re-measure ran only three parts on each side: a full run on both sides (File Explorer raises explorer's share a lot) would be fairer.
