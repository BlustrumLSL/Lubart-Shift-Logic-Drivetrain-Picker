# Source code

This is the code of the program on the [release page](../../../releases/latest). You can read it, change it and build it.

| File | What it does |
|---|---|
| `main.go` | Starts the program and serves the page at `127.0.0.1` |
| `steam.go` | Finds the Steam folders, keeps the settings file |
| `mods.go` | Reads the engines and gearboxes from the mods |
| `update.go` | Asks GitHub for a new version, checks its signature, installs it after a click. The only file that connects to the internet |
| `win.go` | Windows calls: read the registry, open the browser, show the folder dialog |
| `model.js` | The calculation: pull, rpm, fuel, price, score |
| `app.js`, `body.html`, `app.css`, `lang.js` | The page and its texts |
| `add_icon.py` | Puts the icon into the finished program |
| `base.json` | Data that is not in the mods: truck names, weights, trailers, scenarios |

There are no other libraries, only the standard library of Go.

## Build it

With [Go](https://go.dev) 1.25 or newer, in this folder:

```
go test .
go build -trimpath -ldflags "-s -w -H=windowsgui" -o LSL-Drivetrain-Picker.exe .
```

A program that you build this way has no icon, no version number, and does not look for updates.

## Compare it with the download

You can make exactly the same file as on the release page, byte for byte. Use Go 1.25.3 for Windows (amd64) and Python. The version number is in `latest.json` of the release.

```
go build -trimpath -buildvcs=false -ldflags "-s -w -H=windowsgui -X main.version=VERSION -X main.updateURL=https://github.com/BlustrumLSL/Lubart-Shift-Logic-Drivetrain-Picker/releases/latest/download/" -o LSL-Drivetrain-Picker.exe .
py add_icon.py LSL-Drivetrain-Picker.exe
certutil -hashfile LSL-Drivetrain-Picker.exe SHA256
```

The last line must show the same SHA-256 as the release page.

Some comments name files that are not here (`build.py`, `test_model.js`, `lsl_config.json`). They belong to the workshop where the mods are made and are not part of the program.
