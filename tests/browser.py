"""Offline smoke test of the real release file. Python stdlib + installed Chrome/ChromeDriver."""
from pathlib import Path
from contextlib import contextmanager
from urllib.request import build_opener, ProxyHandler, Request
from urllib.error import URLError
import json
import shutil
import socket
import subprocess
import sys
import time

opener = build_opener(ProxyHandler({}))


@contextmanager
def chrome():
    driver = shutil.which("chromedriver")
    if not driver:
        raise SystemExit("Install Chrome and a matching chromedriver on PATH to run this test.")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    root = f"http://127.0.0.1:{port}"
    process = subprocess.Popen([driver, f"--port={port}"])

    def api(path, payload=None, method=None):
        data = None if payload is None else json.dumps(payload).encode()
        req = Request(root + path, data=data, method=method, headers={"Content-Type": "application/json"})
        with opener.open(req, timeout=25) as response:
            return json.load(response)["value"]

    session = None
    try:
        for _ in range(80):
            try:
                if api("/status")["ready"]:
                    break
            except URLError:
                time.sleep(0.1)
        options = {"browserName": "chrome", "goog:loggingPrefs": {"browser": "ALL"},
                   "goog:chromeOptions": {"args": ["--headless", "--disable-background-networking",
                                                    "--disable-sync", "--no-first-run", "--window-size=1280,980"]}}
        details = api("/session", {"capabilities": {"alwaysMatch": options}})
        session = "/session/" + details["sessionId"]
        print("Chrome", details["capabilities"]["browserVersion"])
        yield lambda path, data=None: api(session + path, data)
    finally:
        try:
            if session:
                api(session, method="DELETE")
        finally:
            process.terminate()
            process.wait(timeout=10)


def smoke(call, path):
    def js(script, *args):
        return call("/execute/sync", {"script": script, "args": args})

    def cdp(command, **params):
        return call("/goog/cdp/execute", {"cmd": command, "params": params})

    def set_field(key, value):
        js("""const f=document.getElementById(arguments[0]); f.value=arguments[1];
              f.dispatchEvent(new Event('input', {bubbles:true}))""", key, value)

    def text(key):
        return js("return document.getElementById(arguments[0]).textContent", key)

    def key(value):
        call("/actions", {"actions": [{"type": "key", "id": "keyboard", "actions": [
            {"type": "keyDown", "value": value}, {"type": "keyUp", "value": value}]}]})

    def blocked():
        assert js("return document.querySelector('#copy').disabled")
        assert "RD$2.00" not in text("outcome")
        assert "RD$2.00" not in text("printout")

    cdp("Network.enable")
    cdp("Network.emulateNetworkConditions", offline=True, latency=0, downloadThroughput=0, uploadThroughput=0)
    call("/url", {"url": path.resolve().as_uri()})
    assert js("return location.protocol === 'file:' && !navigator.onLine")
    assert text("aTotal") == "RD$38.00" and text("bTotal") == "RD$36.00"
    assert "RD$2.00" in text("outcome")
    assert js("return [...document.querySelectorAll('tbody td')].map(c=>Number(c.textContent))") == [5,10,3,6,2,4,1,2]
    assert js("return document.querySelectorAll('.sheet .blank').length") == 1
    print("Offline file opened. Verified the example totals, per-copy sheet diagram and counts.")

    js("document.getElementById('pages').focus()")
    key("\ue004")  # Tab
    assert js("return document.activeElement.id") == "range"
    key("1")
    assert text("aTotal") == "RD$26.00"
    set_field("range", "1-3,3")
    blocked()
    assert js("return document.getElementById('range').getAttribute('aria-invalid')") == "true"
    set_field("range", "3-5")
    assert text("aTotal") == "RD$32.00"
    set_field("range", "")
    js("document.querySelector('[value=duplex]').focus()")
    key("\ue012")  # Left arrow chooses simplex
    assert text("bTotal") == "RD$44.00"
    key("\ue014")
    assert text("bTotal") == "RD$36.00"
    set_field("bBasis", "all")
    assert text("bTotal") == "RD$52.00"
    set_field("bBasis", "unknown")
    blocked()
    assert "Not directly comparable" in text("outcome")
    assert not js("return !!document.getElementById('bTotal')")
    set_field("bBasis", "sheets")
    set_field("bCurrency", "EUR")
    blocked()
    assert "Currency labels differ" in text("outcome")
    set_field("bCurrency", "RD$")
    set_field("aRate", "1.005")
    blocked()
    set_field("aRate", "3")
    print("Tab, typing, arrow keys, ranges, all-side billing, unknown basis and currencies passed.")

    # Exercise the local-file clipboard fallback without touching a system clipboard.
    js("""Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});
          document.getElementById('copy').focus()""")
    key("\ue007")  # Enter
    assert js("return document.activeElement.id") == "manual"
    assert js("return document.querySelector('#manual').value") == text("printout")
    assert "RD$38.00 − RD$36.00 = RD$2.00" in text("printout")
    cdp("Emulation.setEmulatedMedia", media="print")
    assert js("""return getComputedStyle(document.querySelector('main')).display==='none' &&
                 getComputedStyle(document.querySelector('#printout')).display==='block'""")
    cdp("Emulation.setEmulatedMedia", media="screen")

    for lang in ("es", "en"):
        js("document.getElementById(arguments[0]).focus()", lang)
        key("\ue007")
        assert js("return document.documentElement.lang") == lang
        assert ("RD$2,00" if lang == "es" else "RD$2.00") in text("outcome")
        for width in (320, 390, 768, 960, 1280):
            cdp("Emulation.setDeviceMetricsOverride", width=width, height=844, deviceScaleFactor=1,
                mobile=width < 500)
            actual, scroll = js("return [innerWidth,document.documentElement.scrollWidth]")
            assert actual == width and scroll <= width + 1, (lang, width, actual, scroll)
            assert js("""return [...document.querySelectorAll('input,select,button')].every(
               e=>e.getBoundingClientRect().width>0 && e.getBoundingClientRect().right<=innerWidth+1)""")
    print("English/Spanish, manual copy, print stylesheet and 320/390/768/960/1280px layouts passed.")
    js("document.getElementById('example').click()")
    blocked()
    assert js("return document.activeElement.id") == "pages"
    set_field("pages", "288")
    call("/refresh", {})
    assert js("return document.getElementById('pages').value") == "5"
    assert js("return performance.getEntriesByType('resource').length") == 0
    severe = [e for e in call("/se/log", {"type": "browser"}) if e["level"] == "SEVERE"]
    assert not severe, severe
    print("Reload restored the sample. No external resources or browser errors.")


if __name__ == "__main__":
    with chrome() as browser:
        smoke(browser, Path(sys.argv[1] if len(sys.argv) > 1 else "dist/PrintSheetPlan.html"))
