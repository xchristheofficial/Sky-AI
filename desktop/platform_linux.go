package main

import (
    "fmt"
    "os/exec"
)

func findBrowser() string { return first("google-chrome-stable","google-chrome","chromium","chromium-browser","microsoft-edge-stable","microsoft-edge") }
func showIssue(text string) {
    fmt.Println(text)
    if p:=first("zenity"); p!="" { exec.Command(p,"--error","--title=Sky AI","--text="+text).Run() } else if p:=first("kdialog"); p!="" { exec.Command(p,"--error",text).Run() } else if p:=first("xmessage"); p!="" { exec.Command(p,text).Run() }
}
func availableTools() tools {
    all := tools{}
    all.folders(first("xdg-open"))
    all.add("calculator",first("gnome-calculator","kcalc","mate-calc","galculator","xcalc"))
    all.add("editor",first("gnome-text-editor","gedit","kate","mousepad","xed","pluma","kwrite","leafpad"))
    all.add("browser",findBrowser(),"--new-window")
    all.add("calendar",first("gnome-calendar","korganizer"))
    all.add("code",first("code","codium"),"--new-window")
    all.add("settings",first("gnome-control-center","systemsettings","systemsettings5","xfce4-settings-manager","cinnamon-settings","mate-control-center"))
    if p:=first("gnome-control-center"); p!="" {
        all.add("display",p,"display")
        all.add("sound",p,"sound")
    }
    if p:=first("playerctl"); p!="" {
        all.add("play",p,"play-pause")
        all.add("previous",p,"previous")
        all.add("next",p,"next")
    }
    if p:=first("wpctl"); p!="" {
        all.add("louder",p,"set-volume","-l","1.0","@DEFAULT_AUDIO_SINK@","5%+")
        all.add("quieter",p,"set-volume","@DEFAULT_AUDIO_SINK@","5%-")
        all.add("mute",p,"set-mute","@DEFAULT_AUDIO_SINK@","toggle")
    } else if p:=first("pactl"); p!="" {
        all.add("louder",p,"set-sink-volume","@DEFAULT_SINK@","+5%")
        all.add("quieter",p,"set-sink-volume","@DEFAULT_SINK@","-5%")
        all.add("mute",p,"set-sink-mute","@DEFAULT_SINK@","toggle")
    }
    return all
}
