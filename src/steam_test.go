package main

// go test .   Search for the Steam folders, choice of the user, safety of the local address. Uses only temporary folders.

import (
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type fake struct {
	t     *testing.T
	dir   string
	p     *program
	steam []string
	drive []string
}

func newFake(t *testing.T) *fake {
	f := &fake{t: t, dir: t.TempDir()}
	b := Base{}
	for _, x := range [][3]string{{"DAF", "ETS2", "11"}, {"MAN", "ETS2", "12"}, {"Kenworth", "ATS", "21"}} {
		b.Brands = append(b.Brands, struct{ Name, Game, Mod string }{x[0], x[1], x[2]})
	}
	f.p = &program{base: b, r: newReader(&b), file: filepath.Join(f.dir, "cfg", "settings.json"),
		steam: func() []string { return f.steam }, drives: func() []string { return f.drive }}
	return f
}

// lib makes a Steam library: mods "ETS2/11" and installed games "ETS2"
func (f *fake) lib(path string, content ...string) string {
	d := filepath.Join(f.dir, path)
	os.MkdirAll(filepath.Join(d, "steamapps", "common", "Some game"), 0o755)
	for _, c := range content {
		if g, m, ok := strings.Cut(c, "/"); ok {
			os.MkdirAll(filepath.Join(modDir(d, g, m), "universal", "def", "vehicle"), 0o755)
		} else {
			os.WriteFile(filepath.Join(d, "steamapps", "appmanifest_"+appID[c]+".acf"), nil, 0o644)
		}
	}
	return d
}

func (f *fake) list(lib string, others ...string) {
	s := "\"libraryfolders\"\n{\n"
	for _, o := range others {
		s += "\"1\"\n{\n\t\"path\"\t\t\"" + strings.ReplaceAll(o, `\`, `\\`) + "\"\n}\n"
	}
	os.WriteFile(filepath.Join(lib, "steamapps", "libraryfolders.vdf"), []byte(s+"}"), 0o644)
}

func (f *fake) want(ets, ats string) {
	f.t.Helper()
	got := f.p.base.find(loadSettings(f.p.file), f.steam, f.p.drives)
	if got["ETS2"] != ets || got["ATS"] != ats {
		f.t.Fatalf("found %v, want ETS2=%q ATS=%q", got, ets, ats)
	}
}

func (f *fake) use(game, dir, want string) {
	f.t.Helper()
	if r := f.p.use(game, dir); r != want {
		f.t.Fatalf("use %s %s = %q, want %q", game, dir, r, want)
	}
}

func TestTwoDrives(t *testing.T) { // Steam's own list has the second library
	f := newFake(t)
	a, b := f.lib("C/Steam", "ETS2/11", "ETS2"), f.lib("E/SteamLibrary", "ATS/21", "ATS")
	f.list(a, a, b)
	f.steam = []string{a}
	f.want(a, b)
}

func TestMostMods(t *testing.T) { // rest of an old installation on the first drive
	f := newFake(t)
	a, b := f.lib("C/Steam", "ETS2/11"), f.lib("E/SteamLibrary", "ETS2/11", "ETS2/12", "ETS2", "ATS/21")
	f.steam = []string{a, b}
	f.want(b, b)
}

func TestDriveScan(t *testing.T) { // not in the list, but usual folder name
	f := newFake(t)
	b := f.lib("E/SteamLibrary", "ATS/21")
	f.drive = []string{filepath.Join(f.dir, "E")}
	f.want("", b)
}

func TestChoice(t *testing.T) {
	f := newFake(t)
	a, b := f.lib("C/My games", "ETS2/11"), f.lib("E/Other", "ATS/21", "ATS")
	f.want("", "")
	f.use("ETS2", filepath.Join(f.dir, "C"), "bad")
	f.use("ETS2", b, "other") // no ETS2 there, but ATS is there: take it and say so
	f.want("", b)
	f.use("ETS2", filepath.Join(a, "steamapps", "common", "Some game"), "ok") // a folder inside the library
	f.want(a, b)
	f.use("ATS", a, "bad") // a wrong folder does not change a good choice
	f.want(a, b)
	os.Rename(a, a+" old") // the library moved: ask again
	f.want("", b)
}

func TestOneFolderBothGames(t *testing.T) {
	f := newFake(t)
	b := f.lib("E/SteamLibrary", "ETS2/11", "ATS/21")
	f.use("ETS2", filepath.Join(f.dir, "E"), "ok") // the drive above the library
	f.want(b, b)
}

func TestSkip(t *testing.T) {
	f := newFake(t)
	b := f.lib("E/SteamLibrary", "ETS2/11", "ATS/21")
	f.steam = []string{b}
	f.p.off("ATS", true)
	f.want(b, "")
	f.use("ETS2", b, "ok") // "do not add" stays
	f.want(b, "")
	_, src := f.p.data()
	if src[1].State != "off" || src[0].State != "nomods" { // the fake mods have no trucks
		t.Fatal(src)
	}
	f.p.off("ATS", false)
	f.want(b, b)
}

func TestAddress(t *testing.T) { // only our page may give orders; the program stops after the page
	f := newFake(t)
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	go http.Serve(l, f.p.serve(l, make(chan string, 1)))
	ask := func(method, path, host, key string) (int, string) {
		q, _ := http.NewRequest(method, "http://"+l.Addr().String()+path, nil)
		if host != "" {
			q.Host = host
		}
		if key != "" {
			q.Header.Set("X-LSL", key)
		}
		r, err := (&http.Client{Timeout: 5 * time.Second}).Do(q)
		if err != nil {
			t.Fatal(err)
		}
		defer r.Body.Close()
		b, _ := io.ReadAll(r.Body)
		return r.StatusCode, string(b)
	}
	for _, x := range []struct {
		method, path, host, key string
		code                    int
	}{{"GET", "/", "", "", 200}, {"GET", "/", "evil.example", "", 403}, {"POST", "/skip?game=ATS", "", "", 404}, {"POST", "/skip?game=XX", "", "1", 404}, {"POST", "/skip?game=ATS", "", "1", 200}, {"GET", "/settings.json", "", "", 404}} {
		if c, _ := ask(x.method, x.path, x.host, x.key); c != x.code {
			t.Errorf("%v: %d", x, c)
		}
	}
	if !loadSettings(f.p.file).Off["ATS"] {
		t.Error("skip not saved")
	}
}
