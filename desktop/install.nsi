Unicode true
RequestExecutionLevel user
Name "${TITLE}"
SetCompressor zlib
Icon "icon.ico"
UninstallIcon "icon.ico"
OutFile "..\release\${TITLE}-${REVISION}-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\${TITLE}"
VIProductVersion "${REVISION}"
VIAddVersionKey "ProductName" "${TITLE}"
VIAddVersionKey "FileDescription" "${TITLE} Setup"
VIAddVersionKey "FileVersion" "${REVISION}"
VIAddVersionKey "LegalCopyright" "Alpine Ski Pro"
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${TITLE}"

Section
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${TITLE}"
  IfFileExists "$INSTDIR\${TITLE}.exe" 0 continue
  ClearErrors
  Delete "$INSTDIR\${TITLE}.exe"
  IfErrors 0 continue
  MessageBox MB_OK "Fermez ${TITLE} avant de continuer."
  Abort
  continue:
  SetOutPath "$INSTDIR"
  ; Remove stale hashed Vite bundles on update. Profiles live in AppData\Roaming.
  RMDir /r "$INSTDIR\resources\app\game"
  RMDir /r "$INSTDIR\sources\ffmpeg"
  File /r "..\release\win32-${EDITION}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${TITLE}.lnk" "$INSTDIR\${TITLE}.exe"
  CreateShortcut "$SMPROGRAMS\${TITLE} - Secours.lnk" "$INSTDIR\${TITLE}.exe" "--ski-compat"
  WriteRegStr HKCU "${KEY}" "DisplayName" "${TITLE}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${REVISION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\${TITLE}.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section "Uninstall"
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${TITLE}"
  Delete "$SMPROGRAMS\${TITLE}.lnk"
  Delete "$SMPROGRAMS\${TITLE} - Secours.lnk"
  DeleteRegKey HKCU "${KEY}"
  RMDir /r "$INSTDIR"
SectionEnd
