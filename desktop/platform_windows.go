package main

import (
    "fmt"
    "os"
    "path/filepath"
    "syscall"
    "unsafe"
)

func findBrowser() string {
    roots := []string{os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), os.Getenv("LocalAppData")}
    for _, dir := range roots {
        if !filepath.IsAbs(dir) { continue }
        if path:=first(filepath.Join(dir,`Microsoft\Edge\Application\msedge.exe`),filepath.Join(dir,`Google\Chrome\Application\chrome.exe`)); path!="" { return path }
    }
    return ""
}
var user32 = syscall.NewLazyDLL("user32.dll")
func showIssue(text string) {
    message,_ := syscall.UTF16PtrFromString(text)
    title,_ := syscall.UTF16PtrFromString("Sky AI")
    user32.NewProc("MessageBoxW").Call(0,uintptr(unsafe.Pointer(message)),uintptr(unsafe.Pointer(title)),0x30)
}
func availableTools() tools {
    all:=tools{}
    system:=os.Getenv("SystemRoot")
    explorer:=filepath.Join(system,"explorer.exe")
    all.add("calculator",filepath.Join(system,"System32","calc.exe"))
    all.add("editor",filepath.Join(system,"System32","notepad.exe"))
    all.add("browser",findBrowser(),"--new-window")
    all.add("code",first(filepath.Join(os.Getenv("LocalAppData"),`Programs\Microsoft VS Code\Code.exe`),filepath.Join(os.Getenv("ProgramFiles"),`Microsoft VS Code\Code.exe`)),"--new-window")
    all.add("settings",explorer,"ms-settings:")
    all.add("display",explorer,"ms-settings:display")
    all.add("sound",explorer,"ms-settings:sound")
    all.add("files",explorer)
    all.add("desktop",explorer,"shell:Desktop")
    all.add("downloads",explorer,"shell:Downloads")
    all.add("documents",explorer,"shell:Personal")
    all.add("pictures",explorer,"shell:My Pictures")
    // Use the standard Windows audio and playback actions, not key injection.
    for name, command:=range map[string]uintptr{"mute":8,"quieter":9,"louder":10,"next":11,"previous":12,"play":14} {
        id:=command
        all[name] = func() error {
            window,_,_:=user32.NewProc("GetShellWindow").Call()
            if window==0 { return fmt.Errorf("no desktop") }
            var result uintptr
            sent,_,_:=user32.NewProc("SendMessageTimeoutW").Call(window,0x0319,window,id<<16,2,1500,uintptr(unsafe.Pointer(&result)))
            if sent==0 { return fmt.Errorf("audio did not respond") }
            return nil
        }
    }
    return all
}
