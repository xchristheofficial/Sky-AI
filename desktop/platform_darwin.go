package main

import (
    "os"
    "os/exec"
    "path/filepath"
)

func findBrowser() string {
    home,_:=os.UserHomeDir()
    const chrome="Google Chrome.app/Contents/MacOS/Google Chrome"
    const edge="Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
    return first("/Applications/"+chrome,"/Applications/"+edge,filepath.Join(home,"Applications",chrome),filepath.Join(home,"Applications",edge),"/Applications/Chromium.app/Contents/MacOS/Chromium")
}
func showIssue(text string) { exec.Command("/usr/bin/osascript","-e",`on run argv
    display alert "Sky AI" message (item 1 of argv)
end run`,text).Run() }
func availableTools() tools {
    all:=tools{}
    all.folders("/usr/bin/open")
    all.add("calculator","/usr/bin/open","-b","com.apple.calculator")
    all.add("editor","/usr/bin/open","-b","com.apple.TextEdit")
    all.add("browser",findBrowser(),"--new-window")
    all.add("calendar","/usr/bin/open","-b","com.apple.iCal")
    if _,err:=os.Stat("/Applications/Visual Studio Code.app"); err==nil {
        all.add("code","/usr/bin/open","-b","com.microsoft.VSCode")
    }
    all.add("settings","/usr/bin/open","-b","com.apple.systempreferences")
    all.add("display","/usr/bin/open","x-apple.systempreferences:com.apple.preference.displays")
    all.add("sound","/usr/bin/open","x-apple.systempreferences:com.apple.preference.sound")
    all.add("louder","/usr/bin/osascript","-e",`set level to (output volume of (get volume settings)) + 5
if level > 100 then set level to 100
set volume output volume level`)
    all.add("quieter","/usr/bin/osascript","-e",`set level to (output volume of (get volume settings)) - 5
if level < 0 then set level to 0
set volume output volume level`)
    all.add("mute","/usr/bin/osascript","-e",`set volume output muted (not (output muted of (get volume settings)))`)
    return all
}
