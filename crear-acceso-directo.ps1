$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut("$env:USERPROFILE\Desktop\MARB Voice.lnk")
$Shortcut.TargetPath = "$PSScriptRoot\iniciar.bat"
$Shortcut.WorkingDirectory = $PSScriptRoot
$Shortcut.IconLocation = "C:\Windows\System32\mmres.dll,0"
$Shortcut.Description = "MARB Voice - Generador de Voz"
$Shortcut.WindowStyle = 1
$Shortcut.Save()
Write-Host "Acceso directo creado en el Escritorio." -ForegroundColor Green
