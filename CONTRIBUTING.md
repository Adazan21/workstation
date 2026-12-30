# Contributing to Workstation

Thank you for helping. Every pull request is read in full and tested on a real PC before it is merged, so the more of the checking you have already done, the faster it goes in. The pull request form asks for all of this; this page explains why.

- **The form is checked automatically.** A check reads every pull request's description and comments on what is missing (an empty section, no performance numbers, an unfilled PC line). It runs again whenever you edit the description. It only reads the text; it never runs your code.
- **Using an AI coding agent?** Point it at [AGENTS.md](AGENTS.md), the same rules written for agents. Claude Code loads them by itself through `CLAUDE.md`. If the agent opens the pull request from the command line, have it fill in `.github/pull_request_template.md` as the description.

## The short version

1. **One feature or fix per pull request**, based on the latest `main`. If it depends on another of your pull requests, say which one at the top and set that branch as the base.
2. **Measure it.** Give before and after numbers for performance (below). "Feels faster" can't be merged; "processor 3.1% → 1.8%" can.
3. **Test it.** Add or update a test in `tests/`, run the tests your change touches, and paste the results.
4. **Show it.** Add screenshots of anything on screen, at 1920×1080 and 2560×1440.
5. **Say what you could not check.** "Not tested with Spotify, it isn't installed here" is very useful; a gap nobody mentions is not.

## Performance: hard numbers for every change

Workstation runs all day beside games and other work, so it must stay light. Every pull request that changes what runs (not just text or tests) needs **before and after** numbers, measured the same way on the same PC:

```
powershell -File tests\measure.ps1 -Label "before: home screen at rest" -Seconds 30
powershell -File tests\measure.ps1 -Label "after: home screen at rest" -Seconds 30
```

`measure.ps1` prints one line per run with each part's processor and graphics use and the chips' real watts. Please paste both lines whole. Measure:

- **At rest**, on the home screen with nothing happening, for every change.
- **Doing the thing you changed**: the music pill playing, game mode open, a panel being dragged, and so on.
- For a new helper program (`.exe`) or background loop: its own **processor time over 60 seconds** and its **memory (working set)**, compared with whatever it replaces.
- For anything that starts or opens: **how long it takes**, in milliseconds, best of 5.

Also give your PC so the numbers mean something: **processor, graphics card (AMD, NVIDIA or Intel), memory, screen resolution and scaling, and Windows version**.

A change that makes things slower can still be merged if the reason is good, but say so plainly with the numbers.

## Tests

- Tests live in `tests/` and run with plain `node tests\<name>.mjs` (PowerShell tests with `powershell -File`). Each prints `pass`/`FAIL` lines and ends with a count, or `all passed`.
- **Run on Node 20**, which is what Workstation is tested with. Node 20 needs two things a newer Node does by itself:
  - Tests that use `WebSocket` (the headless Edge page tests) restart themselves with `--experimental-websocket`. Copy the first lines of an existing page test such as `tests/connect-page-test.mjs`.
  - The screen's modules in `app/looks/` are plain `.js` files. To import one in a test, load a `.mjs` copy, as `tests/screens-test.mjs` does.
- Page tests use **headless Edge only**: muted (`--mute-audio`), signed out, never a visible window. Copy the setup from an existing page test.
- Tests work in a temporary folder of their own and remove it after. They never change the person's real data, settings or apps.
- Tests that only run with something real (an app installed, a GPU, a sign-in) should say so in their first line, and skip cleanly when it is missing.
- **Never run `tests/shop-test.mjs`** unless you are working on buying.

In the pull request, list each test you ran and its last line (`35 passed, 0 failed`). If a test fails for a reason unrelated to your change, say which and why you think so.

## Programs (.exe)

- **Don't rely on prebuilt binaries.** Every `.exe` is built from its source in `src/` by `build.cmd` (or another `build-*.cmd`), with the C# compiler that comes with Windows. Add your program's line to the right build file.
- You may include the built `.exe` so the branch runs as-is, but it is always rebuilt from source before merging. A change to a program's source without a matching build line can't be merged.
- `Workstation.exe` can't be replaced while it runs. It is built as `app\Workstation.new.exe` and goes in at the next start.

## Line endings and style

- **Keep each file's line endings as they are.** Some files use Windows line endings (CRLF), others Unix ones (LF). Changing a file's endings turns a small change into a whole-file conflict. Check with `git diff --stat`: if a small change shows hundreds of lines, the endings changed.
- Comments are plain English and explain *why*. British spelling.
- In one-line JavaScript, never put a `//` comment in the middle of a line (it hides the rest of the line): use `/* */`.
- Respect **Less motion** and **Lean** mode for anything that moves or draws.
- The assistant is called **Tiffany**, and her look is the home screen's ring of cubes.

## Safety and privacy

Please state these in the pull request if they apply. Anything here that is unclear holds the merge back until it is.

- **Network:** every new address the app contacts, and what is sent there. No telemetry or analytics.
- **What leaves the PC:** screenshots, text or files sent to Claude (Anthropic) or anyone else, and when.
- **Claude's tools:** any tools a Claude session you start is given. Keep them to the fewest that work.
- **Input:** no global keyboard or mouse hooks. Use `RegisterHotKey` for hotkeys.
- **Other programs:** what your change starts, closes, hides or presses in other apps. Never close or hide something you did not open, and always give a window back if Workstation stops half-way.
- **Nothing is bought, deleted, sent or published without the person saying yes.**

## Reporting bugs and test results

Use the issue forms. For a bug, the most useful things are the version you installed, your PC (as above), the steps, what you expected, what happened, and the logs from Workstation's `data` folder (`engine.log`, `screen.log`, `collector.log`). Test reports from real NVIDIA and Intel PCs are especially welcome.
