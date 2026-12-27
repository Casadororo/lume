; versions 1.4 to 1.8 told Windows whom to call from a notice; there are no notices any more
!macro customInstall
  DeleteRegKey HKCU "Software\Classes\CLSID\{8C0B7F0E-57C5-4B7A-9A57-5D1B1C6E9F01}"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\lume.cmd"
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\lume"
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\vitrine.cmd"
    Delete "$LOCALAPPDATA\Microsoft\WindowsApps\vitrine"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Lume"
  ${endIf}
!macroend
