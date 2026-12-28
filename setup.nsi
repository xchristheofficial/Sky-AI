Unicode true
!include "MUI2.nsh"
Name "Sky AI"
OutFile "Sky-AI-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Sky AI"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "Sky.ico"
!define MUI_UNICON "Sky.ico"
!define MUI_WELCOMEPAGE_TEXT "Close any previous copy of Sky AI before continuing. Sky AI opens in its own window and uses an internet connection for AI responses. If WebView2 is missing, Sky AI will offer to install it on first launch."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Sky AI.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Section "Sky AI"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File "Sky AI.exe"
  File "Sky.ico"
  File "Notices.txt"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Sky AI.lnk" "$INSTDIR\Sky AI.exe" "" "$INSTDIR\Sky.ico"
  CreateShortcut "$DESKTOP\Sky AI.lnk" "$INSTDIR\Sky AI.exe" "" "$INSTDIR\Sky.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sky AI" "DisplayName" "Sky AI"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sky AI" "DisplayVersion" "1.0.4"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sky AI" "DisplayIcon" "$INSTDIR\Sky.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sky AI" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
SectionEnd
Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\Sky AI.lnk"
  Delete "$DESKTOP\Sky AI.lnk"
  Delete "$INSTDIR\Sky AI.exe"
  Delete "$INSTDIR\Sky.ico"
  Delete "$INSTDIR\Notices.txt"
  Delete "$INSTDIR\Uninstall.exe"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Sky AI"
  RMDir "$INSTDIR"
SectionEnd
