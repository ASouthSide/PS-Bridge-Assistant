Option Explicit

Dim shell, files, folder, powershell, script, quote, command
If WScript.Arguments.Count <> 1 Then WScript.Quit 1

Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
folder = files.GetParentFolderName(WScript.ScriptFullName)
powershell = shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\WindowsPowerShell\v1.0\powershell.exe"
script = files.BuildPath(folder, "Bridge-GUI.ps1")
quote = Chr(34)
command = quote & powershell & quote & " -NoProfile -STA -WindowStyle Hidden -File " & _
    quote & script & quote & " -Directory " & quote & WScript.Arguments(0) & quote
shell.Run command, 0, False
