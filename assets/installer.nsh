; versions 1.4 to 1.8 told Windows whom to call from a notice; there are no notices any more
!macro customInstall
  DeleteRegKey HKCU "Software\Classes\CLSID\{8C0B7F0E-57C5-4B7A-9A57-5D1B1C6E9F01}"
!macroend

; the command goes only when it is the one of this app: the third line of its .cmd says so
!macro removeCommand NAME
  ClearErrors
  FileOpen $0 "$LOCALAPPDATA\Microsoft\WindowsApps\${NAME}.cmd" r
  ${ifNot} ${errors}
    FileRead $0 $1
    FileRead $0 $1
    FileRead $0 $1
    FileClose $0
    StrCpy $1 $1 24
    ${if} $1 == "set ELECTRON_RUN_AS_NODE"
      Delete "$LOCALAPPDATA\Microsoft\WindowsApps\${NAME}.cmd"
      Delete "$LOCALAPPDATA\Microsoft\WindowsApps\${NAME}.exe"
      Delete "$LOCALAPPDATA\Microsoft\WindowsApps\${NAME}"
    ${endIf}
  ${endIf}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    !insertmacro removeCommand "lume"
    !insertmacro removeCommand "vitrine"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Lume"
  ${endIf}
!macroend
