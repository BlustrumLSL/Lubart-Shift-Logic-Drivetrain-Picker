package main

// Update of the program itself. It reads one small file (latest.json) from the release page, and only the click of the user starts the download.
// A new version is accepted only with the signature of our key (sign/main.go) and only if it is newer. Nothing about the user is sent.

import (
	"crypto/ed25519"
	"crypto/sha256"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

//go:embed update.pub
var publicKey string

// Set by build.py. No address = no updates.
var (
	version   = "0" // date and time of the build: 202612271148
	updateURL = ""  // folder with latest.json and the program, ends with /
)

const maxSize = 10_000_000 // the same limit as in build.py

// Release = latest.json
type Release struct {
	Version string `json:"version"`
	File    string `json:"file"`
	Size    int64  `json:"size"`
	SHA256  string `json:"sha256"`
	Sig     string `json:"sig"`
}

// Signed is the text that the key signs. The same line is in sign/main.go.
func (r Release) Signed() []byte {
	return fmt.Appendf(nil, "LSL Drivetrain Picker\n%s\n%s\n%d\n%s", r.Version, r.File, r.Size, r.SHA256)
}

type updater struct {
	url, version, exe string
	key               ed25519.PublicKey
	client            *http.Client
}

func newUpdater(url string) *updater {
	key, _ := base64.StdEncoding.DecodeString(strings.TrimSpace(publicKey))
	exe, _ := os.Executable()
	return &updater{url: url, version: version, exe: exe, key: key, client: &http.Client{Timeout: 60 * time.Second}}
}

func (u *updater) get(file string, limit int64) ([]byte, error) {
	q, err := http.NewRequest("GET", u.url+file, nil)
	if err != nil {
		return nil, err
	}
	q.Header.Set("User-Agent", "LSL-Drivetrain-Picker")
	r, err := u.client.Do(q)
	if err != nil {
		return nil, err
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return nil, errors.New(r.Status)
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, limit+1))
	if err == nil && int64(len(b)) > limit {
		err = errors.New("too large")
	}
	return b, err
}

// check: the newer release, or nil if there is none or it is not ours
func (u *updater) check() *Release {
	if u.url == "" || len(u.key) != ed25519.PublicKeySize {
		return nil
	}
	b, err := u.get("latest.json", 4096)
	if err != nil {
		return nil
	}
	var r Release
	if json.Unmarshal(b, &r) != nil {
		return nil
	}
	sig, err := base64.StdEncoding.DecodeString(r.Sig)
	if err != nil || !ed25519.Verify(u.key, r.Signed(), sig) {
		return nil
	}
	now, _ := strconv.ParseInt(u.version, 10, 64)
	new, err := strconv.ParseInt(r.Version, 10, 64)
	if err != nil || new <= now || r.Size > maxSize || strings.ContainsAny(r.File, `/\:`) {
		return nil
	}
	return &r
}

// install downloads the release, checks it and puts it in place of this program. Windows lets a running program be renamed, not replaced.
func (u *updater) install() string {
	r := u.check()
	if r == nil {
		return "none"
	}
	b, err := u.get(r.File, r.Size)
	if err != nil {
		return "net"
	}
	if sum := sha256.Sum256(b); int64(len(b)) != r.Size || hex.EncodeToString(sum[:]) != r.SHA256 {
		return "bad"
	}
	if os.WriteFile(u.exe+".new", b, 0o755) != nil {
		return "write"
	}
	os.Remove(u.exe + ".old")
	if os.Rename(u.exe, u.exe+".old") != nil {
		os.Remove(u.exe + ".new")
		return "write"
	}
	if os.Rename(u.exe+".new", u.exe) != nil {
		os.Rename(u.exe+".old", u.exe) // the old program goes back
		return "write"
	}
	return "ok"
}

// cleanup removes the program before the last update; it can still be stopping
func (u *updater) cleanup() {
	for i := 0; i < 20; i++ {
		if err := os.Remove(u.exe + ".old"); err == nil || os.IsNotExist(err) {
			return
		}
		time.Sleep(500 * time.Millisecond)
	}
}

// restart starts the new program; the page that is open connects to it again
func (u *updater) restart() error {
	return exec.Command(u.exe, append(os.Args[1:], "-open=false")...).Start()
}
