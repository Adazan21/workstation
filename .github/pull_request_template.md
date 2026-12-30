<!-- Thank you! Please fill in every section; "not tested" is a fine answer as long as it is said. See CONTRIBUTING.md. -->

## What it does
<!-- One or two sentences, in plain English. Depends on another pull request? Name it here and set it as the base branch. -->

## Why

## Performance: before and after
<!-- Same PC, same way, both lines pasted whole from: powershell -File tests\measure.ps1 -Label "..." -Seconds 30 -->
**At rest (home screen):**
```
before:
after:
```
**Doing what changed:**
```
before:
after:
```
<!-- New helper program or loop: processor time over 60 s and memory, against what it replaces. Something that opens: ms, best of 5. -->

**PC:** processor · graphics card · memory · screen resolution and scaling · Windows version

## Tests
<!-- Each test you ran and its last line, e.g. `node tests\spot-test.mjs` → spot-test: all passed. Tested on Node 20? -->
- [ ] New or updated test in `tests/` for this change
-

## Checked by hand
<!-- What you tried on a real PC, with which app versions. -->

## Not checked
<!-- What you could not try, and why (app not installed, no NVIDIA card, ...). -->

## Screenshots
<!-- Anything on screen, at 1920×1080 and 2560×1440. Before and after if it changed. -->

## Safety and privacy
- [ ] No new network addresses, or they are listed here with what is sent:
- [ ] Nothing new leaves the PC, or it is described here:
- [ ] No global keyboard or mouse hooks
- [ ] Any `.exe` is built from `src/` by a build file (prebuilt ones are rebuilt before merging)
- [ ] Line endings unchanged (`git diff --stat` shows only the lines I changed)
- [ ] Less motion and Lean mode respected
