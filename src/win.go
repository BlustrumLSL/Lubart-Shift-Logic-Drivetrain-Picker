package main

// Windows calls: registry, drives, browser, message, folder dialog. No other packages needed.

import (
	"errors"
	"runtime"
	"syscall"
	"unsafe"
)

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	ole32    = syscall.NewLazyDLL("ole32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
)

func w(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

func regText(root syscall.Handle, key, name string) string {
	var h syscall.Handle
	if syscall.RegOpenKeyEx(root, w(key), 0, syscall.KEY_READ, &h) != nil {
		return ""
	}
	defer syscall.RegCloseKey(h)
	buf := make([]uint16, 1024)
	n, typ := uint32(len(buf)*2), uint32(0)
	if syscall.RegQueryValueEx(h, w(name), nil, &typ, (*byte)(unsafe.Pointer(&buf[0])), &n) != nil || typ != syscall.REG_SZ {
		return ""
	}
	return syscall.UTF16ToString(buf)
}

func steamFolders() []string {
	return []string{regText(syscall.HKEY_CURRENT_USER, `Software\Valve\Steam`, "SteamPath"),
		regText(syscall.HKEY_LOCAL_MACHINE, `SOFTWARE\WOW6432Node\Valve\Steam`, "InstallPath"),
		regText(syscall.HKEY_LOCAL_MACHINE, `SOFTWARE\Valve\Steam`, "InstallPath")}
}

// Fixed drives only: no network, no empty card readers
func fixedDrives() (out []string) {
	mask, _, _ := kernel32.NewProc("GetLogicalDrives").Call()
	for i := 0; i < 26; i++ {
		d := string(rune('A'+i)) + `:\`
		if mask&(1<<i) != 0 {
			if t, _, _ := kernel32.NewProc("GetDriveTypeW").Call(uintptr(unsafe.Pointer(w(d)))); t == 3 {
				out = append(out, d)
			}
		}
	}
	return
}

func openBrowser(url string) bool {
	r, _, _ := shell32.NewProc("ShellExecuteW").Call(0, uintptr(unsafe.Pointer(w("open"))), uintptr(unsafe.Pointer(w(url))), 0, 0, 1)
	return r > 32
}

func message(s string) {
	user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(w(s))), uintptr(unsafe.Pointer(w("LSL Drivetrain Picker"))), 0x40000|0x30)
}

type comObj struct{ vt *[32]uintptr }

func (o *comObj) call(i int, a ...uintptr) uintptr {
	r, _, _ := syscall.SyscallN(o.vt[i], append([]uintptr{uintptr(unsafe.Pointer(o))}, a...)...)
	return r
}

var errCancel = errors.New("cancel")

// pickFolder shows the usual folder dialog of Windows above the browser. Its owner is a hidden topmost window, else the dialog can open behind.
func pickFolder(title string) (string, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if hr, _, _ := ole32.NewProc("CoInitializeEx").Call(0, 2); int32(hr) < 0 {
		return "", errors.New("CoInitializeEx")
	}
	defer ole32.NewProc("CoUninitialize").Call()
	clsid := syscall.GUID{Data1: 0xDC1C5A9C, Data2: 0xE88A, Data3: 0x4dde, Data4: [8]byte{0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7}}
	iid := syscall.GUID{Data1: 0xD57C7288, Data2: 0xD4AD, Data3: 0x4768, Data4: [8]byte{0xBE, 0x02, 0x9D, 0x96, 0x95, 0x32, 0xD9, 0x60}}
	var dlg *comObj
	if hr, _, _ := ole32.NewProc("CoCreateInstance").Call(uintptr(unsafe.Pointer(&clsid)), 0, 1, uintptr(unsafe.Pointer(&iid)), uintptr(unsafe.Pointer(&dlg))); int32(hr) < 0 || dlg == nil {
		return "", errors.New("CoCreateInstance")
	}
	defer dlg.call(2)
	var opt uint32
	dlg.call(10, uintptr(unsafe.Pointer(&opt)))
	dlg.call(9, uintptr(opt|0x20|0x40)) // FOS_PICKFOLDERS, FOS_FORCEFILESYSTEM
	t := w(title)
	dlg.call(17, uintptr(unsafe.Pointer(t)))
	owner, _, _ := user32.NewProc("CreateWindowExW").Call(0x8|0x80, uintptr(unsafe.Pointer(w("Static"))), 0, 0x80000000, 0, 0, 0, 0, 0, 0, 0, 0) // topmost, not in the taskbar
	defer user32.NewProc("DestroyWindow").Call(owner)
	user32.NewProc("SetForegroundWindow").Call(owner)
	if hr := dlg.call(3, owner); int32(hr) < 0 {
		return "", errCancel
	}
	var item *comObj
	if hr := dlg.call(20, uintptr(unsafe.Pointer(&item))); int32(hr) < 0 || item == nil {
		return "", errCancel
	}
	defer item.call(2)
	var p *uint16
	if hr := item.call(5, 0x80058000, uintptr(unsafe.Pointer(&p))); int32(hr) < 0 || p == nil { // SIGDN_FILESYSPATH
		return "", errCancel
	}
	defer ole32.NewProc("CoTaskMemFree").Call(uintptr(unsafe.Pointer(p)))
	return syscall.UTF16ToString(unsafe.Slice(p, 32768)[:lenW(p)]), nil
}

func lenW(p *uint16) (n int) {
	for *(*uint16)(unsafe.Add(unsafe.Pointer(p), n*2)) != 0 {
		n++
	}
	return
}
