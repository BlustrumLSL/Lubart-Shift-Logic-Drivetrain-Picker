package main

// Finds the Steam library of each game. Steam keeps a list of all its libraries (libraryfolders.vdf), so the two games
// can be on different drives. The user is asked only when a game is not found.

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var games = []string{"ETS2", "ATS"}
var appID = map[string]string{"ETS2": "227300", "ATS": "270880"}

func isDir(p string) bool  { s, err := os.Stat(p); return err == nil && s.IsDir() }
func isFile(p string) bool { s, err := os.Stat(p); return err == nil && !s.IsDir() }

// Settings: only what the user chose. The search result is not saved.
type Settings struct {
	Path map[string]string // game -> library folder that the user showed
	Off  map[string]bool   // game -> "do not add"
}

func loadSettings(file string) Settings {
	var s Settings
	if b, err := os.ReadFile(file); err == nil {
		_ = json.Unmarshal(b, &s)
	}
	if s.Path == nil {
		s.Path = map[string]string{}
	}
	if s.Off == nil {
		s.Off = map[string]bool{}
	}
	return s
}

func (s Settings) save(file string) error {
	b, _ := json.MarshalIndent(s, "", "  ")
	if err := os.MkdirAll(filepath.Dir(file), 0o755); err != nil {
		return err
	}
	return os.WriteFile(file, b, 0o644)
}

// libraryOf: the user can show the library, a folder in it (steamapps, common, the game, workshop) or the folder above it
func libraryOf(p string) string {
	p = filepath.Clean(p)
	for d := p; ; d = filepath.Dir(d) {
		if isDir(filepath.Join(d, "steamapps")) {
			return d
		}
		if filepath.Dir(d) == d {
			break
		}
	}
	for _, n := range libraryNames {
		if d := filepath.Join(p, n); isDir(filepath.Join(d, "steamapps")) {
			return d
		}
	}
	return ""
}

var libraryNames = []string{"SteamLibrary", "Steam", `Program Files (x86)\Steam`, `Program Files\Steam`, `Games\SteamLibrary`, `Games\Steam`}
var reLib = regexp.MustCompile(`"(?:path|\d+)"\s+"([A-Za-z]:[^"]*)"`)

// libraries: the given Steam folders and all libraries in their lists
func libraries(roots []string) (out []string) {
	seen := map[string]bool{}
	add := func(p string) bool {
		p = filepath.Clean(filepath.FromSlash(p))
		if k := strings.ToLower(p); p == "." || seen[k] || !isDir(filepath.Join(p, "steamapps")) {
			return false
		} else {
			seen[k] = true
		}
		out = append(out, p)
		return true
	}
	for _, r := range roots {
		if r == "" || !add(r) {
			continue
		}
		b, _ := os.ReadFile(filepath.Join(r, "steamapps", "libraryfolders.vdf"))
		for _, m := range reLib.FindAllStringSubmatch(string(b), -1) {
			add(strings.ReplaceAll(m[1], `\\`, `\`))
		}
	}
	return
}

// inLibrary: number of our mods of this game there; is the game installed there
func (b *Base) inLibrary(lib, game string) (mods int, installed bool) {
	for _, x := range b.Brands {
		if x.Game == game && modRoot(modDir(lib, game, x.Mod)) != "" {
			mods++
		}
	}
	return mods, isFile(filepath.Join(lib, "steamapps", "appmanifest_"+appID[game]+".acf"))
}

func modDir(lib, game, mod string) string {
	return filepath.Join(lib, "steamapps", "workshop", "content", appID[game], mod)
}

func (b *Base) best(libs []string, game string) string {
	lib, most := "", 0
	for _, l := range libs {
		n, inst := b.inLibrary(l, game)
		if score := 2*n + flag01(inst); score > most {
			lib, most = l, score
		}
	}
	return lib
}

// find: game -> library. The folder that the user showed is first; then the Steam list; then the usual folder names on each drive.
func (b *Base) find(s Settings, steam []string, drives func() []string) map[string]string {
	out := map[string]string{}
	roots := append([]string{}, steam...)
	for _, g := range games {
		roots = append(roots, s.Path[g])
	}
	libs, scanned := libraries(roots), false
	for _, g := range games {
		if s.Off[g] {
			continue
		}
		if p := s.Path[g]; p != "" {
			if n, inst := b.inLibrary(p, g); n > 0 || inst {
				out[g] = p
				continue
			}
		}
		out[g] = b.best(libs, g)
		if out[g] == "" && !scanned {
			scanned = true
			for _, d := range drives() {
				for _, n := range libraryNames {
					roots = append(roots, filepath.Join(d, n))
				}
			}
			libs = libraries(roots)
			out[g] = b.best(libs, g)
		}
	}
	return out
}
