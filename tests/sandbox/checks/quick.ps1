# Names start with qs_ so nothing of run.ps1 (its pipe reader $r, writer $w, $a, $k...) is overwritten.
# Quick settings with no Explorer, for real (run by run.ps1 inside Windows Sandbox while our core is the shell): volume, mute,
# the sound device, the volume keys and power mode are really changed here, then put back exactly as they were.
# The Sandbox has networking switched off and no Wi-Fi or Bluetooth radios, so those are only read.
$qs_a = Ask @{ do = 'hello' }; Check 'the quick settings part is loaded' ($qs_a.data.parts -contains 'quick')
$qs_s = Ask @{ do = 'quick.state' }; Check 'quick.state answers in the real shell' ($qs_s.ok -and $qs_s.data.test -eq $false)
$qs_st = $qs_s.data
function QsState { (Ask @{ do = 'quick.state' }).data }
function QsSaid([string]$what, [scriptblock]$f) { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq 'quick.changed' -and $_.data.what -eq $what -and (& $f $_.data) }) }

# Sound: volume, mute, microphone mute, the default device.
$qs_out = $qs_st.sound.output
if (-not $qs_out) { Note 'sound: the Sandbox has no speakers here; sound changes not tried' }
else {
    $qs_v0 = [int]$qs_out.volume; $qs_m0 = [bool]$qs_out.muted; $qs_id0 = $qs_out.id
    Note "sound: $($qs_out.name), volume $qs_v0, muted $qs_m0, $(@($qs_st.sound.outputs).Count) outputs"
    $qs_to = if ($qs_v0 -gt 50) { $qs_v0 - 20 } else { $qs_v0 + 20 }
    $script:events.Clear(); $qs_a = Ask @{ do = 'sound.set'; volume = $qs_to }
    Check 'sound.set changes the volume for real' ($qs_a.ok -and -not $qs_a.data.dry -and (QsState).sound.output.volume -eq $qs_to)
    Check 'and a quick.changed sound event says so' (WaitFor { QsSaid 'sound' { param($d) $d.sound.output.volume -eq $qs_to } } 5)
    $qs_a = Ask @{ do = 'sound.set'; mute = (-not $qs_m0) }; Check 'sound.set mutes and unmutes' ($qs_a.ok -and (QsState).sound.output.muted -eq (-not $qs_m0))
    $qs_a = Ask @{ do = 'sound.set'; mute = $qs_m0; volume = $qs_v0 }
    $qs_n = (QsState).sound.output; Check 'volume and mute are put back as they were' ($qs_a.ok -and $qs_n.volume -eq $qs_v0 -and $qs_n.muted -eq $qs_m0)

    # The volume keys: without Explorer, only we answer them.
    $qs_a = Ask @{ do = 'sound.set'; volume = 50; mute = $false }; $script:events.Clear()
    [U]::Keys([byte[]](0xAF)); Start-Sleep -Milliseconds 800; $qs_n = (QsState).sound.output
    Note "volume up key: 50 -> $($qs_n.volume)"
    Check 'the volume up key raises the volume by 2, once' ($qs_n.volume -eq 52)
    Check 'and tells the screen a key was pressed (for its volume popup)' (QsSaid 'sound' { param($d) $d.key -eq 'up' })
    [U]::Keys([byte[]](0xAE)); Start-Sleep -Milliseconds 800; Check 'the volume down key lowers it' ((QsState).sound.output.volume -eq 50)
    [U]::Keys([byte[]](0xAD)); Start-Sleep -Milliseconds 800; Check 'the mute key mutes' ((QsState).sound.output.muted -eq $true)
    [U]::Keys([byte[]](0xAD)); Start-Sleep -Milliseconds 800; Check 'and unmutes' ((QsState).sound.output.muted -eq $false)
    $qs_a = Ask @{ do = 'sound.set'; mute = $qs_m0; volume = $qs_v0 }

    # The default device: switch to another and back, or (only one) set the same one again.
    $qs_other = @($qs_st.sound.outputs) | Where-Object { $_.id -ne $qs_id0 } | Select-Object -First 1
    if ($qs_other) {
        $qs_a = Ask @{ do = 'sound.set'; device = $qs_other.id }; Check 'sound.set switches the output device' ($qs_a.ok -and (WaitFor { (QsState).sound.output.id -eq $qs_other.id } 5))
        $qs_a = Ask @{ do = 'sound.set'; device = $qs_id0 }; Check 'and switches back' ($qs_a.ok -and (WaitFor { (QsState).sound.output.id -eq $qs_id0 } 5))
    } else {
        # With one device it already plays everything, so there is nothing to switch: the answer says so (already) rather than
        # asking Windows to switch to a device it already uses (Remote Audio, the Sandbox's only one, refuses: "Element not found").
        # Switching for real is only checked with two devices (above).
        $qs_a = Ask @{ do = 'sound.set'; device = $qs_id0 }; Check 'making the only device the default again works (it already is: nothing to switch)' ($qs_a.ok -and $qs_a.data.already -eq $true -and (QsState).sound.output.id -eq $qs_id0)
        if (-not $qs_a.ok) { Note "device switch: $($qs_a.error)" }
    }
    $qs_n = (QsState).sound.output; Check 'sound is left exactly as found' ($qs_n.id -eq $qs_id0 -and $qs_n.volume -eq $qs_v0 -and $qs_n.muted -eq $qs_m0)
}
$qs_in = $qs_st.sound.input
if ($qs_in) {
    $qs_im = [bool]$qs_in.muted
    $qs_a = Ask @{ do = 'sound.set'; mic = (-not $qs_im) }; Check 'the microphone can be muted' ($qs_a.ok -and (QsState).sound.input.muted -eq (-not $qs_im))
    $qs_a = Ask @{ do = 'sound.set'; mic = $qs_im }; Check 'and put back' ((QsState).sound.input.muted -eq $qs_im)
} else { Note 'sound: no microphone in the Sandbox' }

# Network: networking is off in the Sandbox.
$qs_wf = $qs_st.wifi; Note "wifi: present $($qs_wf.present), state $($qs_wf.state), why $($qs_wf.why); net $($qs_st.net.kind), internet $($qs_st.net.internet)"
Check 'with networking off, the network shows as none' ($qs_st.net.kind -eq 'none')
Check 'Wi-Fi is read without an error' ($qs_wf.present -is [bool] -and ($qs_wf.present -or $qs_wf.why -in 'no-adapter', 'no-service'))
$qs_a = Ask @{ do = 'wifi.list' }
Check 'wifi.list answers, with its list of networks' ($qs_a.ok -and $null -ne $qs_a.data.networks) <# "-ne $null" on the left of an empty list gives an empty list, which reads as false #>
if (-not $qs_wf.present) { Check 'with no Wi-Fi, the list is empty and says why' ($qs_a.ok -and @($qs_a.data.networks).Count -eq 0 -and $qs_a.data.present -eq $false -and $qs_a.data.why -in 'no-adapter', 'no-service') }
if (-not $qs_wf.present) { $qs_a = Ask @{ do = 'wifi.connect'; profile = 'x' }; Check 'joining Wi-Fi with no Wi-Fi is refused plainly' ($qs_a.ok -eq $false -and $qs_a.error -match 'Wi-Fi') }

# Radios, airplane mode, Bluetooth: read only (the Sandbox has none of these radios).
$qs_r = $qs_st.radios; Note "radios: wifi $($qs_r.wifi), bluetooth $($qs_r.bluetooth), airplane $($qs_r.airplane) ($($qs_r.airplaneFrom)); paired Bluetooth devices: $(@($qs_st.bluetooth.devices).Count)"
Check 'radios are read with no Explorer' ($qs_r -ne $null -and $qs_r.wifi -in 'on', 'off', 'disabled', 'none', 'unknown')
if ($qs_r.bluetooth -eq 'none') { $qs_a = Ask @{ do = 'radio.set'; kind = 'bluetooth'; on = $true }; Check 'turning on a Bluetooth radio that is not there is refused plainly' ($qs_a.ok -eq $false -and $qs_a.error -match 'Bluetooth') }

# Battery and power mode.
$qs_b = $qs_st.battery; Note "battery: present $($qs_b.present), $($qs_b.percent)%, plugged $($qs_b.plugged), saver $($qs_b.saver)"
Check 'the battery is read' ($qs_b.present -is [bool])
$qs_p = $qs_st.power; Note "power: plan $($qs_p.plan), mode $($qs_p.mode), can change $($qs_p.canChange)"
Check 'power mode is read' ($qs_p.mode -in 'efficiency', 'balanced', 'performance', 'other')
if ($qs_p.canChange) {
    $qs_pm0 = $qs_p.mode; $qs_pm = if ($qs_pm0 -eq 'performance') { 'efficiency' } else { 'performance' }
    $qs_a = Ask @{ do = 'power.mode'; mode = $qs_pm }; Check "power mode can be set ($qs_pm)" ($qs_a.ok -and (QsState).power.mode -eq $qs_pm)
    if ($qs_pm0 -in 'efficiency', 'balanced', 'performance') { $qs_a = Ask @{ do = 'power.mode'; mode = $qs_pm0 }; Check 'and set back as it was' ($qs_a.ok -and (QsState).power.mode -eq $qs_pm0) }
    else { Note "power mode was '$qs_pm0' (not one of the three); left on $qs_pm" }
} else { $qs_a = Ask @{ do = 'power.mode'; mode = 'balanced' }; Check 'power mode with a non-Balanced plan is refused plainly' ($qs_a.ok -eq $false -and $qs_a.error -match 'Balanced') }

# Brightness and night light.
$qs_scr = @($qs_st.brightness.screens); Note ("screens: " + (($qs_scr | ForEach-Object { "$($_.name) ($($_.kind)) supported $($_.supported) $($_.value)" }) -join '; '))
Check 'screens are listed for brightness' ($qs_scr.Count -ge 1)
$qs_one = $qs_scr | Where-Object { $_.supported } | Select-Object -First 1
if ($qs_one) {
    $qs_bv = [int]$qs_one.value; $qs_bt = if ($qs_bv -gt 50) { $qs_bv - 20 } else { $qs_bv + 20 }
    $qs_a = Ask @{ do = 'brightness.set'; screen = $qs_one.id; value = $qs_bt }
    Check 'brightness can be set' ($qs_a.ok -and (WaitFor { $qs_x2 = (Ask @{ do = 'quick.state'; fresh = $true }).data.brightness.screens | Where-Object { $_.id -eq $qs_one.id }; [Math]::Abs($qs_x2.value - $qs_bt) -le 1 } 8))
    $qs_a = Ask @{ do = 'brightness.set'; screen = $qs_one.id; value = $qs_bv }; [void](WaitFor { $qs_x2 = (Ask @{ do = 'quick.state'; fresh = $true }).data.brightness.screens | Where-Object { $_.id -eq $qs_one.id }; [Math]::Abs($qs_x2.value - $qs_bv) -le 1 } 8)
} else {
    $qs_x = $qs_scr | Select-Object -First 1
    if ($qs_x) { $qs_a = Ask @{ do = 'brightness.set'; screen = $qs_x.id; value = 50 }; Check 'a screen without brightness control says not supported' ($qs_a.ok -eq $false -and $qs_a.error -match 'not supported') }
}
Note "night light: $($qs_st.nightLight.on)"

# Settings links open with no Explorer.
Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue; $script:events.Clear()
$qs_t0 = Get-Date; $qs_a = Ask @{ do = 'quick.open'; page = 'sound' }; $qs_ms = [int]((Get-Date) - $qs_t0).TotalMilliseconds
# With no Explorer Windows can't show Settings (see apps.ps1), so the sound page opens Windows' older Sound window instead.
$qs_win = $null; [void](WaitFor { $script:qs_win = @((Ask @{ do = 'windows' }).data) | Where-Object { $_.title -eq 'Sound' } | Select-Object -First 1; [bool]$script:qs_win } 15)
Check 'quick.open opens Windows'' sound settings without Explorer (the Sound window, as Settings can''t show)' ($qs_a.ok -and $qs_a.data.opened -eq 'mmsys.cpl' -and [bool]$qs_win)
Check 'and answers at once (under 3 s)' ($qs_ms -lt 3000)
$qs_lo = $null; [void](WaitFor { [void](Ask @{ do = 'hello' }); $script:qs_lo = @($script:events) | Where-Object { $_.ev -eq 'apps.launched' -and $_.data.from -eq 'quick' } | Select-Object -Last 1; [bool]$script:qs_lo } 30)
Check 'and the start is reported as working, with the window''s process id (apps.launched)' ($qs_lo -and $qs_lo.data.ok -eq $true -and $qs_lo.data.app -eq 'mmsys.cpl' -and $qs_win -and $qs_lo.data.pid -eq $qs_win.pid)
Note "quick.open: answered in $qs_ms ms, opened $($qs_a.data.opened), pending $($qs_a.data.pending); reported ok $($qs_lo.data.ok) pid $($qs_lo.data.pid) after $($qs_lo.data.ms) ms, error $($qs_lo.data.error); window pid $($qs_win.pid)"
if ($qs_win) { [void](Ask @{ do = 'window.close'; hwnd = $qs_win.hwnd }) }; Start-Sleep 1
Check 'and it closes again' (-not (@((Ask @{ do = 'windows' }).data) | Where-Object { $_.title -eq 'Sound' }))
Stop-Process -Name SystemSettings -Force -ErrorAction SilentlyContinue

# Left as found.
$qs_end = QsState
if ($qs_out) { Check 'at the end, sound is as it was' ($qs_end.sound.output.id -eq $qs_id0 -and $qs_end.sound.output.volume -eq $qs_v0 -and $qs_end.sound.output.muted -eq $qs_m0) }
Check 'at the end, the power mode is as it was' ($qs_end.power.mode -eq $qs_p.mode -and $qs_end.power.planId -eq $qs_p.planId)
