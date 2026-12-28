package main

// Reads engines and gearboxes of the LSL mods in the Steam Workshop folders. Read-only.

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Base = base.json, made by build.py: all data that is not in the mods
type Base struct {
	Brands []struct{ Name, Game, Mod string }
	Trucks map[string]string
	// Chassis of the game: truck id -> [[formula, kg], ...]; Like = taken from a similar truck
	Chassis map[string]json.RawMessage
	Like    map[string]int
	Typical map[string]json.RawMessage // ETS2, ATS, BUS: for a truck that is not in Chassis
	Ratings []struct {
		P  string
		Nm float64
	}
	Kinds map[string]string          // patterns: manual, auto, electric, hydro
	Page  map[string]json.RawMessage // goes to the page without change
}

type point [2]float64

type engine struct {
	N     string   `json:"n"`
	F     string   `json:"f"`
	Nm    float64  `json:"nm"`
	C     []point  `json:"c"`
	Lo    *point   `json:"lo"`
	Hi    *point   `json:"hi"`
	Pw    *point   `json:"pw"`
	Lim   float64  `json:"lim"`
	Idle  *float64 `json:"idle"`
	Res   float64  `json:"res"`
	K     float64  `json:"k"`
	Vol   *float64 `json:"vol"`
	Price *float64 `json:"price"`
	T     string   `json:"t"`
	A     int      `json:"a"`
	Sn    float64  `json:"sn,omitempty"`
	Sr    float64  `json:"sr,omitempty"`
	Sc    []point  `json:"sc,omitempty"`
	Eb    float64  `json:"eb"`
	Er    *point   `json:"er"`
}

type gearset struct {
	N     string    `json:"n"`
	R     []float64 `json:"r"`
	Cr    int       `json:"cr"`
	Rt    int       `json:"rt"`
	Stall float64   `json:"stall"`
	Kind  string    `json:"kind"`
	Nm    *float64  `json:"nm"`
	Q     int       `json:"q"`
	St    *float64  `json:"st"`
	A     int       `json:"a"`
	Sf    []string  `json:"sf,omitempty"`
}

type boxFile struct {
	g    gearset
	d, p float64
	full string
}

type truck struct {
	ID    string          `json:"id"`
	Brand string          `json:"brand"`
	Game  string          `json:"game"`
	Name  string          `json:"name"`
	Bus   int             `json:"bus"`
	E     []int           `json:"e"`
	B     [][4]any        `json:"b"`
	Ch    json.RawMessage `json:"ch"`
	Like  int             `json:"like"`
}

// One .sii file: its "key: value" lines in order, comment lines removed
type sii [][2]string

func readSii(path string) (sii, bool) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, false
	}
	var s sii
	for _, l := range strings.Split(string(raw), "\n") {
		l = strings.TrimSpace(l)
		if k, v, ok := strings.Cut(l, ":"); ok && l[0] != '#' {
			s = append(s, [2]string{k, strings.TrimSpace(v)})
		}
	}
	return s, true
}

func number(v string) (float64, string, bool) {
	i := 0
	for i < len(v) && (v[i] >= '0' && v[i] <= '9' || v[i] == '.' || i == 0 && v[i] == '-') {
		i++
	}
	x, err := strconv.ParseFloat(v[:i], 64)
	return x, v[i:], err == nil
}

func (s sii) num(key string) *float64 {
	for _, l := range s {
		if l[0] == key {
			if x, _, ok := number(l[1]); ok {
				return &x
			}
		}
	}
	return nil
}

func (s sii) val(key string, def float64) float64 {
	if x := s.num(key); x != nil && *x != 0 {
		return *x
	}
	return def
}

func (s sii) text(key string) string {
	for _, l := range s {
		if l[0] == key {
			v, _, _ := strings.Cut(strings.TrimPrefix(l[1], `"`), `"`)
			return strings.TrimSpace(v)
		}
	}
	return ""
}

func (s sii) points(key string) (out []point) {
	for _, l := range s {
		if l[0] != key || !strings.HasPrefix(l[1], "(") {
			continue
		}
		a, rest, ok := number(strings.TrimSpace(l[1][1:]))
		rest = strings.TrimSpace(rest)
		if !ok || !strings.HasPrefix(rest, ",") {
			continue
		}
		if b, _, ok := number(strings.TrimSpace(rest[1:])); ok {
			out = append(out, point{a, b})
		}
	}
	return
}

func (s sii) pair(key string) *point {
	if p := s.points(key); len(p) > 0 {
		return &p[0]
	}
	return nil
}

func flag01(b bool) int {
	if b {
		return 1
	}
	return 0
}

func readEngine(path string) *engine {
	s, ok := readSii(path)
	if !ok {
		return nil
	}
	e := &engine{N: s.text("name"), F: strings.TrimSuffix(filepath.Base(path), ".sii"), Nm: s.val("torque", 0), C: s.points("torque_curve[]"),
		Lo: s.pair("rpm_range_low_gear"), Hi: s.pair("rpm_range_high_gear"), Pw: s.pair("rpm_range_power"), Lim: s.val("rpm_limit", 0), Idle: s.num("rpm_idle"),
		Res: s.val("resistance_torque", 0), K: s.val("consumption_coef", 0), Vol: s.num("volume"), Price: s.num("price"), T: s.text("type"),
		A: flag01(s.text("part_type") == "aftermarket"), Eb: s.val("engine_brake", 0), Er: s.pair("rpm_range_engine_brake")}
	if e.Sn = s.val("secondary_torque", 0); e.Sn != 0 {
		e.Sr = s.val("secondary_torque_gear_ratio", 1)
		if e.Sc = s.points("secondary_torque_curve[]"); e.Sc == nil {
			e.Sc = e.C
		}
	}
	if e.Nm == 0 || len(e.C) < 3 || e.Lo == nil || e.Hi == nil || e.Pw == nil || e.Lim == 0 {
		return nil
	}
	return e
}

var (
	reRatio  = regexp.MustCompile(`^ratios_forward\[\d*\]$`)
	reAxle   = regexp.MustCompile(`\s*\((?:FDR\s*)?\d[\d.]*(?::1)?\)\s*$`)
	reCode   = regexp.MustCompile(`\b(?:AS|TX|S|AT|ATO)\s?(\d\d)\d\d`) // torque class in the model code: 12 TX 2420 = 2400 Nm
	reEngine = regexp.MustCompile(`^"([^".]+)\.[^"]*engine"`)
)

type reader struct {
	base    *Base
	ratings []*regexp.Regexp
	kinds   map[string]*regexp.Regexp
}

func newReader(b *Base) *reader {
	r := &reader{base: b, kinds: map[string]*regexp.Regexp{}}
	for _, x := range b.Ratings {
		r.ratings = append(r.ratings, regexp.MustCompile(x.P))
	}
	for k, p := range b.Kinds {
		r.kinds[k] = regexp.MustCompile(`(?i)` + p)
	}
	return r
}

func (r *reader) box(path string) *boxFile {
	s, ok := readSii(path)
	if !ok {
		return nil
	}
	b := &boxFile{d: s.val("differential_ratio", 0), p: s.val("price", 0), full: s.text("name")}
	g := &b.g
	for _, l := range s {
		if reRatio.MatchString(l[0]) {
			if x, _, ok := number(l[1]); ok {
				g.R = append(g.R, x)
			}
		} else if l[0] == "suitable_for[]" {
			if m := reEngine.FindStringSubmatch(l[1]); m != nil {
				g.Sf = append(g.Sf, m[1])
			}
		}
	}
	if len(g.R) < 2 || b.d == 0 {
		return nil
	}
	sort.Strings(g.Sf)
	g.N = reAxle.ReplaceAllString(b.full, "")
	for i, re := range r.ratings {
		if re.MatchString(b.full) {
			nm := r.base.Ratings[i].Nm
			g.Nm = &nm
			break
		}
	}
	if g.Nm == nil {
		if m := reCode.FindStringSubmatch(b.full); m != nil {
			c, _ := strconv.Atoi(m[1])
			nm := float64(c * 100)
			g.Nm, g.Q = &nm, 1
		}
	}
	g.Stall = s.val("stall_torque_ratio", 0)
	switch {
	case r.kinds["electric"].MatchString(b.full):
		g.Kind = "e"
	case g.Stall != 0 || r.kinds["hydro"].MatchString(b.full):
		g.Kind = "c"
	case r.kinds["manual"].MatchString(b.full) && !r.kinds["auto"].MatchString(b.full):
		g.Kind = "m"
	default:
		g.Kind = "a"
	}
	g.Cr, g.Rt, g.St = int(s.val("crawls", 0)), int(s.val("retarder", 0)), s.num("shift_time")
	g.A = flag01(s.text("part_type") == "aftermarket")
	return b
}

// Folder of the mod that has def/vehicle, or ""
func modRoot(dir string) string {
	for _, d := range []string{filepath.Join(dir, "universal"), dir} {
		if isDir(filepath.Join(d, "def", "vehicle")) {
			return d
		}
	}
	return ""
}

type pools struct {
	E, G   []json.RawMessage
	ei, gi map[string]int
}

func put(list *[]json.RawMessage, idx map[string]int, o any) int {
	b, _ := json.Marshal(o)
	if i, ok := idx[string(b)]; ok {
		return i
	}
	idx[string(b)] = len(*list)
	*list = append(*list, b)
	return len(*list) - 1
}

// parallel runs f for 0..n-1 on all processors
func parallel(n int, f func(int)) {
	var wg sync.WaitGroup
	next := make(chan int, n)
	for i := 0; i < n; i++ {
		next <- i
	}
	close(next)
	for w := 0; w < min(runtime.NumCPU(), 12); w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := range next {
				f(i)
			}
		}()
	}
	wg.Wait()
}

// mod reads one mod: its trucks that have engines and gearboxes, and the time of its newest file
func (r *reader) mod(dir, brand, game string, p *pools) (out []truck, newest time.Time) {
	units, _ := filepath.Glob(filepath.Join(modRoot(dir), "def", "vehicle", "*", "*"))
	sort.Slice(units, func(i, j int) bool { return filepath.Base(units[i]) < filepath.Base(units[j]) })
	for _, u := range units {
		ef, _ := filepath.Glob(filepath.Join(u, "engine", "*.sii"))
		bf, _ := filepath.Glob(filepath.Join(u, "transmission", "*.sii"))
		if len(ef) == 0 || len(bf) == 0 {
			continue
		}
		E, B := make([]*engine, len(ef)), make([]*boxFile, len(bf))
		times := make([]time.Time, len(ef)+len(bf))
		parallel(len(ef)+len(bf), func(i int) {
			f := ""
			if i < len(ef) {
				f = ef[i]
				E[i] = readEngine(f)
			} else {
				f = bf[i-len(ef)]
				B[i-len(ef)] = r.box(f)
			}
			if st, err := os.Stat(f); err == nil {
				times[i] = st.ModTime()
			}
		})
		id := filepath.Base(u)
		t := truck{ID: id, Brand: brand, Game: game, Name: id, Bus: flag01(strings.EqualFold(filepath.Base(filepath.Dir(u)), "bus"))}
		if n := r.base.Trucks[id]; n != "" {
			t.Name = n
		}
		for _, e := range E {
			if e != nil {
				t.E = append(t.E, put(&p.E, p.ei, e))
			}
		}
		for _, b := range B {
			if b != nil {
				t.B = append(t.B, [4]any{put(&p.G, p.gi, b.g), b.d, math.Round(b.p*100) / 100, b.full})
			}
		}
		if t.E == nil || t.B == nil {
			continue
		}
		class := game
		if t.Bus == 1 {
			class = "BUS"
		}
		if t.Ch = r.base.Chassis[id]; t.Ch == nil {
			t.Ch, t.Like = r.base.Typical[class], 1
		} else {
			t.Like = r.base.Like[id]
		}
		for _, x := range times {
			if x.After(newest) {
				newest = x
			}
		}
		out = append(out, t)
	}
	return
}
