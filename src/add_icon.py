"""Puts the icon and the Windows manifest into the finished program.  Usage:  py add_icon.py program.exe"""
import ctypes, os, struct, sys
HERE = os.path.dirname(os.path.abspath(__file__))

MANIFEST = b"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?><assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
<trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo>
<application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware></windowsSettings></application>
<dependency><dependentAssembly><assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/></dependentAssembly></dependency></assembly>"""


def resources(exe):
    """Icon and manifest (sharp folder dialog) into the finished program"""
    ico = open(os.path.join(HERE, 'picker.ico'), 'rb').read()
    n = struct.unpack_from('<H', ico, 4)[0]
    res, group = [(24, 1, MANIFEST)], struct.pack('<HHH', 0, 1, n)
    for i in range(n):
        head, size, at = ico[6 + 16 * i:14 + 16 * i], *struct.unpack_from('<II', ico, 14 + 16 * i)
        res.append((3, i + 1, ico[at:at + size])); group += head + struct.pack('<IH', size, i + 1)
    res.append((14, 1, group))
    k = ctypes.WinDLL('kernel32', use_last_error=True)
    k.BeginUpdateResourceW.restype = ctypes.c_void_p; k.BeginUpdateResourceW.argtypes = [ctypes.c_wchar_p, ctypes.c_int]
    k.UpdateResourceW.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_ushort, ctypes.c_char_p, ctypes.c_uint]
    k.EndUpdateResourceW.argtypes = [ctypes.c_void_p, ctypes.c_int]
    h = k.BeginUpdateResourceW(exe, 0)
    ok = h and all(k.UpdateResourceW(h, t, i, 0, d, len(d)) for t, i, d in res) and k.EndUpdateResourceW(h, 0)
    assert ok, ctypes.WinError(ctypes.get_last_error())


resources(os.path.abspath(sys.argv[1]))
