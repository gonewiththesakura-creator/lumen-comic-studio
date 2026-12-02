Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
baseDir = fso.GetParentFolderName(WScript.ScriptFullName)

Function IsServerUp()
  On Error Resume Next
  Set http = CreateObject("WinHttp.WinHttpRequest.5.1")
  http.SetTimeouts 400, 400, 400, 400
  http.Open "GET", "http://127.0.0.1:8788/api/config", False
  http.Send
  If Err.Number = 0 And http.Status = 200 Then
    IsServerUp = True
  Else
    IsServerUp = False
  End If
  Err.Clear
  On Error GoTo 0
End Function

If Not IsServerUp() Then
  cmd = "cmd /c ""cd /d """ & baseDir & """ && if not exist data mkdir data && python server.py >> data\server.log 2>&1"""
  shell.Run cmd, 0, False
  WScript.Sleep 1200
End If

shell.Run "http://127.0.0.1:8788", 1, False
