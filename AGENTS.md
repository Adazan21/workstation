# Instructions for AI coding agents

You are working on Workstation, a Windows 3D desktop with an assistant called Tiffany. A person reviews and tests every pull request on a real PC. These rules are required, and an automatic check enforces the pull-request ones. The full reasons are in `CONTRIBUTING.md`.

## Before you open a pull request

1. **Use the form.** The pull request description must be `.github/pull_request_template.md` with every section filled in. If you open it from the command line, start from that file (for example `gh pr create --body-file` with a filled-in copy). A description you write yourself is not enough, and the check will fail.
2. **Measure performance, before and after**, on the same PC, whenever you change anything that runs (not only text or tests). Paste both lines whole:
   ```
   powershell -File tests\measure.ps1 -Label "before: home screen at rest" -Seconds 30
   powershell -File tests\measure.ps1 -Label "after: home screen at rest" -Seconds 30
   ```
   Do the same while using what you changed. For a new helper program or loop, also give its processor time over 60 s and its memory against what it replaces. Give the PC: processor, graphics card, memory, screen resolution and scaling, Windows version. Never estimate or invent numbers: if you could not measure, say so and why.
3. **Test.** Add or update a test in `tests/`, run every test your change touches with `node tests\<name>.mjs` on **Node 20**, and list each one with its last line (`35 passed, 0 failed`). Say plainly what you could not test.
4. **One feature per pull request**, based on the latest `main`. If it depends on another of your pull requests, say so at the top and use that branch as the base.

## While you work

- **Programs:** every `.exe` is built from `src/` by `build.cmd` or a `build-*.cmd` file, using Windows' own C# compiler. Add a build line for any new program. Prebuilt binaries are always rebuilt before merging.
- **Line endings:** keep each file's endings exactly as they are (some files are CRLF, some LF). Check that `git diff --stat` shows only the lines you meant to change.
- **Tests on Node 20:** page tests restart themselves with `--experimental-websocket` (copy the opening lines of `tests/connect-page-test.mjs`). Import the screen's plain `.js` modules through a `.mjs` copy, as `tests/screens-test.mjs` does. Page tests use headless Edge only: muted, signed out, never a visible window. Tests work in their own temporary folder and never touch real data.
- **Never run `tests/shop-test.mjs`.**
- **Style:** plain-English comments that say why. British spelling. In one-line JavaScript use `/* */`, never a `//` comment mid-line. Respect the Less motion and Lean settings. The assistant is Tiffany, and her look is the ring of cubes.

## Safety and privacy (state each in the pull request)

- Every new network address, and what is sent there. No telemetry.
- Anything that leaves the PC (screenshots, text, files), where it goes and when.
- The tools given to any Claude session the app starts: as few as work.
- No global keyboard or mouse hooks (use `RegisterHotKey`).
- What your change starts, closes, hides or presses in other apps. Never close or hide what you did not open, and give windows back if Workstation stops half-way.
- Nothing is bought, deleted, sent or published without the person saying yes.
