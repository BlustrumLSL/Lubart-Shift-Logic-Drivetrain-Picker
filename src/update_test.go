package main

// go test .   Update of the program: only a newer version with our signature is accepted. Uses a temporary key, folder and local server.

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestUpdate(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(nil)
	_, other, _ := ed25519.GenerateKey(nil)
	good := []byte("new program")
	release := func(v string, body []byte, key ed25519.PrivateKey) Release {
		sum := sha256.Sum256(body)
		r := Release{Version: v, File: "p.exe", Size: int64(len(body)), SHA256: hex.EncodeToString(sum[:])}
		r.Sig = base64.StdEncoding.EncodeToString(ed25519.Sign(key, r.Signed()))
		return r
	}
	changed := release("200", good, priv)
	changed.Version = "300"
	path := release("200", good, priv)
	path.File = `..\p.exe`
	path.Sig = base64.StdEncoding.EncodeToString(ed25519.Sign(priv, path.Signed()))
	for _, x := range []struct {
		name string
		r    Release
		body []byte
		want string
	}{
		{"newer", release("200", good, priv), good, "ok"},
		{"same version", release("100", good, priv), good, "none"},
		{"older version", release("99", good, priv), good, "none"},
		{"key of another person", release("200", good, other), good, "none"},
		{"version changed after the signature", changed, good, "none"},
		{"other folder", path, good, "none"},
		{"program replaced, same length", release("200", good, priv), []byte("bad program"), "bad"},
		{"program replaced, longer", release("200", good, priv), []byte("much longer program"), "net"},
		{"program cut", release("200", good, priv), good[:5], "bad"},
		{"no program", release("200", good, priv), nil, "net"},
	} {
		s := httptest.NewServer(http.HandlerFunc(func(rw http.ResponseWriter, q *http.Request) {
			switch {
			case q.URL.Path == "/latest.json":
				json.NewEncoder(rw).Encode(x.r)
			case x.body != nil:
				rw.Write(x.body)
			default:
				http.NotFound(rw, q)
			}
		}))
		exe := filepath.Join(t.TempDir(), "p.exe")
		os.WriteFile(exe, []byte("old program"), 0o755)
		u := &updater{url: s.URL + "/", version: "100", exe: exe, key: pub, client: &http.Client{Timeout: 5 * time.Second}}
		got := u.install()
		now, _ := os.ReadFile(exe)
		want := "old program"
		if x.want == "ok" {
			want = "new program"
		}
		if got != x.want || string(now) != want {
			t.Errorf("%s: %q, program is %q", x.name, got, now)
		}
		if _, err := os.Stat(exe + ".new"); err == nil {
			t.Errorf("%s: .new file stays", x.name)
		}
		u.cleanup()
		if _, err := os.Stat(exe + ".old"); err == nil {
			t.Errorf("%s: .old file stays", x.name)
		}
		s.Close()
	}
	off := &updater{url: "http://127.0.0.1:1/", version: "100", key: pub, client: &http.Client{Timeout: time.Second}}
	if off.check() != nil || (&updater{version: "1", key: pub}).check() != nil {
		t.Error("no internet or no address must give no update")
	}
}
