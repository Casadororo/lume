; versions 1.4 to 1.8 told Windows whom to call from a notice; there are no notices any more
!macro customInstall
  ; the installer leaves a copy of itself for a kind of update that this app does not make (see app/update.mjs): 113 MB for nothing
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  RMDir "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
  DeleteRegKey HKCU "Software\Classes\CLSID\{8C0B7F0E-57C5-4B7A-9A57-5D1B1C6E9F01}"
!macroend

; the command goes only where it is the one of this app: a line of each text says so, and a number in the program (see command.cs)
!macro removeText FILE LINE START LENGTH
  ClearErrors
  FileOpen $0 "${FILE}" r
  ${ifNot} ${errors}
    StrCpy $1 ""
    FileRead $0 $1
    FileRead $0 $1
    !if ${LINE} == 3
      FileRead $0 $1
    !endif
    FileClose $0
    StrCpy $1 $1 ${LENGTH}
    ${if} $1 == "${START}"
      Delete "${FILE}"
    ${endIf}
  ${endIf}
!macroend
!macro removeCommand NAME
  !insertmacro removeText "$LOCALAPPDATA\Microsoft\WindowsApps\${NAME}.cmd" 3 "set ELECTRON_RUN_AS_NODE" 24
  !insertmacro removeText "$LOCALAPPDATA\Microsoft\WindowsApps\${NAME}" 2 "ELECTRON_RUN_AS_NODE" 20
  ClearErrors
  GetDLLVersion "$LOCALAPPDATA\Microsoft\WindowsApps\${NAME}.exe" $0 $1
  ${ifNot} ${errors}
    ${if} $0 == 458758
    ${andIf} $1 == 5570637
      Delete "$LOCALAPPDATA\Microsoft\WindowsApps\${NAME}.exe"
    ${endIf}
  ${endIf}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    !insertmacro removeCommand "lume"
    !insertmacro removeCommand "vitrine"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Lume"
    ; a newer version that was fetched and never went in (see app/update.mjs)
    RMDir /r "$LOCALAPPDATA\lume-update"
  ${endIf}
!macroend
