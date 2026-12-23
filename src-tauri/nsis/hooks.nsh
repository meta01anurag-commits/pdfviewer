; Windows 11 Default PDF Viewer registration for "PDF VIEWER"
; Uses the exact uploaded PDF logo ($INSTDIR\pdf-viewer.ico) for .pdf file associations
; and registers under HKCU\Software\RegisteredApplications so Windows 11 Settings > Default apps
; lists "PDF VIEWER" for .pdf files without requiring Administrator privileges.

!macro NSIS_HOOK_POSTINSTALL
  ; Register ProgID with the app's uploaded PDF logo
  WriteRegStr HKCU "Software\Classes\PDFViewer.pdf" "" "PDF Document"
  WriteRegStr HKCU "Software\Classes\PDFViewer.pdf" "FriendlyTypeName" "PDF Document"
  WriteRegStr HKCU "Software\Classes\PDFViewer.pdf\DefaultIcon" "" "$INSTDIR\pdf-viewer.ico,0"
  WriteRegStr HKCU "Software\Classes\PDFViewer.pdf\shell" "" "open"
  WriteRegStr HKCU "Software\Classes\PDFViewer.pdf\shell\open" "FriendlyAppName" "PDF VIEWER"
  WriteRegStr HKCU "Software\Classes\PDFViewer.pdf\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  ; Register OpenWithProgids so Explorer "Open with" shows PDF VIEWER immediately
  WriteRegStr HKCU "Software\Classes\.pdf\OpenWithProgids" "PDFViewer.pdf" ""

  ; Register Applications entry so Windows remembers PDF VIEWER with its icon
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "PDF VIEWER"
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\DefaultIcon" "" "$INSTDIR\pdf-viewer.ico,0"
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".pdf" ""
  WriteRegStr HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  ; Register Capabilities for Windows 11 Settings > Apps > Default apps
  WriteRegStr HKCU "Software\PDFVIEWER\Capabilities" "ApplicationName" "PDF VIEWER"
  WriteRegStr HKCU "Software\PDFVIEWER\Capabilities" "ApplicationDescription" "Fast, low-RAM PDF VIEWER for Windows 11 with text selection, copy, and word search."
  WriteRegStr HKCU "Software\PDFVIEWER\Capabilities\FileAssociations" ".pdf" "PDFViewer.pdf"
  WriteRegStr HKCU "Software\RegisteredApplications" "PDF VIEWER" "Software\PDFVIEWER\Capabilities"

  ; Notify Windows Shell / Explorer to refresh file icons and Open With menu immediately
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x0000, p 0, p 0)'
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  DeleteRegValue HKCU "Software\Classes\.pdf\OpenWithProgids" "PDFViewer.pdf"
  DeleteRegValue HKCU "Software\RegisteredApplications" "PDF VIEWER"
  DeleteRegKey HKCU "Software\Classes\PDFViewer.pdf"
  DeleteRegKey HKCU "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegKey HKCU "Software\PDFVIEWER"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x0000, p 0, p 0)'
!macroend
