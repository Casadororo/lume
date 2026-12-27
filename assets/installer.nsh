!macro customUnInstall
  ${ifNot} ${isUpdated}
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\lume.cmd"
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\lume"
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\vitrine.cmd"
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\vitrine"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Lume"
  ${endIf}
!macroend
