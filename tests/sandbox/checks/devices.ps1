# Background jobs with no Explorer (run by run.ps1 inside Windows Sandbox). A small virtual drive is plugged in and taken out,
# as a USB stick would be. Names start with dv_ so nothing of run.ps1 is overwritten.
$dv_vhd = 'C:\ws\run\dv-test.vhdx'; $dv_in = "$env:TEMP\dv-in.txt"; $dv_out = "$env:TEMP\dv-out.txt"
Set-Content $dv_in "create vdisk file=$dv_vhd maximum=64 type=expandable`r`nselect vdisk file=$dv_vhd`r`nattach vdisk`r`ncreate partition primary`r`nformat quick fs=fat32 label=WSTEST`r`nassign letter=T" -Encoding ascii
Set-Content $dv_out "select vdisk file=$dv_vhd`r`ndetach vdisk" -Encoding ascii
$script:events.Clear(); diskpart /s $dv_in | Out-Null
New-Item -ItemType Directory -Force 'T:\DCIM' | Out-Null; Set-Content 'T:\DCIM\photo.jpg' 'x'
[void](WaitFor { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq 'drive.added' -and $_.data.letter -eq 'T' }) } 15)
$dv_add = @($script:events) | Where-Object { $_.ev -eq 'drive.added' -and $_.data.letter -eq 'T' } | Select-Object -First 1
Check 'a drive plugged in is told to the screen' ([bool]$dv_add)
Check 'with its name and kind' ($dv_add -and $dv_add.data.label -eq 'WSTEST')
$dv_list = (Ask @{ do = 'drives' }).data; Check 'it is in the drives list' ([bool](@($dv_list) | Where-Object { $_.letter -eq 'T' }))
Check 'its photos folder is seen, so the screen can offer to import them' ([bool](@($dv_list) | Where-Object { $_.letter -eq 'T' -and @($_.has) -contains 'pictures' }))
diskpart /s $dv_out | Out-Null
Check 'taking it out is told too' (WaitFor { [void](Ask @{ do = 'hello' }); [bool](@($script:events) | Where-Object { $_.ev -eq 'drive.removed' -and $_.data.letter -eq 'T' }) } 15)
Check 'and no Explorer window opened for it' (-not (Get-Process explorer -ErrorAction SilentlyContinue))
Remove-Item $dv_vhd, $dv_in, $dv_out -Force -ErrorAction SilentlyContinue
$dv_s = (Ask @{ do = 'screens' }).data; Check 'the screens list answers with no Explorer' (@($dv_s).Count -ge 1)
