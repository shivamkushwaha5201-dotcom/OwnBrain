Unicode true
!include "MUI2.nsh"
!include "x64.nsh"

Name "OwnBrain"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\OwnBrain"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "0.3.0.0"
VIAddVersionKey "ProductName" "OwnBrain"
VIAddVersionKey "CompanyName" "OwnBrain contributors"
VIAddVersionKey "FileDescription" "OwnBrain Setup for Windows x64"
VIAddVersionKey "FileVersion" "0.3.0-alpha"
VIAddVersionKey "LegalCopyright" "OwnBrain contributors. Based on AnythingLLM by Mintplex Labs Inc."
!define MUI_ABORTWARNING
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "OwnBrain requires a 64-bit x64 version of Windows."
    Abort
  ${EndIf}
FunctionEnd

Section "OwnBrain"
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\OwnBrain"
  CreateShortcut "$SMPROGRAMS\OwnBrain\OwnBrain.lnk" "$INSTDIR\OwnBrain.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OwnBrain" "DisplayName" "OwnBrain"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OwnBrain" "DisplayVersion" "0.3.0-alpha"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OwnBrain" "DisplayIcon" "$INSTDIR\OwnBrain.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OwnBrain" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OwnBrain" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OwnBrain" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\OwnBrain\OwnBrain.lnk"
  RMDir "$SMPROGRAMS\OwnBrain"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\OwnBrain"
  SetOutPath "$TEMP"
  RMDir /r "$INSTDIR"
  ; Keep user data at %LOCALAPPDATA%\OwnBrain.
SectionEnd
