!macro customUnInstall
  ${ifNot} ${isUpdated}
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\lume.cmd"
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\lume"
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\vitrine.cmd"
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\vitrine"
  ${endIf}
!macroend
