// LSL Drivetrain Picker: one small program. It finds the Steam libraries of ETS2 and ATS, reads the LSL mods from there (read-only)
// and shows the page in the usual browser. It answers only this computer (127.0.0.1) and stops when the page is closed.
// Make it with build.py. Files: steam.go (search), mods.go (reads the mods), update.go (new versions), win.go (Windows calls), page = app.js, model.js, lang.js, app.css, body.html.
package main

import (
	_ "embed"
	"encoding/json"
	"flag"
	"fmt"
	"hash/fnv"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

//go:embed base.json
var baseJSON []byte

//go:embed model.js
var modelJS string

//go:embed lang.js
var langJS string

//go:embed app.js
var appJS string

//go:embed app.css
var appCSS string

//go:embed body.html
var bodyHTML string

const name = "LSL Drivetrain Picker"

// Fixed port: the browser keeps language and choices for this address
const firstPort = 47650

// Source: one game in the small "Steam" panel of the page
type Source struct {
	Game  string      `json:"g"`
	State string      `json:"s"` // ok, nomods, none, off
	Path  string      `json:"p"`
	N     int         `json:"n"`
	Of    int         `json:"of"`
	Date  string      `json:"d"`
	Miss  [][2]string `json:"miss"` // [brand, Workshop id]
}

type program struct {
	base   Base
	r      *reader
	file   string // settings
	steam  func() []string
	drives func() []string
	mu     sync.Mutex
	up     *updater
}

func (p *program) data() (map[string]any, []Source) {
	set := loadSettings(p.file)
	at := p.base.find(set, p.steam(), p.drives)
	pool, trucks, src := &pools{ei: map[string]int{}, gi: map[string]int{}}, []truck{}, []Source{}
	newest := map[string]time.Time{}
	info := map[string]*Source{}
	for _, g := range games {
		info[g] = &Source{Game: g, State: "none", Path: at[g], Miss: [][2]string{}}
		if set.Off[g] {
			info[g].State = "off"
		}
	}
	for _, b := range p.base.Brands {
		s := info[b.Game]
		s.Of++
		if s.Path == "" {
			continue
		}
		t, when := p.r.mod(modDir(s.Path, b.Game, b.Mod), b.Name, b.Game, pool)
		if len(t) == 0 {
			s.Miss = append(s.Miss, [2]string{b.Name, b.Mod})
			continue
		}
		s.N++
		trucks = append(trucks, t...)
		if when.After(newest[b.Game]) {
			newest[b.Game] = when
		}
	}
	for _, g := range games {
		s := info[g]
		if s.Path != "" {
			s.State = "nomods"
			if s.N > 0 {
				s.State, s.Date = "ok", newest[g].Format("2006-01-02")
			}
		}
		src = append(src, *s)
	}
	h := fnv.New32a()
	for _, e := range pool.E {
		h.Write(e)
	}
	d := map[string]any{"v": fmt.Sprintf("%08x", h.Sum32()), "E": pool.E, "G": pool.G, "T": trucks}
	for k, v := range p.base.Page {
		d[k] = v
	}
	return d, src
}

func (p *program) page(rw http.ResponseWriter) {
	d, src := p.data()
	dj, _ := json.Marshal(d) // Marshal writes < as \u003c: safe in <script>
	sj, _ := json.Marshal(src)
	rw.Header().Set("Content-Type", "text/html; charset=utf-8")
	rw.Header().Set("Cache-Control", "no-store")
	fmt.Fprintf(rw, "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>%s</title><style>%s</style></head><body>%s<script>const D=%s,SRC=%s,VER=%q;\n%s\n%s\n%s</script></body></html>",
		name, appCSS, bodyHTML, dj, sj, version, modelJS, langJS, appJS)
}

// pick: the user shows a folder. It can hold this game, the other one or both: each game that is there is taken.
func (p *program) pick(game, title string) string {
	dir, err := pickFolder(title)
	if err != nil {
		return "cancel"
	}
	return p.use(game, dir)
}

func (p *program) use(game, dir string) string {
	lib := libraryOf(dir)
	if lib == "" {
		return "bad"
	}
	set, res := loadSettings(p.file), "bad"
	at := p.base.find(set, p.steam(), p.drives)
	for _, g := range games {
		if n, inst := p.base.inLibrary(lib, g); (n > 0 || inst) && (g == game || at[g] == "" && !set.Off[g]) {
			set.Path[g] = lib
			delete(set.Off, g)
			if g == game {
				res = "ok"
			} else if res == "bad" {
				res = "other"
			}
		}
	}
	if res != "bad" && set.save(p.file) != nil {
		return "nosave"
	}
	return res
}

func (p *program) off(game string, on bool) string {
	set := loadSettings(p.file)
	if delete(set.Off, game); on {
		set.Off[game] = true
	}
	if set.save(p.file) != nil {
		return "nosave"
	}
	return "ok"
}

func (p *program) serve(l net.Listener, quit chan<- string) http.Handler {
	host := l.Addr().String()
	var open int
	var mu sync.Mutex
	last := time.Now().Add(60 * time.Second) // time for the browser to start
	go func() {
		for range time.Tick(2 * time.Second) {
			mu.Lock()
			done := open == 0 && time.Since(last) > 15*time.Second
			mu.Unlock()
			if done {
				quit <- "end"
				return
			}
		}
	}()
	return http.HandlerFunc(func(rw http.ResponseWriter, q *http.Request) {
		if q.Host != host { // another site cannot use this address under its own name
			http.Error(rw, "", http.StatusForbidden)
			return
		}
		switch g := q.URL.Query().Get("game"); {
		case q.Method == "GET" && q.URL.Path == "/":
			p.page(rw)
		case q.Method == "GET" && q.URL.Path == "/ping":
			io.WriteString(rw, name)
		case q.Method == "GET" && q.URL.Path == "/version":
			io.WriteString(rw, version)
		case q.Method == "GET" && q.URL.Path == "/new": // the version that can be installed, or nothing
			if r := p.up.check(); r != nil {
				io.WriteString(rw, r.Version)
			}
		case q.Method == "POST" && q.Header.Get("X-LSL") == "1" && q.URL.Path == "/update":
			if !p.mu.TryLock() {
				return
			}
			defer p.mu.Unlock()
			r := p.up.install()
			io.WriteString(rw, r)
			if r == "ok" {
				go func() {
					time.Sleep(300 * time.Millisecond) // the page gets the answer first
					quit <- "restart"
				}()
			}
		case q.Method == "GET" && q.URL.Path == "/alive": // stays open while the page is open
			mu.Lock()
			open++
			mu.Unlock()
			rw.Header().Set("Content-Type", "text/event-stream")
			io.WriteString(rw, ": on\n\n")
			rw.(http.Flusher).Flush()
			<-q.Context().Done()
			mu.Lock()
			open--
			last = time.Now()
			mu.Unlock()
		// The own header stops requests from other sites
		case q.Method == "POST" && q.Header.Get("X-LSL") == "1" && appID[g] != "":
			if !p.mu.TryLock() { // one dialog at a time
				io.WriteString(rw, "cancel")
				return
			}
			defer p.mu.Unlock()
			switch q.URL.Path {
			case "/pick":
				io.WriteString(rw, p.pick(g, q.URL.Query().Get("title")))
			case "/skip":
				io.WriteString(rw, p.off(g, true))
			case "/add":
				io.WriteString(rw, p.off(g, false))
			}
		default:
			http.NotFound(rw, q)
		}
	})
}

// running: this program is already open on that port
func running(url string) bool {
	c := http.Client{Timeout: time.Second}
	r, err := c.Get(url + "ping")
	if err != nil {
		return false
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(r.Body, 100))
	return string(b) == name
}

func main() {
	dir, _ := os.UserConfigDir()
	out := flag.String("json", "", "write the data to this file and stop (tests)")
	steam := flag.String("steam", "", "Steam folders separated by |, no other search (tests)")
	settings := flag.String("settings", filepath.Join(dir, name, "settings.json"), "settings file")
	show := flag.Bool("open", true, "open the browser")
	use := flag.String("use", "", "GAME=folder: the same as a choice in the folder dialog, then stop (tests)")
	from := flag.String("update-url", updateURL, "folder with latest.json (tests); the signature is always checked")
	flag.Parse()
	p := &program{file: *settings, steam: steamFolders, drives: fixedDrives}
	if err := json.Unmarshal(baseJSON, &p.base); err != nil {
		message(err.Error())
		os.Exit(1)
	}
	p.r = newReader(&p.base)
	p.up = newUpdater(*from)
	if *steam != "" {
		p.steam, p.drives = func() []string { return strings.Split(*steam, "|") }, func() []string { return nil }
	}
	if g, d, ok := strings.Cut(*use, "="); ok {
		fmt.Println(p.use(g, d))
		return
	}
	if *out != "" {
		d, src := p.data()
		d["src"] = src
		b, _ := json.Marshal(d)
		if err := os.WriteFile(*out, b, 0o644); err != nil {
			os.Exit(1)
		}
		return
	}
	for port := firstPort; port < firstPort+10; port++ {
		addr := fmt.Sprintf("127.0.0.1:%d", port)
		url := "http://" + addr + "/"
		l, err := net.Listen("tcp4", addr)
		if err != nil {
			if running(url) {
				openBrowser(url)
				return
			}
			continue
		}
		go p.up.cleanup()
		quit := make(chan string)
		go http.Serve(l, p.serve(l, quit))
		if *show && !openBrowser(url) {
			message("Open this address in your browser:\n" + url)
		}
		if <-quit == "restart" {
			l.Close() // the port is free for the new program
			if err := p.up.restart(); err != nil {
				message(err.Error())
			}
		}
		return
	}
	message("No free port from 47650 to 47659.")
}
