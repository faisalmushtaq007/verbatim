; Verbatim's Windows installer additions (electron-builder's nsis.include; specs/006-installer-first-run research §1).
;
; Per machine, for every user; IT installs it silently (`/S`, elevated). Unlike Verbatim's build/installer.nsh there is
; no models-folder page: each user's setup downloads the approved models into their own profile.
!include LogicLib.nsh

; An upgrade runs the old version's uninstaller first; when it fails, the install carries on over it (Verbatim #126).
; App data is never touched (deleteAppDataOnUninstall is off).
!macro customUnInstallCheck
  ${If} ${Errors}
    DetailPrint `The old version's uninstaller did not start; installing over it.`
  ${ElseIf} $R0 != 0
    DetailPrint `The old version's uninstaller failed (code $R0); installing over it.`
  ${EndIf}
  ClearErrors
!macroend

!macro customUnInstallCheckCurrentUser
  ${If} ${Errors}
    DetailPrint `The old version's uninstaller did not start; installing over it.`
  ${ElseIf} $R0 != 0
    DetailPrint `The old version's uninstaller failed (code $R0); installing over it.`
  ${EndIf}
  ClearErrors
!macroend

; A pilot installed per user by the person running this installer (the early Verbatim builds were per user) is removed
; first, silently, so only one copy stays installed (SC-008). Only the program: that user's data stays where it is.
!macro customInit
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${UNINSTALL_APP_KEY}" "QuietUninstallString"
  ${If} $0 != ""
    DetailPrint `Removing the earlier per-user copy of Verbatim first.`
    ClearErrors
    ExecWait '$0 --updated' $R0
    ${If} ${Errors}
    ${OrIf} $R0 != 0
      DetailPrint `The earlier per-user copy could not be removed (code $R0); installing anyway.`
    ${EndIf}
    ClearErrors
  ${EndIf}
!macroend
