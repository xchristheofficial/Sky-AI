package main

import (
    "net/http"
    "net/http/httptest"
    "strings"
    "testing"
)

func TestApprovedWindow(t *testing.T) {
    calls:=0
    w:=&WindowSession{key:"test-window",actions:tools{"calculator":func()error{calls++;return nil}}}
    check:=func(key,action string, allowed bool){
        _,err:=w.Action(key,action)
        if (err==nil)!=allowed { t.Fatalf("%s: unexpected result: %v",action,err) }
    }
    check("","calculator",false)
    check("another-window","calculator",false)
    check(w.key,"unrecognized",false)
    check(w.key,"tools",true)
    check(w.key,"calculator",true)
    check(w.key,"calculator",false)
    if calls != 1 { t.Fatal("Unexpected action count") }
    req:=httptest.NewRequest("GET","/",nil)
    res:=httptest.NewRecorder();w.assets(http.NotFoundHandler()).ServeHTTP(res,req)
    if res.Code!=200 || !strings.Contains(res.Body.String(),`name="sky-desktop" content="test-window"`) { t.Fatal("Missing packaged app") }
    if !strings.Contains(res.Body.String(),`src="/assets/`) { t.Fatal("Expected a bundled entry point") }
}
