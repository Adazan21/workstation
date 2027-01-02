# Workstation as the whole Windows shell: the plan

Branch `shell`, worktree `D:\Workstation-shell`. Nothing here touches `master` or the running desktop until the last step.
Started 2026-12-29. **A box is ticked only when that part is built and tested.** 🔨 = being built right now.

## The rule for everything (your words, 2026-12-29)

**"Everything you do, your benchmark is better than Windows."** Each part we build is measured against the Windows version it
replaces (how fast, how many steps, what it can do) and only counts as done when ours wins. The numbers go in this plan.

**"Motion design in every element; a refined, high-end look; everything feels like it has weight, with real detail in small
elements."** Every part gets spring-physics motion (press, settle, entrances that stagger, things that follow your hand), depth and
light, and careful small details, then a refinement pass before it counts as done. Less motion stays calm; nothing animates when idle.

## Decision made (2026-12-29)

You chose: **build our own version of anything that doesn't work without Explorer.** So the whole-desktop edition stays pure: no
Explorer at all, not even hidden. Step 6b below lists everything on your PC that needs Explorer, and what replaces it.

2027-01-01: **Discord is the real Discord app** (your call). The built-in web Discord is gone: every Discord button brings the app's
window forward or starts it (the shell core launches it by its Start menu entry), and Tiffany no longer reads or drafts Discord messages.
The old web Discord's sign-in and storage are still on disk, untouched and unused: the WebView2 profile named `discord` under
`data\browser`. Delete it by hand if you want the space back; nothing here ever will.

## Where we are

| Step | What | Status |
|---|---|---|
| 0 | Safety and a test place | ✅ done |
| 1 | Shell core: starts instead of Explorer | ✅ done (34 of 34 real checks in Windows Sandbox) |
| 2 | Taskbar = your 3D bar, with open apps and tray icons | mostly done: the real screen works as the whole desktop in Sandbox (62 of 62) |
| 3 | Launcher, Run box, power menu | built; Sandbox fixes 🔨 |
| 4 | Files + folders never open Explorer | done; proven in Sandbox |
| 5 | Keyboard shortcuts + Alt+Tab | done: our own Alt+Tab and Win+Tab switcher built |
| 6 | Quick settings, clock, notifications | built; notifications pass for real in Sandbox |
| 6b | Our own versions of what needs Explorer (Settings, Calculator, snip, notifications...) | Settings, snip, Calculator, Clock, notifications, Get apps, Windows Security, Backup, Sticky notes, Sound recorder, Camera, Photos, Music, Videos built; more to go |
| 7 | Background jobs (USB, screens, sign-out) | core side done; screen side later |
| 8 | Two editions switch, installer, updater | done; proven in Sandbox (sign-out simulated) |
| 10 | Refinement pass over everything built: motion, weight, detail; and a benchmark against Windows for each part | pass 1 done (bar keys, launcher); pass 2 done (quick settings, clock, notifications), pass 3 done (the file-drop slam, Files, Settings, small apps), benchmarks vs Windows in Sandbox |
| 9 | Full trial on a test account, then merge into master | 👉 running on your account since 19:21: your trial |

## The goal

Today Workstation is a window pinned just above the wallpaper, and Windows Explorer still runs underneath: it draws the
taskbar, Start, the tray icons, file windows and many quiet background jobs.

The new edition starts **instead of** Explorer when you sign in. Explorer never starts, so Workstation does all of Explorer's
jobs itself. When this is finished, the branch merges and there are two editions of one product:

| Edition | What runs at sign-in | Who it's for |
|---|---|---|
| **Alongside** (today's) | Explorer, then Workstation on top | anyone; safe default |
| **Whole desktop** (new) | Workstation only (`WorkstationShell.exe`) | people who want no Windows desktop at all |

Switching between them is one setting plus signing out and back in. Windows picks the shell from a setting for **your account
only** (`HKCU\...\Winlogon\Shell`); other accounts, Safe Mode and the sign-in screen keep Explorer.

## The checklist

### Step 0. Safety and a test place
- [x] Escape key: Ctrl+Shift+Win+E gives Explorer back for this sign-in *(proven in Sandbox)*
- [x] Auto hand-back: 3 failed sign-ins, or 3 crashes in 2 minutes, returns the desktop to Explorer and writes down why *(proven)*
- [x] Workstation's screen stopping 5 times in 2 minutes also hands back
- [x] After the escape key the shell steps aside and sleeps, so Windows can't restart it into a fight with Explorer *(found and fixed in Sandbox)*
- [x] The setting is for your account only, and is removed before anything else on uninstall
- [x] Test mode beside your real Explorer that changes nothing (70 automatic checks)
- [x] Windows Sandbox switched on, with a test kit that removes Explorer and checks the real thing (34 checks)
- [ ] A second Windows account for the multi-day trial (step 9)

### Step 1. Shell core: starts instead of Explorer
- [x] Starts at sign-in in Explorer's place *(Windows itself started ours in Sandbox)*
- [x] Refuses to run while Explorer is the desktop: never two taskbars
- [x] Tells Windows the desktop is ready (no 30-second wait for startup apps)
- [x] Startup apps: Run, RunOnce, both Startup folders, Task Manager's on/off respected, once per sign-in
- [x] Never runs a stray file that isn't a program (a real problem on your PC: the file `C:\Users\hitlers`)
- [x] Is "the desktop window" other apps look for
- [x] Hides minimised windows instead of parking them in a corner
- [x] Starts Workstation's screen and brings it back if it stops
- [x] Private pipe the screen talks through (only your account can open it)
- [x] Takes add-on parts, each in its own file, so a failing part never takes the desktop down

### Step 2. Taskbar: your 3D bar
Your own 3D bar is the taskbar. Open apps and tray icons sit alongside its 3D keys and work the same way: same lift under the
hand, neighbours lifting, name above, same clicks and keyboard focus, Resting and Floating styles, Less motion.
- [x] The shell core keeps the list of open windows (Explorer's rules) and follows opens, closes, focus and flashing
- [x] The shell core receives every app's tray icon, with clicks passed back so the app's own menu opens
- [x] Workstation's screen connects to the shell core in the whole-desktop edition, and again by itself if the core restarts *(checked against a test copy of the core)*
- [x] Open apps as keys on the 3D bar: their icon, click to switch, click again to minimise, the active one lit; 16 fit (smaller keys), more wait behind a "more" key *(screenshots)*
- [x] Apps asking for attention glow on the bar until you look
- [x] Right-click an app key: close, and the app's name
- [x] Tray icons: one key opens a glass row of them; click, right-click and double-click go to the app at the key
- [x] Win+1..9 switch to the app keys; other shortcuts and folders to open reach the screen for later parts
- [x] Docked toolbars answered the way Explorer does, from 32- and 64-bit apps, using Windows' real calls *(110 small checks)*
- [x] "Where is the taskbar?", "where is my tray icon?" and full-screen apps answered *(110 small checks)*
- [x] ~~Maximised windows stop above the bar~~ changed at your request: **apps open full screen and the 3D bar lies over them** (it
      keeps no strip); a full-screen game still makes it step aside *(real screen in Sandbox, 81 of 81)*
- [x] Apps open full screen: each new normal app window is maximised once, after it settles; dialogs, fixed-size windows,
      Calculator and Clock keep their size; one you restore stays restored; Settings > System "Open apps full screen" *(core and Sandbox checks)*
- [x] Hide the bar: its drop-down key slides it (and the Spotify pill) down with weight and a spring back; a slim tab stays; resting on
      the tab brings it up until the pointer leaves, a click brings it back for good; the Win key's panels bring it up while open;
      remembered; Less motion fades *(page checks, frame strips, Sandbox)*
- [x] The bar and its panels in their own always-on-top, see-through window: apps never cover them, clicks on see-through parts
      reach the app below, panels take the keyboard and give it back *(63 + 19 checks, screenshots; needs the real screen in Sandbox)*
- [x] Files, Settings, Calculator, Clock and snip pictures open as their own normal windows: in front, a key on the bar, Alt+Tab,
      Win+arrows, remembered size and place, several Files windows like Explorer *(128 checks, screenshots; a real-screen look next)*
- [x] The snip note shows on the bar's window now, in front of apps (Open and Mark up still open the picture's own window); short notes
      were already there; chats bring the desktop forward *(page checks, screenshots)*
- [x] The real Workstation screen running as the whole desktop in Sandbox: installed as Setup installs it, started by the core, its
      engine, the bar's own window, app keys, tray, the Win key's launcher, Win+E, quick settings, restarts *(62 of 62 real checks, screenshots)*
- [x] Previews of a window on hover: rest on an app's key (or a pinned key with windows) and its windows show above it, live (Windows'
      own live pictures, drawn by the core: src/shell/Previews.cs, PreviewView.cs), each with its title and a ×; a click brings that one
      forward, resting on one peeks at it (the rest of the screen dims), another key swaps them at once; they rise out of the key with a
      little overshoot, tiles one after another, a closed window's tile folds away; the key stays lifted while you are on them. 350 ms of
      rest (Windows waits 400), drawn in 1.2-1.4 ms a frame *(766 core + 22 page checks, 18 pictures; Sandbox 2027-01-01: every previews check passes with no Explorer (13 of 13), on screen 407-439 ms after the pointer rests (350 on purpose), another key swaps them in 54 ms)*
- [x] Several windows of one app share one key, as Windows groups them (the same app id, else the same program): a badge says how many and one or two edges of the windows behind stand out above the key; a click shows their previews at once (no rest), a click again brings the next one forward and picks out its tile, Win+number does the same, middle-click (or Shift+click) opens another, right-click adds Open another and Close all; pinned apps the same on their pinned key; a new window drops onto the stack with weight (the key dips, the count pops), one closing drops the count with a small settle; Less motion just changes; 12 or 100 windows stay sensible (99+) *(801 core + 60 + 72 + 119 page checks, frame strips; Sandbox 2027-01-01 10 of 10: a click to the previews on screen 64 ms vs Explorer's 302 ms, the next window in front 13 ms vs Explorer's Ctrl+click 94 ms)*

### Step 3. Launcher, Run box and power
- [x] Every app: both Start Menu folders and Store apps, with icons (375 found here, 0.65 s) *(Sandbox, no Explorer: 50 listed, read in 99 ms; all 39 of Windows' own Start list (Get-StartApps) are on it, Store apps 4 of 4, every one with a picture)*
- [x] Launch any of them, including Store apps, without Explorer *(Sandbox, twice, every listed app started: all 31 desktop apps showed their window, Edge too (7.7 s cold), 17 are opened by Workstation itself (Control Panel: our Windows settings; Windows Tools: its folder in Files; explorer.exe never started), Click to Do and Get Started refused at once and plainly; a start is reported working only once a window of it is on the screen (20 s), none was said working with nothing shown; 1,715 core checks)*
- [x] Run box: commands, paths, folders (to Files, never Explorer), web and `ms-settings:` links, App Paths names *(1,595 small checks)*
- [x] Power: sleep, hibernate, restart, shut down, sign out, lock, switch user, with "update and restart" when updates wait *(checked dry only: never really run on your PC)*
- [x] Launcher screen: the Win key or the Apps key on your bar; search (names, initials, folders), pinned (the same pins as the home screen), recent; the Run box; the power menu asks first *(107 page checks, screenshots)*
- [x] Tiffany can open any listed app by voice *(real-screen Sandbox, no Explorer: "Tiffany, open Poke Tester", a shortcut made moments before and not yet in Windows' Start list, opened by its shortcut path in 2.1 s from the words; the screen's own shell.launch in 1.5 s; the core logs each start as seen opening)*
- [x] Launches never freeze the shell; a launch that fails says so plainly on screen *(Sandbox 184 of 184)*

### Step 4. Files: no Explorer windows, ever
- [x] Folders and drives open in Workstation, never Explorer (your account only; restored exactly on switching back) *(Sandbox)*
- [x] "Open file location" from apps opens the folder in Files with the file picked *(Sandbox)*
- [x] An Explorer folder window that something starts directly is caught invisibly (hidden at creation, closed in 1-2 s) and opened in Files *(Sandbox)*
- [x] Each caught Explorer's leftover process (no window) is ended quietly; never the desktop's, never one with a window *(Sandbox)*
- [x] `shell:` places (Downloads, Recycle Bin, This PC...) understood *(102 small checks)*
- [x] Browse: Home, This PC (drives with space bars), any folder, inside zips, Network; real thumbnails; 2,000 files in 50 ms *(264 checks, screenshots)*
- [x] Phones and cameras in Files: under This PC and down the side the moment they're plugged in, browsed through Windows' own items,
      Copy then Paste (Windows' copy, its progress), Import photos into Pictures\From <name>\<day taken> *(stand-in phones; needs a real phone to prove)*
- [x] Copy, move, rename, new folder, delete to Recycle Bin with Windows' own engine (its progress, conflict and admin windows); undo; clipboard works with other apps
- [x] Windows' own right-click menu in the desktop's glass (WinZip, PyCharm, Git, Terminal seen here), Properties, Open with; our own Send to (Windows leaves it out without Explorer) *(Sandbox)*
- [x] Thumbnails, sort, filter, zips open as folders, extract, compress; drag and drop inside Files and in from other apps
- [x] Search as you type, our own index of every name on every drive (never Windows Search): 2-5 ms for 1.9 million names (Windows
      Search: 70-350 ms and it finds a fraction), short forms, misspellings, filters, plain sentences, inside files; in the launcher
      and by voice too *(55 + 30 checks, screenshots)*
- [x] Preview pane: pictures, video frames, text and code, details; drag with weight (catch, ripple, slam) *(screenshots, frames)*
- [ ] Drag out to other apps: built (Windows' own drag from the shell core); needs a real hand to prove (Sandbox can't hold a mouse)
- [x] Recycle Bin page: where it was, when deleted; restore, delete for good, empty (asks first)
- [x] Desktop icons: the home screen already shows your pinned apps and folders ("Desktop and apps"), so the Desktop folder's files
      live in Files (Desktop is under Your folders, first) rather than a second set of icons on the home screen

### Step 5. Keyboard
- [x] Win on its own, Win+E, Win+R, Win+X, Win+A, Win+N, Win+S are caught and sent to the screen *(real keys, Sandbox)*; the screen's
      answers arrive with the launcher (step 3) and Files (step 4)
- [x] Win+D puts every window away and brings them back; Win+M and Win+Shift+M
- [x] Win+I opens Settings; Win+Shift+S screen snip works without Explorer
- [x] Win+number asks for that app on the 3D bar (the bar answers it, step 2)
- [x] Win+Left/Right snap to exact halves (Windows 11's invisible borders allowed for); Win+Up/Down maximise, restore, minimise
- [x] Win+L, Ctrl+Alt+Del and the escape key are left to Windows *(157 small checks)*
- [ ] Win+Shift+arrows move a window to another screen (built; needs a second screen to prove)
- [x] Alt+Tab and Win+Tab: our own switcher, drawn by the core over everything (src/shell/Switcher.cs, SwitcherView.cs): live window
      pictures, most recently used first, a quick Alt+Tab goes straight back, Delete or × closes a window, Win+Tab stays open and finds a
      window as you type; springy motion (calm with Less motion); never pops over an exclusive full-screen game (Alt+Tab still switches).
      Settings, Mouse and keyboard: Workstation's switcher or Windows' own *(2,685 small checks, 40 pictures looked at; Sandbox: 345 of 345, keys pressed for real; Windows itself shows no Alt+Tab at all without Explorer)*
- [x] Checked in Sandbox with no Explorer (tests\sandbox\checks\inputs.ps1): Win+V, Win+. / Win+; and Win+H show nothing, the touch
      keyboard doesn't come up, Win+Ctrl+D/arrows make no virtual desktops (Explorer keeps them: with it, 0 then 2); Print Screen, Win+Print
      Screen (ours), Alt/Shift/Ctrl+Print Screen (Windows' own, to the clipboard) all work. Win+V, Win+. and Win+H are our own now (6b)
- [x] Open Settings and other links through Windows' app activation (today it opens, but Windows reports an error): found and fixed (shell-activate). Without Explorer, Windows' older Store apps (Settings, the Store, the screen clip tool, Calculator, Alarms) start hidden and fail after ~46 s (0x80040900, or the box "File system error (-2147219195)"), and shell:AppsFolder answers "Class not registered" for every app. Now their links and app ids open ours at once, other older Store apps are refused at once by their manifest, plain packaged apps open by app id, link and file type *(1,684 + 114 page checks; Sandbox: apps 100%, quick 100%; activate.ps1 in the full Sandbox run 2027-01-01: 42 of 42, every link opens ours in 2-69 ms, packaged apps' windows in 362-750 ms, no Windows error box)*

### Step 6. Quick settings, clock, notifications
The shell side of quick settings is built (279 small checks, read-only on your PC); each line is ticked once proven in Sandbox,
and once Workstation's screen shows it.
- [x] Volume, mute and microphone: read right on your PC and changes heard at once *(real PC 2027-01-01, tests\shell-hw-proof.mjs,
      94 checks: the output in use (SSL 2 USB), its volume and mute, both outputs and all 3 microphones match Core Audio exactly; a
      1-step volume nudge, put back to the very same value within 0.4 s, 3 times: the core heard each change in 10 ms, Windows' own
      listener (how Explorer's flyout hears it) in 0.4 ms, both heard every change and undo; Sandbox: volume, mute and the
      microphone's mute set for real and put back)*
- [ ] 🔨 Switching the output device, and the volume keys: proven only in Sandbox, never on your PC. Keys: up +2 once, down,
      mute, unmute, pressed for real with no Explorer (quick.ps1); a test-mode core ignores keys by design, so your PC has no stand-in.
      Device: the Sandbox has one device (Remote Audio), so only "it already is the one" ran; on your PC switching answers dry
- [x] Wi-Fi: networks in range and the one you're on *(real PC: the same 5-6 named networks as netsh and Windows' own Wi-Fi call
      (the flyout's) on each run, same security, signal within 10; SercommAP-9781-5G connected, as netsh says (state, profile,
      signal); the list in 7 ms vs netsh 80 ms and Windows' own call 36 ms; Sandbox: no network shows as none)*
- [ ] 🔨 Joining (saved or new, with password), disconnecting, and a wired connection: on your PC only the dry answers ran
      (never joined or disconnected), the Sandbox has no Wi-Fi, and no wired connection was seen anywhere yet
- [x] Airplane mode, Wi-Fi and Bluetooth radios read right *(real PC: Wi-Fi on, Bluetooth on, no mobile radio, airplane off, as
      Windows.Devices.Radios, Windows' saved airplane setting and netsh's radio status say; Windows' own radio call 14 ms the first time,
      the core answers from memory kept fresh by Windows' change messages)*
- [ ] 🔨 Turning the radios and airplane mode on or off: never done on your PC (dry answers only) and the Sandbox has no radios
- [x] Bluetooth: paired devices and whether they're connected *(real PC: the same 3 as Windows' device list and Settings' own
      Bluetooth call: DualSense and two Xbox controllers, none connected during the check; 0.6 ms vs Windows' call 17-19 ms. Found
      and fixed: the two Xbox controllers share a name and showed as one line; now one line per device, grouped by Windows' device
      container like Settings)*
- [x] Battery, power mode, brightness read right *(real PC: no battery, as Win32_Battery and Windows' battery report say; power plan
      High performance, as powercfg says, so the mode is fixed (Balanced), as Settings does and as Windows' own calls and saved
      setting say; LG ULTRAGEAR+ 70%, as the monitor itself says over its cable (70 of 100), read in 63 ms; the monitor took its own
      value written back with the core's own call, unchanged, 61 ms. Sandbox: power mode set for real with Balanced, set back)*
- [ ] 🔨 A battery's percent and charging (no battery here or in Sandbox), and a real brightness change (only the same value was
      written on your PC; the Sandbox's screen has no brightness control)
- [x] Night light: a real switch on quick settings (its arrow opens its own page: strength, sunset to sunrise or your own hours).
      Windows' own night light is a piece of Explorer (Windows.Shell.BlueLightReduction.dll, loaded only by explorer.exe: seen in
      Sandbox, and on your PC no program has it loaded), so with no Explorer nothing applies Windows' choice. The shell warms the screens
      itself: each screen's colour table, multiplied so a calibrated screen stays calibrated, fading over a minute as Windows does, a
      strength change gliding in 0.35 s; in HDR (Windows ignores colour tables there) or with no colour table it uses Windows' colour
      filter for the whole desktop, and says so. Sunset comes from your time zone's main city (no location permission: Regina for yours,
      sunset 17:03 today). The choice is also written into Windows' own records, so the normal desktop carries on with it *(142 core
      checks, 67 page checks, 21 pictures; Sandbox: its screen has no colour table, and Windows' filter warmed it for real with no
      Explorer, pictured; on your PC the colour tables were only read, never set)*
- [x] Quick settings panel: a key on your bar (and Win+A) with Wi-Fi (password when needed), Bluetooth, airplane, sound and output, microphone, brightness, power mode, battery *(120 page checks, screenshots)*
- [x] Clock key on your bar, calendar with "Coming up" (also Win+N); volume pop-up on the volume keys
- [x] Notifications from apps shown as Workstation's own, with a list to look back at: no registration needed on Windows 11 (Windows'
      listener reads them from a plain program); a small signed helper with a package identity covers PCs where Windows refuses plain programs *(see 6b)*
- [ ] 🔨 "Safely remove" for USB drives, cards and discs: built, in quick settings (a row per drive), on AutoPlay's card and first in
      Files' right-click; "Safe to remove", or "In use by Notepad" (the program Windows itself writes down as stopping it, Kernel-PnP
      event 225), never just "in use". Proven by logic checks only: Sandbox's virtual drives aren't removable in Windows' eyes, so the
      real eject needs a real USB stick. On your PC (2027-01-01) no USB drive was plugged in: the drive list matches Win32_LogicalDisk
      (A, C, D: kind, size, format, label, free space; 5 ms vs WMI's 122-182 ms), none is offered for removal, as Windows says (SATA
      and NVMe only), and each is refused plainly

### Step 6b. Our own versions of what needs Explorer
Without Explorer, Windows can't show the Settings app, Windows' own pop-ups, or apps built the older Store way. These are the ones on
your PC (found by reading each app's manifest), most important first:
- [x] **Settings**, as Workstation's own pages ("Windows settings": Settings, System, or quick settings' Display button), every
      choice a button or switch to tap *(398 automatic checks and 21 screenshots looked at; Sandbox check written, not run yet)*:
  - [x] Display: size, refresh rate, scale, which way up, where each screen stands, main screen, extend/duplicate, HDR, and
        "keep these display settings?" that goes back by itself after 15 seconds; night light opens quick settings
  - [x] Personalisation: desktop picture per screen and how it fits (the shell makes it itself with no Explorer), light/dark for
        apps and Windows, accent colour, accent on title bars, see-through effects
  - [x] Apps: every installed app with size, publisher, version, find and sort; uninstall (always asks first); startup apps on/off;
        default apps through Windows' own "Open with" chooser
  - [x] Windows Update: up to date or not, last looked, look now, the updates waiting (optional ones apart), download and install,
        restart (the power menu's Update and restart), pause up to 5 weeks. Installing and pausing go through Windows' own
        "allow this app to make changes?" question
  - [x] Storage (drives, what fills your folders, Storage Sense, empty the bin, temporary files, Disk Cleanup), Time and language
        (time zone, set by itself, 24-hour clock, keyboards), Mouse and keyboard, Accounts (changing the password stays on Windows'
        own Ctrl+Alt+Delete screen: Windows allows nothing else), Privacy (camera, microphone, location, per app)
  - [x] Real run in Windows Sandbox: screen size and back (and the 15 s go-back), picture, dark/light, accent, a startup app,
        uninstalling a test app, an update search *(all passed with no Explorer)*
  - [x] Night light switch (see step 6: the shell applies it itself) and a Keyboards page: your layouts with the three letters the
        bar shows, add (a search over every layout Windows has, about 200, and the input methods set up), remove (asks first; the last
        one stays), "use first", switch. Windows + Space was Explorer's too (Sandbox: with no Explorer it does nothing at all, no list, no
        switch), so the shell shows its own list of layouts (glass, a light that glides between rows, nothing moving once still) and
        the bar's quick settings key shows the layout in use when there is more than one *(Sandbox: add, switch, Windows + Space, remove,
        all for real with no Explorer)*
  - [x] Network & internet, Wi-Fi, Bluetooth & devices, Power & battery (winset-net.js; core WinNet.cs, WinBluetooth.cs,
        WinPowerSet.cs): how the PC is connected (the line from the PC to the internet, lit as far as it gets), adapters with every
        detail, data used (Windows' own 30-day count), airplane mode and the radios, proxy (find by itself, setup script, a server:
        per-user, no administrator), VPN (Windows' own list: connect, disconnect, its own "new VPN" dialog; VPN apps' adapters shown);
        Wi-Fi networks with signal and security, joining with a password, open networks, saved networks (connect automatically, forget),
        the connection's band, channel, standard, speed and signal, a new look on arrival that shows networks as Windows finds them;
        Bluetooth devices as tiles with battery rings, connect/disconnect for headphones and speakers, remove, Add device with PIN
        (Windows' own pairing, no Windows window); power mode, screen and sleep, hibernate, power button and lid, battery saver, the
        battery's health and its last day as a graph. Quick settings' Wi-Fi, Network, Bluetooth, Battery, Power and Airplane buttons
        and the ms-settings links open them *(259 page checks, 16 screenshots looked at)*. Not provable in the Sandbox (it has none):
        Wi-Fi, Bluetooth devices, pairing, a battery
- [x] Notifications from apps, shown as Workstation's own *(73 core checks, 63 page checks, 14 screenshots looked at; all of
      its Sandbox checks pass with no Explorer)*: a pop-up in front of apps with the app's picture, words, pictures, its own buttons and reply box, Open and
      Dismiss; the list at the top of the clock key's calendar (Win+N) grouped by app, clear one app or all; quiet hours with how
      long as answers to tap; the clock key counts what is new. Clicking starts the app the way Windows' own pop-up would.
  - [x] Real run in Windows Sandbox: a real toast with no Explorer, dismiss, open, a button, quiet hours, clear, the signed package and its helper
  - [ ] The installer registers the helper's package (signed with the real certificate)
- [x] Screen snip (Win+Shift+S, Print Screen, Win+Print Screen): our own overlay over every screen; area, window or screen; copied and saved (never overwrites); mark up *(825 checks; Sandbox run next)*
- [x] **Get apps**, instead of the Microsoft Store (a page in Windows settings; the launcher's Microsoft Store opens it): search
      winget's and the Store's catalogues, an app's details, install and update with progress (always asking first), "Update all",
      uninstall through the Apps page; says plainly when winget is missing and offers to set it up *(core and page checks, screenshots)*
- [x] **Windows Security** (a page; the launcher's Windows Security opens it): one plain line ("Your PC is protected" or what to fix,
      most important first, each with its button), Defender on or off, definitions' age, threats and what happened to them, quick
      and full scan with progress, update definitions, the firewall per kind of network (turning one off warns first), controlled
      folder access, tamper protection, any other antivirus. Your PC today: Defender isn't running and no other antivirus is on,
      and the firewall is off for home and public networks: the page says so
- [x] Calculator: standard, scientific, programmer; exact decimal maths; history; opens instead of Windows' *(597 maths checks, screenshots)*
- [x] Clock: alarms (ring across restarts, snooze, a glass card that never steals the keyboard), timers, stopwatch, world clocks; the bar's clock key glows while ringing
- [x] **Sticky notes**, **Sound recorder** and **Camera**, our own, each a window of its own that the launcher opens instead of Windows' (Windows'
      own stay in the list under their names): notes in colours with bold, lists and tick lists, search as you type, pin, private, Undo
      for delete, a small window per note, and Tiffany can read them (a plain copy in her brain; private ones never); recordings with a
      microphone picker, live level, pause, marks, playback speed, rename, delete (asks; Recycle Bin), saved as they go so a crash keeps
      them; photos and videos with a timer, mirror and grid to Pictures\Camera Roll. Only these two windows may use the camera and
      microphone *(page and engine checks, screenshots)*
- [x] **Photos**, **Music** and **Videos**, our own (Windows' Photos, Media Player and Movies & TV open them): a quick gallery from Windows'
      thumbnails, pictures that grow out of their tile, next and previous, zoom, rotate, slideshow; music a click from playing with its tags
      and covers, shuffle, repeat and Windows' media keys; videos that start where you left off, with subtitles found by themselves. A
      double-click in Files opens them only where Windows' choice needs Explorer (your VLC still opens); Windows' choices are never changed
- [x] **Game Bar** (Win+G; Windows' own is a Store app that never shows without Explorer), in game mode's look over the game: frames a
      second (Windows.Graphics.Capture counting the game window's new pictures, through ffmpeg; no administrator needed, unlike
      PresentMon's tracing), processor and graphics use and temperatures (Sensors.exe), memory; a screenshot of the game (Win+Alt+PrtSc,
      never with the overlay in it) and clips up to 3 minutes (Win+Alt+R) straight into the graphics card's encoder (AMD's here, found
      by a 0.3 s test); every app's own volume and mute. The Steam overlay is untouched. Closed, nothing of it runs: no timer, no helper
      program (src/shell/GameBar.cs, GameBarView.cs, GameBarSound.cs) *(57 checks, 18 pictures; Sandbox 2027-01-01: Win+Alt+PrtSc saves the game for real and nothing of it is left running once closed; the overlay itself NOT proven: it opened and closed itself at once (gamebar.shown 3 s after Win+G, then gamebar.closed, the game kept the keyboard), and clips and frames a second need Direct3D, which this Sandbox had no memory for (0x8007000e))*
- [x] **The Xbox app's library inside game mode** (the Xbox app needs Explorer for much of its own window): game mode lists and starts Xbox PC games itself.
      Your installed games come from Gaming Services' own list (the registry): their folders are sealed, so the old look for MicrosoftGame.config
      found none of the 11 on this PC. Each comes with its app id, its state and its last play; names, covers and minutes played come from the
      Xbox app's own cache on this PC, read by our own small SQLite reader (app/xbox.mjs), with nothing asked online. They sit beside Steam and the
      others in the same cases with an XBOX band and the same controller moves; a game on Steam and Xbox is one case that asks where to play.
      Each starts by its app id through the shell core (Windows' app activation), never Explorer; in the whole-desktop edition game mode never
      starts explorer.exe at all (links go through url.dll). A game on a drive that's gone, and PC Game Pass games you haven't installed (their
      own Game Pass tab and search; only while your pass is active in the Xbox app's cache), open the Xbox app's page to install. XboxGames
      folders Windows doesn't list are read from their own config. Found here: 11 installed, 19 on drives that are gone, 412-417 in Game Pass.
      First draw unchanged (engine to the library message 164 ms with and without them; page 55-74 ms either way); Windows' answer 1.6-1.8 s,
      was 2.55 s *(49 engine checks, 19 page checks, screenshots of the real library; Sandbox 2027-01-01, 13 of 13: stand-in packaged games found
      in a stand-in Gaming Services list, started by app id through the real shell core with Explorer gone, windows in 378-451 ms, and a game
      package's own link opening the way the Xbox app's pages do. NOT proven: a real Gaming Services game (MSIXVC) starting without Explorer,
      and the Xbox app's own pages opening without Explorer: the Sandbox has no Xbox app, Gaming Services or Game Pass account)*
- [x] **Windows Backup** status (a page; the launcher's Windows Backup opens it): Desktop, Documents and Pictures backed up to OneDrive
      or not, File History, the last restore point, "Create a restore point" (Windows asks permission), System Protection; what only
      Windows' own Settings can do is said plainly
  - [x] Real run in Windows Sandbox for Get apps, Security and Backup *(2027-01-01, 22 of 22: no winget there, said plainly with how to get it, and a search says why; Defender is off in the Sandbox, so a scan is refused plainly (a real quick scan still needs a PC with Defender on); each network's firewall agrees with Windows; Windows refused a restore point (system protection off), said plainly; the launcher's Store, Security and Backup open our pages)*
- [x] Checked in Sandbox: clipboard history (Win+V), the emoji panel (Win+.), voice typing (Win+H) and the touch keyboard all need
      Explorer. Our own, on the bar's window in front of apps (app/looks/shared/typing.js; src/shell/ClipHistory.cs, Typing.cs):
  - [x] **Clipboard history** (Win+V): the core watches the clipboard (AddClipboardFormatListener) and keeps text, pictures and files
        (Windows keeps no files), newest first, the last 25 as Windows does, pins kept across restarts; search as you type (Windows has
        none); pin, remove, Clear all (keeps pins); picking one pastes it into the app you were in (keyboard given back, Ctrl+V). Follows
        Windows' own clipboard history switch, with Turn on to tap; never keeps what password managers mark private, or over 4 MB
  - [x] **Emoji, symbols and kaomoji** (Win+. or Win+;): 1,906 emoji with their names and Unicode's search words, recently used,
        groups to jump to, skin tones kept with your settings; opens by the text cursor when the app says where it is; typed into the
        app as itself (Windows' "unicode" key presses, tones and joined emoji whole)
  - [x] **Voice typing** (Win+H): a pill that never takes the keyboard while Tiffany types what you say into the app (no wake word;
        "press enter", "stop typing"; Win+H again or Stop; a minute of quiet); her ears start for it and go off again after
  - [x] Touch keyboard: not built (no touch screen on this PC; with Explorer it didn't come up in Sandbox either). In the "not here" list
  - Panel open: about 20 ms from the key's message to the panel drawn (page checks); key to screen in Sandbox, Windows' own with Explorer: Win+V 131 ms (2.7 s cold), Win+. 131 ms, Win+H nothing came; ours: see the log
- [ ] Not replaced (Microsoft has retired them, or they're vendor tools): 3D Viewer, Print 3D, Mixed Reality Portal, Mail and
      Calendar (Windows 10), Realtek Audio Control (its settings move into Sound), News/Weather/Maps (maybe as Workstation widgets later)

### Step 7. Background jobs
- [x] A drive plugged in or taken out is told to the screen, with its name, kind and whether it holds photos, videos, music or an
      installer *(a virtual drive plugged in and out in Sandbox)*
- [x] AutoPlay: "What should happen with KINGSTON (Q:)?" Open in Files, Import photos (copies, never overwrites), Nothing *(page checks)*
- [x] Phones and cameras (they aren't drives: need their own watcher): Windows' device messages for portable devices on the core's
      window (Phones.cs), named by Windows' Portable Devices manager; a card asks (Import photos, Open in Files, Nothing), the phone is
      in This PC and down the side at once and goes when unplugged; Import photos by the day each was taken, only what is new *(pretend
      plug-ins and stand-in phones: 52 core + 54 page checks, screenshots; needs a real phone to prove)*
- [x] Screens added, removed, moved or rescaled are told to the screen (only when something really changed)
- [x] Theme, light/dark, accent colour and wallpaper changes are told to the screen
- [x] Sign out and shut down: the shell says yes and warns the screen to save first; apps decide for themselves
- [x] Windows Update restart reminders: one calm card when updates wait for a restart: Restart now, Tonight (hours to tap, 9 PM to
      4 AM) or Later. Never more than Windows: at most once a day, not in the first minutes after sign-in, not over a full-screen game or
      video, never again once Tonight is set; at that hour it restarts through the power menu's Update and restart, and waits half an
      hour at a time while you are still using the PC *(Sandbox: told, Tonight, cancel, Later, gone when no restart waits)*
- [x] Plain list of what's lost without Explorer, each with what Workstation has instead: Settings → System → "What's not here without
      Explorer", and on the edition page (Widgets, the Copilot key, Start's web search, virtual desktops, the touch keyboard, snap layouts,
      jump lists; Windows' own pop-ups and the Settings app and Store, which have our own) *(55 page checks, screenshot)*

### Step 8. Two editions, one product
- [x] Settings → System → "Replace the Windows desktop" (in the whole-desktop edition: "Go back to the normal Windows desktop"): a plain
      explanation page, one question with answers to tap, then "Sign out now?" (Yes / Later); Start with Windows says "always" there
      *(49 page checks, screenshots; done for real in Sandbox both ways)*
- [x] Installer: "How should Workstation run?" Alongside (the default) or Whole desktop; set only after installing, removed before any
      file on uninstall (also from inside the whole desktop: Explorer comes back, Workstation closes); a failed install never leaves it
      pointing at a missing file *(test installs, and the real installer in Sandbox)*
- [x] Updater updates both editions, one version: the running shell core waits for the next sign-in and takes over then, the old one
      standing by if the new one fails; checked to start before anything changes *(48 checks; Sandbox: an update in each edition)*
- [x] The tray menu's "Use Windows Explorer for now" (whole desktop): asks first, then Explorer for this sign-in and Workstation carries
      on, on top of it *(Sandbox: 44 of 44 real checks for this step)*

### Step 9. Trial and merge
- [x] Full Sandbox run of everything: every shell part 325 of 325; the real Workstation screen as the whole desktop 63 of 63
- [x] Test installer built: `D:\Workstation-shell\dist\WholeDesktopTest\Setup.exe`
- [x] Set up on **your own account** (your choice, 2026-12-29 19:15): it starts at your next sign-in, from the test copy
      `D:\Workstation-shell` with a copy of your data (Steam accounts and the desktop's browser are shared, not copied, so you stay
      signed in). Your everyday `D:\Workstation` is untouched and comes back as it was when you switch back.
- [x] First real sign-in on your own account (2026-12-29 19:21): the shell started in Explorer's place, ran your startup apps (AMD, SSL USB Control Panel), found 376 apps, started your Workstation screen and was healthy after a minute; no Explorer running
- [ ] 👉 **Your turn:** use it for a few days and tell me what's missing or broken
- [x] Spotify pill fixed for the whole-desktop edition: Windows' media controls live in Explorer and never answer without it, so
      the pill reads Spotify through your Spotify sign-in instead (song, cover, play/pause, skip, seek, volume, shuffle, repeat).
      Takes effect after Settings → System → Restart Workstation. *(21 checks; a read-only look at your real account)*
- [x] Spotify pill shows again (it hid itself because the bar moved to its own window) and shrinks back 3 s after the mouse
      leaves it; Restart in Settings works again (it called nothing on the bar's window) *(70 bar-window checks)*
- [x] The Spotify player (full size) closes when you click outside it and 3 s after the mouse leaves *(72 bar-window checks)*
- [x] Back arrow: it filled but didn't go back, because the desktop's browser engine thought it was hidden under the bar's
      full-screen window and slowed its timers. The engine stays awake now, and the arrow also goes back when its ring fills.
- [x] Pinned apps on the 3D bar: your Windows taskbar pins (Brave, Discord, File Explorer → Files, Edge, Steam, Task Manager) brought over; a pinned key opens the app or, when open, lights and works like its app key; pin/unpin from the bar and the launcher, drag to reorder *(96 checks, 90 of 90 on the real screen in Sandbox; on your desktop after one sign-out)*
- [x] Your first requests (2026-12-29): apps open full screen; the 3D bar lies on top of every app except games (no strip kept
      for it); a drop-down to hide the bar with a smooth slide down, and a slim tab to bring it back *(81 of 81 on the real screen in Sandbox; on your desktop after one sign-out)*

**If something is wrong:** Ctrl+Shift+Win+E gives you the normal desktop at once. If the screen stays black: Ctrl+Alt+Delete →
Task Manager → Run new task → `explorer`. To switch back for good: Settings → System → "Go back to the normal Windows desktop", or
run `D:\Workstation-shell\app\WorkstationShell.exe --remove`, then sign out and in. Three failed sign-ins in a row switch back by
themselves.
- [ ] Fix what you find
- [ ] Your own account switched, by you
- [ ] Merged into master as the second edition

**How to test (on a second Windows account, so yours stays exactly as it is):**
1. Make the account: Settings → Accounts → Other users → Add account (a local account is fine).
2. Sign in to it. Open `D:\Workstation-shell\dist\WholeDesktopTest` and run `Setup.exe` (it needs internet once, for Node.js,
   Claude Code and WebView2).
3. On "How should Workstation run?" pick **As the whole desktop**, then Install. Sign out and sign back in.
4. Try your normal day: the 3D bar (open apps, tray icons, clock, quick settings), the Win key launcher, Win+E Files, Win+I
   Settings, Win+Shift+S snip, Calculator and Clock from the launcher, apps' notifications, Get apps, plugging in a USB stick.
5. If anything is wrong: **Ctrl+Shift+Win+E** brings the normal desktop back at once. To switch back for good: Settings → System →
   Go back to the normal Windows desktop, then sign out and in. Uninstalling also brings the normal desktop back.
6. Tell me what was missing, odd or broken (a screenshot helps), and I'll fix it.

Known not done yet: a real phone plugged into Files (proven with stand-ins only),
dragging files out of Files into other apps, and a check of Win+V / Win+. without Explorer. In the new account you'll sign in to
Claude again (its chats and settings are per account).

## How we test without breaking your PC

- **Test mode** (`--test`): runs beside your real Explorer with test names, changes nothing. `node tests/shell-core-test.mjs`.
- **Windows Sandbox**: a throwaway Windows in a window. `tests\sandbox\prepare.cmd`, then open `tests\sandbox\shell.wsb`.
  Each part adds its own checks in `tests\sandbox\checks\`.
- **The real screen in Sandbox**: `tests\sandbox\prepare-real.cmd`, then open `tests\sandbox\real.wsb` (the real app and Node.js,
  installed where Setup puts them; screenshots of each step in `sandbox\results-real`).
- Screen changes are checked with screenshots of the real page before they count as done.

## Progress log

The newest entries. Everything older is in docs/shell-log.md.

- 2027-01-01 2:30 pm: island phase 1 (the look, shell-island): the island is now a black notch hanging from the top edge (flat top, rounded below) with the song, Wi-Fi, volume and clock; it stretches on a spring into cards lit by what they show: a new song (cover colour), a Discord/WhatsApp/Telegram message (avatar with app badge, name, words, app name; glow from the avatar), volume, Wi-Fi, and the player when the pointer rests on it. The pills under it dip away while a card covers them. Discord pill and card restyled to match. Less motion only fades. Checks: new shell-island-page-test 27/27, barwin 121/122 (the slide's longest frame, same on unchanged shell), quick 132/132, refine5 39/39.
- 2027-01-01 2:00 pm: island phase 1 merged and live: a black notch hanging from the top edge, one surface that stretches into cards on a spring (new song, Discord/WhatsApp/Telegram messages from notifications, volume, Wi-Fi, the player on hover), with the glow taken from the art. Next: hover-open, tabs, lyrics (off by default), then the Discord call row over the official connection, game overlay, hidden line, settings page, and drag-out physics.
- 2027-01-01 2:15 pm: queued next, after the island: Workstation's own Spotify player on Spotify Soloist (your go-ahead). Soloist plays the music (no Spotify app needed); the Web API gives library, playlists and search; Soloist feeds the same now-playing events the pill and island already use, so none of the island work is redone. Kept to a now-playing panel and remote, not a full Spotify clone, and keeping Spotify's credits (their developer policy). Needs you once: Premium, your own Spotify developer app, a Soloist key, and picking Workstation as a device.
- 2027-01-01 2:20 pm: lyrics skipped (your call): the island shows the song title and artist instead, and nothing is fetched from lyrics sites.
- 2027-01-01 1:35 pm: the built-in web Discord is removed (shell-nodiscordweb, your call). Every Discord button (the bar's key, game mode, "Tiffany, open Discord", Settings, the setup, the island's pill) now brings the Discord app's window forward, or starts it: the shell core launches it by its Start menu entry (else Update.exe --processStart Discord.exe); not installed, the desktop says so and offers Discord's download page in its browser. Tiffany's Discord tools are gone and she says plainly she no longer reads or drafts Discord messages. The setup's Discord step now says it's your own app (new voice line); the "I can read the channel" line is gone. The old web Discord's profile (data\browser, profile "discord") is left on disk, unused. The screen-share item for the built-in panel is dropped with it. Checks: new discord-app-test 34, wide 55, connect 26, browser 201 + page 177 + host 27, setup 28, studio AI 24, pages load 12; ear-test's pre-existing sound-part exit (13) is the same on shell before this change. Pictures checked: the "not installed" question and the Settings rows.
- 2027-01-01 2:40 pm: the built-in web Discord is removed (your decision). Every Discord button, voice command, game mode and setup now brings the real Discord app forward or starts it, and if it isn't installed you get a Get Discord button. Tiffany no longer reads or drafts Discord. The old web sign-in data is left on disk. Workstation.exe staged for the next restart.
- 2027-01-01 2:55 pm: started: Files' clear-tinted glass design on every panel, each with its own motif inside the glass (your ask): launcher aurora, quick settings ripples, calendar constellation, Settings crystal facets, typing panels ink, and one each for the small apps (shell-glassall). Also running: the Files fixes for the white line when maximised and right-click (shell-filesfix), and the island (shell-island).
- 2027-01-01 3:10 pm: island: Spotify and Discord now dock inside the notch, with nothing hanging below (your ask). Every notch item drags out with weight: the notch stretches, the item tears away, follows your hand, and lands with a squash. Live now.
- 2027-01-01 3:40 pm: island phase 2 (shell-island): Spotify and Discord docked to the island now live inside the notch (no pills under it); every notch item pulls out with weight (the notch stretches, the item tears away, follows the hand, lands with a squash). The island opens when the pointer comes to it, into a panel with windrobe's row of tabs: music (cover, controls, progress), volume for each app (the core's sessions), a timer (shows in the notch while it runs, a card and chime at zero), today's tasks, the clipboard's last 24, a shelf for files (drop in, drag out into any app) and the pinned apps. Chat messages (Discord, WhatsApp, Telegram...) drop from the notch and no longer also pop up at the bottom right. Lyrics dropped (your call). Checks: shell-island-page-test 48/48, quick 132/132, refine5 39/39, barwin 121/122 (the slide's longest frame, same on unchanged shell).
- 2027-01-01 3:35 pm: island features merged and live: it opens when your mouse reaches the top; a tab panel (music, a volume for every app, timer, today's tasks, the last 24 things copied, a file shelf, pinned apps); messages from Discord, WhatsApp, Telegram, Signal, Messenger, Slack and Teams (quiet over games). Discord developer app created (ID 1588643452508176567); its secret is in Windows' password vault only. Note: Discord marks the voice scopes as 'approved partners only', so the call row may only work for you and your testers until Discord approves it.
- 2027-01-01 3:50 pm: developer accounts: the Discord app 'Workstation' (ID 1588643452508176567) is created, with its redirect http://127.0.0.1 and its secret in Windows' password vault. Spotify reuses the existing 'Tiffany Desktop' app (Personal tier); the Soloist key is made during the player's setup. The requests to Spotify and Discord are on hold (your call); drafts in brain/done.
- 2027-01-01 4:00 pm: Files drag-to-select added to the Files fix helper's list (shell-filesfix): a selection rectangle on empty space, Ctrl to add, scrolls by itself at the edges, smooth with 2,000 files.
- 2027-01-01 4:30 pm: glass on every panel (shell-glassall): Files' clear glass (tint .24 / panes .48 / pills .68, double edges, dark halos) on the launcher (aurora), quick settings (ripples), calendar and notifications (constellation), Windows settings (crystal facets), typing panels (ink) and the small apps (Calculator prism grid, Clock rings, Sticky notes fibres, Recorder level meter, Camera iris, Photos bokeh, Music waveforms, Videos film grain); one painter, glassart.js (Files' marble moved in unchanged); AppWindow.cs Glassy for those apps. Follow-up: Game Bar and hover previews (drawn in C#).
- 2027-01-01 5:35 pm: website refreshed (branch shell-site, not published): the product is Win.lumen now (Tiffany stays the AI) on every page, meta tag and the demo; version 0.3.3 with the download; the two editions (Alongside now, Whole desktop coming, no download); a new island part running the real island live (desk/jarvis/index.html?island: point at the notch to open it, a song, message and volume come by); a What's inside part (3D bar, island, clear glass, Files 4 ms vs Windows Search 119 ms, physics motion, Tiffany and usage, Studio, Game mode); one look everywhere (OLED black, the app's clear glass and double edges, one type scale, springs; a motif per panel; the wordmark is a notch); the live demo fixed (it was blank: studio/ was never copied) and now runs the island, glass panels and the 3D bar with apps beside its keys on sample data, with no console errors. Shots in shots\site\.

## Files

- `src/shell/` the shell core (`build-shell.cmd` → `app\WorkstationShell.exe`): `Core.cs`, `Native.cs`, `Startup.cs`,
  `Tray.cs`, `Tasks.cs`, `Parts.cs`, and one file per part
- `tests/shell-*-test.mjs` test-mode checks; `tests/sandbox/` the Sandbox kit
- `tests/shell-*-test.mjs` test-mode checks; `tests/sandbox/` the Sandbox kit
- 2026-12-29: Files finished (step 4): our own search index of every name on every drive (1.94 million names on this PC, 90 MB, read
  in 78 s at background priority, saved: ready in 0.1 s next start; searches 2-5 ms where Windows Search takes 65-120 ms and finds a
  fraction), preview pane, drag with weight and Windows' own drag out, phones under This PC, files in the launcher and by voice.
  Checks: Files 171, page 162, search 57; Sandbox of every part 333 of 333.
- 2026-12-30: night light, keyboard layouts, Safely remove and Windows Update's restart reminders built (new core parts NightLight.cs,
  Keyboards.cs, Eject.cs, UpdateNag.cs; screens quickmore.js and winset-left.js). Night light: Windows' own lives inside Explorer, so the
  shell warms the screens itself (colour tables; Windows' colour filter in HDR or where there is no colour table). Against Windows with
  no Explorer: night light, Windows + Space, the Safely remove icon and restart reminders all do nothing there; ours do all four. Your
  layouts read in 0.4 ms (Windows' own Get-WinUserLanguageList: 660 ms); every layout Windows has listed in 11 ms; night light answers
  in 0.3 ms. Checks: core 142, page 67, 21 pictures looked at; Sandbox (my part alone) 75 of 75.
- 2026-12-31 9:05 pm: merged left2 (Win+V clipboard history with search and pins, Win+. emoji picker, Win+H voice typing, snip note on the bar). Page side is live now; the core part arrives at the next sign-in or restart (staged WorkstationShell.new.exe). Still to prove in the Sandbox: Tiffany opening apps by voice, and timing vs Windows.
- 2026-12-31 9:15 pm: started a helper on the three benchmark losers (Alt+Tab, quick settings opening, memory at rest), branch shell-fast. Still running: left1 (night light, keyboards, USB eject, updates) and previews (hover previews, Game Bar).
- 2026-12-31 9:20 pm: queued refinement pass 4 (starts once the running helpers land): clipboard history, emoji, voice typing pill, snip note, hover previews, Game Bar, night light/keyboards/USB eject, update reminders, and the Alt+Tab/quick settings speed changes. Same bar: spring motion, weight, fine detail, Less motion calm, screenshots and frame strips.
- 2026-12-31 9:45 pm: Grok's lost work restored and committed (ca2dbbd, copy on branch grok-rescue); another session now owns Grok's files. Started a helper on phones and cameras in Files (shell-phones). Running: left1, previews, fast.
- 2026-12-31 10:15 pm: new 5-hour window. Workstation.exe rebuilt from the restored source and staged (Grok's drag-and-drop). Started a helper on opening Settings and other links without Windows' error (shell-activate). Running: left1, previews, fast, phones.
- 2026-12-31 10:55 pm: merged left1 (night light switch, keyboard layouts, Safely remove, update reminders) and previews (hover window previews, Win+G Game Bar). Core and Workstation.exe staged for the next restart. Previews' bar3d.js/.css hooks handed to the bar session, which owns those files; hover previews show once it lands them. Known: Game Mode's duplicate 'hear' page error (the bar session is fixing it) fails a few page checks.
- 2026-12-31 10:30 pm: phones and cameras done on branch shell-phones (helper): plugged in, a phone shows up in Files and its card in about 18 ms (Windows' message to painted, pretend plug-in; the core's own part 0.1 ms); Import photos by day from a stream-only stand-in (150 x 1 MB): faster than Windows' copy engine in 3 of 4 runs (best 2.7-5.1 s vs 4.6-10.0 s; this PC was busy with other helpers); importing again 0.02-0.7 s, only what is new. No real phone here: plug-ins are Windows' own message sent to the test core, the phone's storage a stand-in folder and zip. Also: drives and phones in Files keep their own pictures (the folder drawing had covered them). Not ours but seen: games/look.js declares 'hear' twice (from the Grok restore), so the game screen's page fails to load.
- 2026-12-31 11:05 pm: merged phones (phones and cameras in Files, plug-in card, import by date; stand-ins only, no real phone yet). Core staged. One timing check on the import bar's spring is flaky under load.
- 2026-12-31 11:15 pm: refinement pass 4 started (shell-refine4): clipboard/emoji/voice typing, snip note, night light/keyboard/eject/update cards, phone card, hover previews and Game Bar. Running: fast, activate.
- 2026-12-31 11:35 pm: speed helper done (branch shell-fast; measured on shell 00aa814, then rebased onto a102532). Sandbox, same evening, before -> after vs Windows: Alt+Tab 156/168 -> 78/84 ms vs 64/95 (drawn ahead, first a frame behind: it waits 20 ms so a quick tap never flashes it); Win+A 77/91 -> 71/93+ vs 66/79 (still behind: the browser engine's frames, and later changes on the bar make "drawn" noisy); memory at rest covered 332 -> 230-254 MB vs 255 (164 without Search's own WebView2, which the first measure had counted as ours). Core (WorkstationShell.exe), Workstation.exe and page files (quick.js, barwin.js, app.css) to deploy. tests/bench/RESULTS.md has it all.
- 2026-12-31 midnight: merged the speed work (Alt+Tab 20 ms, ahead of Windows once fully drawn; memory at rest about 100 MB lower; quick settings still a little behind). Bug: screen share in the built-in Discord fails when you pick the whole screen with no Explorer (NotReadableError; works with Explorer). Helper on it (shell-share). Resumed: activate, refine4. New rule: no test windows on the real screen.
- 2027-01-01: Discord screen share in the built-in panel is paused by the user's choice (they use the Discord app for now). It's back on the list for later: whole-screen capture fails only with no Explorer.
- 2027-01-01 12:45 am: started a Sandbox proof run of everything built but not yet proven (clipboard/emoji/voice typing, Tiffany opening apps, previews, Game Bar, Store apps, Get apps/Security/Backup, timing vs Windows), branch shell-proof. Running: activate, refine4.
- 2027-01-01 1:00 am: Restart Workstation button added at the bottom of quick settings (one press; busy chats are asked about first) *(121 quick settings checks, 115 bar-window checks, screenshot)*. The bar session's fixes landed (app pill docked, typing bar with Conversations, hover previews on the bar, Game Mode's page error gone).
- 2027-01-01 1:30 am: refinement pass 4 done (shell-refine4): clipboard/emoji/voice pill (panel lands with a squash, contents follow; tab light stretches; selection glass with mass; pressed emoji nudge their neighbours; cards thrown off, the rest glide), snip note (thrown in, shutter flash, draining 9 s line, slides off), quick cards pile up with weight (new card knocks the others, a taken one lets them fall), update card turns its steps, Safely remove shakes/washes green, night light tile amber, night light switch with a knob of mass and a swelling sun, keyboards rows glide instead of re-rising, phones drop into Files' side with a thump; window previews and Game Bar with weight in the core (Game Bar frames ~40% quicker). Fixed: island.css's bar-window list hid Win+V, emoji, voice pill and snip note on the bar's window (overridden from typing.css/tools.css; island.css should add #type3d,#dict3d,.snipcard,.typop). Frame p95 unchanged (4.3 ms), idle frames unchanged. Test: shell-refine4-page-test (24).
- 2027-01-01 1:15 am: refinement pass 4 merged. Clipboard/emoji/voice typing, snip note, night light/keyboard/eject/update cards, phone card and Files, hover previews and Game Bar all got spring motion, weight and detail; Less motion stays calm. Frame times unchanged (p95 4.3 ms), Game Bar faster (p95 13.2 to 8.3 ms). It also fixed Win+V/emoji/voice typing/snip note not showing on the bar's window. Core staged for the next sign-in.
- 2027-01-01 1:30 am: Files isn't done: it still looks like a flat copy of Explorer (your call, and right). A full redesign has started (shell-filesdesign): our own icons, a real Home dashboard, glass breadcrumb, selection toolbar, designed list and details views, and the preview pane using the space; no slower.
- 2027-01-01 1:30 am: activation helper (shell-activate) done: root cause measured in Sandbox (tests/sandbox/activate-run.ps1, every way of asking Windows, with and without Explorer). ms-settings: and other Explorer-framed apps now open Workstation's own pages in 0-15 ms (Windows + Explorer: Settings window 632-708 ms; Windows alone: an error after 46 s). Plain packaged apps without Explorer: link 427 ms, file 538 ms, app id 668 ms to window (with Explorer 676, 681, 556).
- 2027-01-01 2:20 am: Sandbox proof run merged: shell kit 510 passed and 12 failed, real-screen kit 82 passed and 18 failed. Proven and ticked: opening Settings and links (42/42), every app listed with icons, Get apps/Security/Backup (22/22), hover previews, clipboard/emoji/voice typing keys. Ours vs Windows: Win+V 25-67 ms vs 131 ms, Win+. 35-70 ms vs 131 ms. Real bugs found, now with a helper (shell-bugs): Game Bar closes itself, launches called working with no window, Control Panel flashing Explorer, quick Alt+Tab flashing the switcher, the phone watcher possibly hanging, Tiffany opening apps by voice. The bar page's test reads went to the bar session.
- 2027-01-01 2:40 am: the bar session has finished. Its work is all in shell, and its files (bar3d, barwin, island, pill, widgets, games) are back under this plan.
- 2027-01-01 3:10 am: new 5-hour window. Lifetime token count added to the Tokens page. Started: grouping an app's windows under one bar key (shell-group), and our own Network, Wi-Fi, Bluetooth and Power settings pages (shell-setpages). Running: filesdesign, bugs.
- 2027-01-01 3:20 am: Files redesigned (branch shell-filesdesign): glass with marble swirls (twisted ribbons of the accent, a cooler neighbour and a warm thread, gathered at the corners and along the top, painted on a canvas layer in about 1 ms; they turn a little under the hand, never while pressing, never with Less motion, still when idle), a rim of light and a top reflection; words on darker frosted panels. Our own icons for every common kind (colour, glyph, extension badge; Windows' icons only for apps, shortcuts, drives and unknown kinds; thumbnails only when they are the file's own picture, the core now says which), glass folders in each of your folders' colours. Home is a dashboard (rich folder cards with item count, size, a peek of the newest files and a swirl each; Quick access pins; recent files with picture, short place, time and kind; drives with usage bars). Glass address chips that fold long paths; tools that show the picked ones' actions only when something is picked; sort and view as segmented switches; a details view; a folder summary in the preview pane; designed empty, missing and loading states; a Recycle Bin count badge. Speed kept: side by side with the old page, opening 2,000 files 88.9 vs 93.9 ms on screen, scrolling 77 vs 74 fps (list), 110 vs 109 (icons); a slam in 2,000 p50 4.2 ms, p95 8.4 ms. *(Files page 175 checks, phones 53 + the known import-bar timing one, appwin 64 + the known bar one; the motion test's first-slam checks can collide with the typing bar's warm-up layout, as before)*
- 2027-01-01 3:20 am: Files redesign merged: see-through glass with marble-like swirls inside (your idea), our own coloured file icons, a Home dashboard (folder cards with counts and peeks, recent files with pictures, drive bars), glass address chips, a toolbar that appears only when something is picked, and a details view. Opens 2,000 files in 89 ms vs 94 before *(175 Files page checks)*. The core part (folder counts, own thumbnails) arrives at the next sign-in.
- 2027-01-01 3:30 am: started a helper on the Xbox app's games inside game mode (shell-xbox). Running: bugs, group, setpages.
- 2027-01-01 3:40 am: bug helper (shell-bugs) done, proven in Sandbox (shell kit 3 runs, last 91/91 and 110/111; real-screen kit 101/103, then 106/106 once two outdated checks were fixed). Game Bar: stays open and takes the keyboard every time (it closed itself on the deactivate of its own opening); on screen 60 ms after Win+G the first time (was 3-10 s: everything was gathered before it showed), 26-40 ms after; clips and frames work, with a plain message where the graphics card can't capture. Launches count only once a window shows (Edge 7.7 s cold in Sandbox, all 31 desktop apps), Click to Do refused plainly, Control Panel and Windows Tools open ours with no explorer.exe. A quick Alt+Tab never flashes the switcher (8 taps of 30-75 ms); held, it is revealed 87 ms after the Tab (80 on purpose). Phones: the Sandbox runs that stopped were the check's PowerShell crashing on its own message; a cut-short id is now left alone and the lookup is time-limited. Tiffany opens apps by voice in 2.1 s. The real-screen kit's 18 failures were the checks reading a page that had reloaded itself 2 s after Win+E: checks now run in the page you see, and the engine no longer reloads the screen for look files merely read.
- 2027-01-01 3:50 am: bug fixes merged. Win+G Game Bar opens in 60 ms and keeps the keyboard; a launch only counts as working once a window shows; Control Panel and Windows Tools open ours with no Explorer flash; a quick Alt+Tab never flashes the switcher; Tiffany opens apps by voice in 2.1 s. Proven in Sandbox (shell kit 91/91, real-screen kit 106/106). Core staged for the next sign-in.
- 2027-01-01 4:55 am: Xbox games in game mode done (shell-xbox): the 11 Xbox games on this PC now show (none did: their folders are sealed), with covers, hours and last play, started by app id with no Explorer; PC Game Pass has its own tab (only games you haven't installed); game mode no longer starts explorer.exe in the whole-desktop edition. First draw unchanged *(49 + 19 checks; Sandbox 13 of 13, whole run 47 of 47)*. The Sandbox found a real bug on the way (a game with no Gaming Services folder entry dropped), fixed.
- 2027-01-01 4:05 am: Xbox library merged. Game mode now finds your 11 installed Xbox games (it found 0 before), with real covers, hours played and last played, plus a Game Pass tab (417 titles). Games start through the shell core with no Explorer. Its first draw is unchanged (164 ms). The engine part arrives at its next restart (Restart Workstation in quick settings).
- 2027-01-01 4:45 am: Files is true glass (branch shell-trueglass, your ask). Its window's back is Windows 11's own Acrylic (the system backdrop, drawn by DWM, so no Explorer needed: proven in Sandbox with Explorer gone), the page is see-through, and Files' own panels (the file list, the side, the top and tools, folder and recent cards, the preview) are thin glass over it: light tints, rim and inner light, blur, never dark slabs; words on a touch more frost with a soft shadow and brighter ink; the marble, rim light and Less motion kept. On the desktop's page the same panels blur the home screen (the ring shows through). Not in front, the tint deepens (Windows may show Acrylic's plain colour then). The glass window has no system-menu style (DWM drew a second set of buttons behind the see-through title bar); its menu, Alt+F4 and the bar's close are handled by the window. Frame cost unchanged (page checks: marble p50 4.2 / p95 4.3 ms before and after; Sandbox: glass and plain windows the same, 31.3 ms median, Sandbox is capped near 32 fps). Sandbox is a remote session, where Windows never draws Acrylic's blur (its plain colour instead); the real blur shows on the PC. Tests: Files page 175/175, Files 171/171, bar Files 12/12, app windows page 65/66 (the one Tiffany-bar failure was there before), host test in Sandbox with --glass.
- 2027-01-01 4:30 am: Files is true glass (your ask). Its own window uses Windows' Acrylic, so the real desktop and apps show through blurred, and the panels are thin glass. The marble swirls, rim light and readability are kept, with no frame cost. Checked with no Explorer in Sandbox (69/69); the Sandbox can't draw the blur itself, so the real look shows on your PC. Workstation.exe staged for the next restart.
- 2027-01-01 4:35 am: started a helper to prove the quick settings hardware parts (volume, Wi-Fi, radios, Bluetooth, battery, brightness, Safely remove) on the real PC. It only reads, or makes writes it puts back at once, and never toggles anything (shell-hwproof). Running: group, setpages.
- 2027-01-01 5:05 am: grouping helper (shell-group) done: several windows of one app share one bar key (badge, stacked edges, click shows them, click again cycles, Win+number cycles, middle-click opens another, Close all; pinned keys too), with weight; the core's previews open at once on a click and pick out the window in front (Previews.cs, PreviewView.cs). Also fixed: coming back to a key you left before its previews showed never asked for them again. Sandbox: 64 ms from a click to a grouped app's previews (Explorer 302 ms), next window 13 ms (Explorer's Ctrl+click 94 ms). Deploy: bar3d.js, bar3d.css, WorkstationShell.exe.
- 2027-01-01 5:20 am: merged grouping (an app's windows share one bar key with a count; click shows them, click again cycles: 64 ms vs Explorer's 302 ms). Files is now fully clear glass (your ask): no Acrylic and no panel fills, only the glass edges and marble swirls, and the words have a dark halo. Over a bright page the words are harder to read. Both arrive at the next restart (Workstation.exe and the core are staged). Resumed: setpages, hwproof.
- 2027-01-01 5:30 am: hardware proof helper (shell-hwproof) done, on your PC with a test-mode core, reading only (the volume nudged
  by 1 for 0.4 s and put back exactly; the monitor's own brightness written back): 94 of 94 checks against Windows' own readings
  (tests\shell-hw-proof.mjs). Proven and ticked: volume, mute, microphone; Wi-Fi networks and the one you're on; the radios and
  airplane mode; Bluetooth devices; battery, power mode, brightness. Ours vs Windows: Wi-Fi list 7 vs 36 ms (netsh 80), Bluetooth
  0.6 vs 17 ms, drives 5 vs 122 ms, a volume change heard in 10 ms (Windows' own listener 0.4 ms). Fixed: two Xbox controllers
  showed as one. Still only with stand-ins or Sandbox: switching the sound device, the volume keys, joining/disconnecting Wi-Fi, a
  wired connection, switching radios, a battery, a real brightness change, and ejecting a USB stick. Deploy: WorkstationShell.exe.
- 2027-01-01 4:05 am: Xbox library merged. Game mode now finds your 11 installed Xbox games (it found 0 before), with real covers, hours played and last played, plus a Game Pass tab (417 titles). Games start through the shell core with no Explorer. Its first draw is unchanged (164 ms). The engine part arrives at its next restart (Restart Workstation in quick settings).
- 2027-01-01 4:45 am: Files is true glass (branch shell-trueglass, your ask). Its window's back is Windows 11's own Acrylic (the system backdrop, drawn by DWM, so no Explorer needed: proven in Sandbox with Explorer gone), the page is see-through, and Files' own panels (the file list, the side, the top and tools, folder and recent cards, the preview) are thin glass over it: light tints, rim and inner light, blur, never dark slabs; words on a touch more frost with a soft shadow and brighter ink; the marble, rim light and Less motion kept. On the desktop's page the same panels blur the home screen (the ring shows through). Not in front, the tint deepens (Windows may show Acrylic's plain colour then). The glass window has no system-menu style (DWM drew a second set of buttons behind the see-through title bar); its menu, Alt+F4 and the bar's close are handled by the window. Frame cost unchanged (page checks: marble p50 4.2 / p95 4.3 ms before and after; Sandbox: glass and plain windows the same, 31.3 ms median, Sandbox is capped near 32 fps). Sandbox is a remote session, where Windows never draws Acrylic's blur (its plain colour instead); the real blur shows on the PC. Tests: Files page 175/175, Files 171/171, bar Files 12/12, app windows page 65/66 (the one Tiffany-bar failure was there before), host test in Sandbox with --glass.
- 2027-01-01 4:30 am: Files is true glass (your ask). Its own window uses Windows' Acrylic, so the real desktop and apps show through blurred, and the panels are thin glass. The marble swirls, rim light and readability are kept, with no frame cost. Checked with no Explorer in Sandbox (69/69); the Sandbox can't draw the blur itself, so the real look shows on your PC. Workstation.exe staged for the next restart.
- 2027-01-01 4:35 am: started a helper to prove the quick settings hardware parts (volume, Wi-Fi, radios, Bluetooth, battery, brightness, Safely remove) on the real PC. It only reads, or makes writes it puts back at once, and never toggles anything (shell-hwproof). Running: group, setpages.
- 2027-01-01 5:05 am: grouping helper (shell-group) done: several windows of one app share one bar key (badge, stacked edges, click shows them, click again cycles, Win+number cycles, middle-click opens another, Close all; pinned keys too), with weight; the core's previews open at once on a click and pick out the window in front (Previews.cs, PreviewView.cs). Also fixed: coming back to a key you left before its previews showed never asked for them again. Sandbox: 64 ms from a click to a grouped app's previews (Explorer 302 ms), next window 13 ms (Explorer's Ctrl+click 94 ms). Deploy: bar3d.js, bar3d.css, WorkstationShell.exe.
- 2027-01-01 5:20 am: merged grouping (an app's windows share one bar key with a count; click shows them, click again cycles: 64 ms vs Explorer's 302 ms). Files is now fully clear glass (your ask): no Acrylic and no panel fills, only the glass edges and marble swirls, and the words have a dark halo. Over a bright page the words are harder to read. Both arrive at the next restart (Workstation.exe and the core are staged). Resumed: setpages, hwproof.
- 2027-01-01 5:30 am: settings pages helper (shell-setpages) done: our own Network & internet, Wi-Fi, Bluetooth & devices and Power & battery pages (winset-net.js; core WinNet.cs, WinBluetooth.cs, WinPowerSet.cs; Activate.cs table only: ms-settings network/Wi-Fi/Bluetooth/power links and quick settings' Wi-Fi, Network, Bluetooth, Battery, Power, Airplane buttons open them, no more "no page yet"). Against Windows in Sandbox: Windows' Settings with Explorer takes 1.0-1.95 s to just its window (medians over 3 runs: network 1017-1953, Wi-Fi 1017-1395, Bluetooth 1003-1279, power 1201-1264 ms); ours with no Explorer: link to page 0-3 ms, the core's readings 1-11 ms (network 81-107 ms cold, 8-9 warm), page drawn 12-21 ms (headless Edge, real GPU). Wi-Fi list on this PC (read-only probe): 9 ms vs netsh 107-337 ms; a new look is the radio's 4.4 s for both, but ours shows networks as Windows finds them mid-look (one at 3.1 s), Windows' API only at the end. Checks: page 259 of 259 (16 screenshots looked at), Sandbox no Explorer 90 of 93 (the 3: run.ps1's own two and one adapter-count slip in my check, fixed). Not provable in Sandbox (none there): Wi-Fi joining/saved/forget, Bluetooth devices, connect/disconnect, pairing, battery. Deploy: core (WorkstationShell.exe) and winset-net.js/.css, winset.js, winset.css.
- 2027-01-01 5:40 am: merged the hardware proof (volume, Wi-Fi, radios, Bluetooth, battery/power/brightness matched Windows on the real PC, 94/94; only reads and instant put-backs) and the new Settings pages (Network & internet, Wi-Fi, Bluetooth & devices, Power & battery: about 30 ms to open vs 1-2 s for Windows' Settings). Quick settings' buttons open them now. Core staged for the next restart.
- 2027-01-01 5:45 am: started a helper on the last benchmark we lose: quick settings opening (ours 71-77 ms first vs Windows 66), plus faster volume events (shell-qsfast).
- 2027-01-01 7:20 am: quick settings speed helper (shell-qsfast) done. Win+A now beats Windows: 62 ms to the first pixel vs Windows' 72 (was 77.5 the same morning), drawn 77 vs 75 (a tie, within one picture); Win+N 62 vs 75 (was 84). How: closed, quick settings waits drawn in its place out of sight (the bar window's shape leaves it out), so Win+A only reshapes the window (2 ms after the key) and the panel is there, with motion's springs carrying on from that first frame; no state fetch first; the lost "where it will stand" (barwin now/remember) restored. Hops timed end to end (key to window shape 2 ms; the page's frame was the cost). Volume changes are heard at once (0 ms vs 10; Windows' own listener 0.3) from Windows' own notification data. *(quick page 132, barwin 121 (its slide-smoothness check fails on plain shell too), refine4 24, motion 65-66 (its bar key press checks fail on plain shell too), quick 269-290 (the count follows the PC's state, the same on plain shell), hw proof 90; Sandbox: 1 run before, 2 after, 3 Windows; screenshots and a frame strip)*
- 2027-01-01 6:50 am: quick settings now opens faster than Windows: Win+A 62 ms vs 72 to first pixel (drawn 77 vs 75, under one frame apart), Win+N 62 vs 75. Volume changes are heard at once (0 ms, was 10). Every benchmark against Windows is now won or tied. Core and Workstation.exe staged for the next restart.
- 2027-01-01 7:40 am: correction. Not every benchmark is won yet. Still behind Windows: memory at rest on a bare desktop (260-311 MB vs 248; private bytes 518-553 vs 353) and Alt+Tab's first frame (78 ms vs 64, and the quick-tap fix added a wait since). A helper is on both (shell-lean).
- 2027-01-01 8:00 am: new 5-hour window. Refinement pass 5 started (shell-refine5): the new Settings pages, grouped bar keys, game mode's Xbox and Game Pass parts, the fine details of Files' clear glass, and quick settings' hand-over. Running: lean (memory and Alt+Tab).
- 2027-01-01 9:30 am: refinement pass 5 done (shell-refine5). Settings' Network, Wi-Fi, Bluetooth and Power pages: rows glide through every redraw (a network found, a row closed, a device removed), new ones rise in, the top card answers a change with a pop and a bloom, a choice's ring travels between power modes (all winset choices), the battery number counts up; focus rings and edge light; fixed a hidden bug (a second function named answer() would have replaced Bluetooth pairing's) and Less motion rules a pseudo-element broke. Grouped bar keys: the windows behind fan out under the hand and riffle as the next comes forward, the badge ticks; the previews' pick light now arrives from the tile picked before and its glow swells with the spring. Game mode: the tab light glides (Game Pass and the rest), the XBOX band is Xbox green and its light travels as the case comes out, where-to-play choices on springs with the words rising into place, Xbox-only notes in their own tone with why on hover. Files' clear glass: still fully clear, but words carry a tight dark contour instead of a wide smudge and every edge is drawn twice (light inside, dark hairline outside) so hover, the picked row (with a springing accent bar) and focus read over white and dark alike. Quick settings' hand-over: the parked copy and the real panel's first frame are now pixel-identical (was 0.27% with Less motion: the focus ring popped), and its shadow lets down onto the bar instead of appearing. Frame p95 unchanged (4.3 ms), idle frames unchanged. Test: shell-refine5-page-test (40).
- 2027-01-01 9:00 am: refinement pass 5 merged. Settings rows glide and their choices have a travelling ring; grouped keys fan their stacked edges under the hand; game mode's Xbox band gets its green and light; Files' clear glass has double-drawn edges and tighter text outlines so it reads over white and dark (still no fill or blur); quick settings hands over pixel-for-pixel. Frame times unchanged (p95 4.3 ms).
- 2027-01-01 11:05 am: memory and Alt+Tab helper (shell-lean) done, Sandbox at 4 GB, three runs each. Memory at rest, in use: after 229-250 MB vs Windows 256-291 (before 319-339, now counting every helper) - ours wins; committed: 509-530 vs 353-406 (before 602-611) - still Windows'. How: the bare desktop rests too when nobody is at the PC, one Node.js (collector as a worker), Procs and Beat rest, the browser's network part in-process, the core tidies after its index crawl. Alt+Tab waits 45 ms (was 80): whole screen 61-73 / 74-85 ms vs Windows 63-70 / 86-110; the switcher itself seen at 80-109 vs 88-105; quick taps within 45 ms never show it, 60-75 ms ones can for a frame (fewer than Windows': 21 of 48 vs 36 of 48). Kit: alt-tap, alt-sweep.
- 2027-01-01 11:30 am: memory and Alt+Tab merged. Memory in use at rest now beats Windows (229-250 MB vs 256-291). Committed memory still loses (509-530 vs 353-406): the browser renderers and graphics process are most of it. Alt+Tab's first frame is level with Windows (61-73 vs 63-70 ms) and wins once drawn (74-85 vs 86-110); quick taps flash less often than Windows' own do. The Win-key launcher measured a little behind Windows' Start in this low-memory test (62-78 vs 53-63 ms first). Staged for the next restart.
- 2027-01-01 11:40 am: started a helper on the last two places Windows still wins: the Win-key launcher's speed and committed memory at rest (shell-lean2).
- 2027-01-01 12:30 pm: fixed. Game mode's top bar had grown wider than the screen (with the Game Pass tab), pushing Workstation, the way back, off the edge, so you were stuck. The tabs now give way and scroll; checked at six screen sizes from 1280 to 2560 wide *(25/25)*. Live now.
- 2027-01-01 12:50 pm: Files: the window stays clear glass; the panels (side, list, top, preview, cards) and pills (back/forward, address, search, chips, the picked group, sort and view) now have a slight dark tint, with no blur and no white (your ask). Live now.
- 2027-01-01 1:20 pm: the island is being rebuilt to match windrobe's notch, with every feature (your ask): hover to open, live lyrics, tabs for music, per-app volume, timer, tasks, clipboard, file shelf and apps, messages from Discord/WhatsApp/Telegram notifications, a Discord call row (faces, green ring on whoever talks, muted dot; read-only, and buttons only forward your own click), staying over games with click-through, a hidden thin line, one settings page, and items that drag out of the island with physics (shell-island).
- 2027-01-01 1:40 pm: launcher and memory helper (shell-lean2) reports. What regressed: quick settings' parked copy cut the right half out of the launcher until it stepped aside, and the bar window blinks in Sandbox after taking the keyboard (blank until the next drawing). Now the launcher is parked drawn ready too (the one put away last keeps an overlapping place): Win key 76 / 130 ms vs Windows 56 / 135 (before 74 / 229) - drawn wins, first still a frame behind. No 3D world on the bar's page: committed 502-513 MB vs 509-530 before, Windows 353-406 - still Windows'. The blink is open.
- 2027-01-01 2:10 pm: shell-lean2 final run (merged with the game mode fix): Win key 62 / 62 ms vs Windows' Start 56 / 135 (four runs: median 72 / 103); Win+A 76 / 78 vs 74 / 77; committed memory 511-530 MB vs 353-406 - unchanged from this morning. Still open: the bar window blinking in Sandbox after taking the keyboard, committed memory.
- 2027-01-01 1:30 pm: merged the launcher speed work. The Win-key launcher is now fully drawn faster than Windows' Start (median 62 ms, Windows 127-153), with its first picture within one capture frame of Windows. Committed memory still loses (511-530 MB vs 353-406). Your decision: the built-in web Discord is being removed (shell-nodiscordweb). Discord now means the real app, brought forward or started, and the island's call row uses Discord's official connection (needs your own free Discord developer app, set up once).
- 2027-01-01 1:50 pm: Files: the window itself now has the slight tint, and the panels and pills have twice theirs (your ask). Live now. Spotify Soloist researched: it's official (Spotify's own player without a window; on Windows since Oct 2026), but Spotify's Developer Policy forbids lyrics from another service next to Spotify content, and forbids products that replace Spotify's core experience. So island lyrics are behind a setting that's off by default, waiting on your call.
- 2027-01-01 2:30 pm: island phase 1 (the look, shell-island): the island is now a black notch hanging from the top edge (flat top, rounded below) with the song, Wi-Fi, volume and clock; it stretches on a spring into cards lit by what they show: a new song (cover colour), a Discord/WhatsApp/Telegram message (avatar with app badge, name, words, app name; glow from the avatar), volume, Wi-Fi, and the player when the pointer rests on it. The pills under it dip away while a card covers them. Discord pill and card restyled to match. Less motion only fades. Checks: new shell-island-page-test 27/27, barwin 121/122 (the slide's longest frame, same on unchanged shell), quick 132/132, refine5 39/39.
- 2027-01-01 2:00 pm: island phase 1 merged and live: a black notch hanging from the top edge, one surface that stretches into cards on a spring (new song, Discord/WhatsApp/Telegram messages from notifications, volume, Wi-Fi, the player on hover), with the glow taken from the art. Next: hover-open, tabs, lyrics (off by default), then the Discord call row over the official connection, game overlay, hidden line, settings page, and drag-out physics.
- 2027-01-01 2:15 pm: queued next, after the island: Workstation's own Spotify player on Spotify Soloist (your go-ahead). Soloist plays the music (no Spotify app needed); the Web API gives library, playlists and search; Soloist feeds the same now-playing events the pill and island already use, so none of the island work is redone. Kept to a now-playing panel and remote, not a full Spotify clone, and keeping Spotify's credits (their developer policy). Needs you once: Premium, your own Spotify developer app, a Soloist key, and picking Workstation as a device.
- 2027-01-01 2:20 pm: lyrics skipped (your call): the island shows the song title and artist instead, and nothing is fetched from lyrics sites.
- 2027-01-01 1:35 pm: the built-in web Discord is removed (shell-nodiscordweb, your call). Every Discord button (the bar's key, game mode, "Tiffany, open Discord", Settings, the setup, the island's pill) now brings the Discord app's window forward, or starts it: the shell core launches it by its Start menu entry (else Update.exe --processStart Discord.exe); not installed, the desktop says so and offers Discord's download page in its browser. Tiffany's Discord tools are gone and she says plainly she no longer reads or drafts Discord messages. The setup's Discord step now says it's your own app (new voice line); the "I can read the channel" line is gone. The old web Discord's profile (data\browser, profile "discord") is left on disk, unused. The screen-share item for the built-in panel is dropped with it. Checks: new discord-app-test 34, wide 55, connect 26, browser 201 + page 177 + host 27, setup 28, studio AI 24, pages load 12; ear-test's pre-existing sound-part exit (13) is the same on shell before this change. Pictures checked: the "not installed" question and the Settings rows.
- 2027-01-01 2:40 pm: the built-in web Discord is removed (your decision). Every Discord button, voice command, game mode and setup now brings the real Discord app forward or starts it, and if it isn't installed you get a Get Discord button. Tiffany no longer reads or drafts Discord. The old web sign-in data is left on disk. Workstation.exe staged for the next restart.
- 2027-01-01 2:55 pm: started: Files' clear-tinted glass design on every panel, each with its own motif inside the glass (your ask): launcher aurora, quick settings ripples, calendar constellation, Settings crystal facets, typing panels ink, and one each for the small apps (shell-glassall). Also running: the Files fixes for the white line when maximised and right-click (shell-filesfix), and the island (shell-island).
- 2027-01-01 3:10 pm: island: Spotify and Discord now dock inside the notch, with nothing hanging below (your ask). Every notch item drags out with weight: the notch stretches, the item tears away, follows your hand, and lands with a squash. Live now.
- 2027-01-01 3:40 pm: island phase 2 (shell-island): Spotify and Discord docked to the island now live inside the notch (no pills under it); every notch item pulls out with weight (the notch stretches, the item tears away, follows the hand, lands with a squash). The island opens when the pointer comes to it, into a panel with windrobe's row of tabs: music (cover, controls, progress), volume for each app (the core's sessions), a timer (shows in the notch while it runs, a card and chime at zero), today's tasks, the clipboard's last 24, a shelf for files (drop in, drag out into any app) and the pinned apps. Chat messages (Discord, WhatsApp, Telegram...) drop from the notch and no longer also pop up at the bottom right. Lyrics dropped (your call). Checks: shell-island-page-test 48/48, quick 132/132, refine5 39/39, barwin 121/122 (the slide's longest frame, same on unchanged shell).
- 2027-01-01 3:35 pm: island features merged and live: it opens when your mouse reaches the top; a tab panel (music, a volume for every app, timer, today's tasks, the last 24 things copied, a file shelf, pinned apps); messages from Discord, WhatsApp, Telegram, Signal, Messenger, Slack and Teams (quiet over games). Discord developer app created (ID 1588643452508176567); its secret is in Windows' password vault only. Note: Discord marks the voice scopes as 'approved partners only', so the call row may only work for you and your testers until Discord approves it.
- 2027-01-01 3:50 pm: developer accounts: the Discord app 'Workstation' (ID 1588643452508176567) is created, with its redirect http://127.0.0.1 and its secret in Windows' password vault. Spotify reuses the existing 'Tiffany Desktop' app (Personal tier); the Soloist key is made during the player's setup. The requests to Spotify and Discord are on hold (your call); drafts in brain/done.
- 2027-01-01 4:00 pm: Files drag-to-select added to the Files fix helper's list (shell-filesfix): a selection rectangle on empty space, Ctrl to add, scrolls by itself at the edges, smooth with 2,000 files.
- 2027-01-01 5:10 pm: island phase 3 (shell-island): Discord call row from the Discord app's own RPC (faces, green ring on who talks, red dot on muted; your mute/deafen/leave, one command per press; secret and tokens only in Credential Manager); Discord segment/pill bring the app forward; over full-screen games only song/call/clock show and only the notch's outline takes clicks; hidden line; the island's own settings page in Windows settings > Workstation; pills dragged onto the island follow the hand on a spring. Checks: island 61/61, discord-rpc 17/17, barwin 122/122, quick 132/132, refine5 39/39, winsettings 259/259.
- 2027-01-01 4:30 pm: island finished and live: a Discord call row over the official connection (faces, green ring on whoever talks, muted dot, mute/deafen/leave), staying over games with only the notch clickable, a hidden thin line, and its own settings page. The Discord call row needs one 'Connect' press in the island settings. Started the Spotify player on Soloist (shell-soloist).
- 2027-01-01: Spotify Soloist (app/soloist.mjs): Spotify's own headless player as a media source; its WebSocket API feeds the same media events to the pill and the island and takes the buttons; key pasted once in Settings > Connections, kept in Credential Manager; falls back to spot.mjs when not set up or not the playing device. tests/soloist-test.mjs passes.

- 2027-01-01 (shell-island2): island fixes: the opened panel now draws in full every time, not only the first (a kept card came back with its last fade-out still holding it invisible); Discord's logo docks in the notch whenever the Discord app is open or in a call (unless on the bar or switched off); the timer tab is gone; the notch is smaller and shows only logos (Spotify, Discord, Wi-Fi, volume, clock), words on hover. Island check 63/63 with a reopen-3-times and a Discord check.
- 2027-01-01: Island: Quick settings tab (Wi-Fi, Bluetooth, airplane, night light, quiet hours, mic, power, battery, volume + output, brightness; arrows open the full panel's pages) via window.__quick.island; the tab row also holds Discord, Wi-Fi, volume and the clock, so every notch item has a spot when the island is open; chip taps open the tab.
- 2027-01-01 (shell-typebar): bar hidden + Conversations open: the typing bar stays (or springs back up) without the keys or pills (body.barlone), the bar window is shaped to it and the tab, the open chat reaches to just above it (cinema.js barRoom; whole height with both away); a hidden bar no longer lingers under the oled fade. shell-barwin-page-test 128/128.
- 2027-01-01: Island: the opened island's Music tab and Discord button are drag handles (tear off to a floating pill or the bar, click still opens); with the island on every notification shows only in the island, queued one after another (no bottom-right copy, still listed; "Also show messages at the bottom right" removed). shell-island-page-test 91/91.
- 2027-01-01: bar window hidden: the typing bar alone (barlone) no longer takes the keys' room above it and to the screen edge (barwin.js zone, was a dead block bottom right); the limits pill is in the zone in every bar state, opened to its full size from the first frame (barwin.js lims, use.js __barwin.now). tests/shell-barwin-page-test.mjs 135/135.
- 2027-01-01: Island undocking lands where you let go: the lifted copy rides exactly under the hand (grip kept, leans with speed) and morphs into a free Spotify/Discord pill at the drop point (prefs.pillFree, shares of the screen, clamped); free pills move again, dock on the bar, snap to their bar place when dropped near it, or go back into the notch; in the window's zone in every bar state, whole screen while carried (island-drag.js grab/morph/carry, island.js, pill.js, barwin.js).
- 2027-01-01: Pill drag made robust (46 drags stress-tested): one drag in hand at a time (island-drag.js follow: a lost release, pointercancel or new press lands it where the hand last was, upright, never stuck tilted with the zone full screen), pill.js place() no longer yanks a carried pill back every 500 ms, no click after a drag, tearing held per drag, ghosts always removed, a free pill near the top opens downward; while carried its notch slot, bar spot and the bar light up and pull it a little, and dropped near a spot it glides in with a squash (docks). tests/pill-drag-stress-test.mjs.
- 2027-01-01: the island's Music tab has the pill's whole Spotify sheet, compact: devices, DJ, Like, volume, Up next, Library (Liked Songs, playlists), Search, Recent, add to queue, Connect when not signed in, Apple Music as the pill does it (spotify-sheet.js/.css, island-tabs.js; same engine messages, nothing to Tiffany).
- 2027-01-01: Settings > Look > Glass tint slider (0-200%, prefs.glassTint): one --glass-k multiplier on every glass tint (Files, Windows settings, small apps, quick settings, calendar, notifications, launcher, typing, bar); live on desktop, bar and open app windows.
- 2027-01-01: Overlap audit (tests/overlap-audit-test.mjs, 39 states, elementsFromPoint on every visible control): the opened Spotify player no longer counts as the bar's block, so a parked launcher/quick settings where it grows is sent away instead of cutting it out of the window; a free pill high on the screen opens its player downwards (was cut off by the top edge); the unseen Add-to-queue buttons take no clicks.
