// The OS owns this window. Its webview reads the packaged UI in-process;
// there is no HTTP listener, browser launcher or background server to keep alive.
package main

import (
    "context"
    "crypto/rand"
    "crypto/subtle"
    "embed"
    "encoding/base64"
    "encoding/hex"
    "fmt"
    "net/http"
    "os"
    "os/exec"
    "path/filepath"
    "strings"
    "sync/atomic"
    "time"

    "github.com/wailsapp/wails/v2"
    "github.com/wailsapp/wails/v2/pkg/options"
    "github.com/wailsapp/wails/v2/pkg/options/assetserver"
    "github.com/wailsapp/wails/v2/pkg/options/linux"
    "github.com/wailsapp/wails/v2/pkg/options/windows"
    "github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed web
var bundled embed.FS

type action func() error
type tools map[string]action

func first(paths ...string) string {
    for _, name := range paths {
        if full, err := exec.LookPath(name); err == nil && filepath.IsAbs(full) { return full }
    }
    return ""
}

func (t tools) add(id, program string, args ...string) {
    if program == "" { return }
    t[id] = func() error {
        cmd := exec.Command(program, args...)
        if err := cmd.Start(); err != nil { return err }
        go cmd.Wait()
        return nil
    }
}

func (t tools) folders(program string) {
    home, err := os.UserHomeDir()
    if err != nil { return }
    for id, folder := range map[string]string{"files":"", "desktop":"Desktop", "downloads":"Downloads", "pictures":"Pictures", "documents":"Documents"} {
        path := filepath.Join(home, folder)
        if stat, err := os.Stat(path); err == nil && stat.IsDir() { t.add(id, program, path) }
    }
}

type WindowSession struct {
    key string
    actions tools
    next atomic.Int64
    ctx context.Context
    ready chan struct{}
}

func (w *WindowSession) approved(key string) bool {
    return w.key != "" && subtle.ConstantTimeCompare([]byte(key), []byte(w.key)) == 1
}

// SkyAct uses the webview's private bindings, not an endpoint on the network.
func (w *WindowSession) Action(key, id string) ([]string, error) {
    if !w.approved(key) { return nil, fmt.Errorf("not a Sky window") }
    available := []string{}
    if id == "tools" {
        for name := range w.actions { available = append(available, name) }
        return available, nil
    }
    run, ok := w.actions[id]
    if !ok { return nil, fmt.Errorf("unsupported action") }
    now := time.Now().UnixMilli()
    before := w.next.Load()
    if before > now || !w.next.CompareAndSwap(before, now + 650) { return nil, fmt.Errorf("wait a moment") }
    return available, run()
}

// Embedded WebKit doesn't supply a browser download shelf. The OS picker,
// never the page, supplies the destination for an existing download link.
func (w *WindowSession) SaveDownload(key, name, encoded string) error {
    if !w.approved(key) || len(encoded) > 36*1024*1024 { return fmt.Errorf("invalid download") }
    data, err := base64.StdEncoding.DecodeString(encoded)
    if err != nil { return err }
    if name == "" || strings.HasPrefix(name, ".") || strings.ContainsAny(name, "/\\:\x00\r\n") { name = "Sky download" }
    <-w.ready
    path, err := runtime.SaveFileDialog(w.ctx, runtime.SaveDialogOptions{Title:"Save download", DefaultFilename:name})
    if err != nil || path == "" { return err }
    file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
    if err != nil { return err }
    _, err = file.Write(data)
    closeErr := file.Close()
    if err != nil { os.Remove(path); return err }
    return closeErr
}

func (w *WindowSession) assets(next http.Handler) http.Handler {
    return http.HandlerFunc(func(res http.ResponseWriter, r *http.Request) {
        res.Header().Set("X-Frame-Options", "DENY")
        res.Header().Set("Referrer-Policy", "no-referrer")
        res.Header().Set("X-Content-Type-Options", "nosniff")
        res.Header().Set("Cache-Control", "no-store")
        res.Header().Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https: blob: data:; worker-src 'self' blob:; frame-src 'self' blob:; font-src 'self' data:")
        if r.Method == "GET" && (r.URL.Path == "/" || r.URL.Path == "/index.html") {
            page, err := bundled.ReadFile("web/index.html")
            if err != nil { http.Error(res,"Missing Sky AI interface",500); return }
            res.Header().Set("Content-Type", "text/html; charset=utf-8")
            fmt.Fprint(res, strings.Replace(string(page), "__SKY_WINDOW__", w.key, 1))
            return
        }
        next.ServeHTTP(res,r)
    })
}

func launch() error {
    key := make([]byte,32)
    if _, err := rand.Read(key); err != nil { return fmt.Errorf("Unable to start a private window.") }
    session := &WindowSession{key:hex.EncodeToString(key), actions:availableTools(), ready:make(chan struct{})}
    icon, err := bundled.ReadFile("web/sky-512.png")
    if err != nil { return err }
    return wails.Run(&options.App{
        Title:"Sky AI", Width:1240, Height:850, MinWidth:400, MinHeight:480,
        BackgroundColour:options.NewRGB(248,251,255),
        AssetServer:&assetserver.Options{Assets:bundled, Middleware:session.assets},
        Bind:[]interface{}{session},
        OnStartup:func(ctx context.Context){ session.ctx=ctx; close(session.ready) },
        SingleInstanceLock:&options.SingleInstanceLock{
            UniqueId:"app.skyai.desktop",
            OnSecondInstanceLaunch:func(options.SecondInstanceData){
                <-session.ready
                runtime.WindowUnminimise(session.ctx)
                runtime.WindowShow(session.ctx)
            },
        },
        Windows:&windows.Options{WindowClassName:"SkyAI"},
        Linux:&linux.Options{Icon:icon,ProgramName:"sky-ai",WebviewGpuPolicy:linux.WebviewGpuPolicyNever},
    })
}

func main() { if err := launch(); err != nil { showIssue(err.Error()) } }
