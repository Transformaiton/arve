' Double-click launcher for the ARVE desktop shortcut. Opens the ARVE window, with no console.
Option Explicit
Dim fso, sh, root, node, nodeFile, electron, code
Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = root
node = "node"
nodeFile = root & "\.cache\node-path.txt"
If fso.FileExists(nodeFile) Then
  node = fso.OpenTextFile(nodeFile, 1).ReadAll
  node = Replace(Replace(node, vbCr, ""), vbLf, "")
  node = Trim(node)
End If
If node = "" Or (node <> "node" And Not fso.FileExists(node)) Then node = "node"
electron = root & "\node_modules\electron\dist\electron.exe"
If fso.FileExists(electron) Then
  code = sh.Run("""" & electron & """ """ & root & """", 1, False)
Else
  code = sh.Run("""" & node & """ """ & root & "\pipeline\open-editor.mjs""", 0, True)
End If
If code <> 0 Then
  MsgBox "ARVE could not open. Open this folder in your coding app and say: open my dashboard", vbExclamation, "ARVE"
End If
