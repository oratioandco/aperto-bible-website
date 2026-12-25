#!/usr/bin/env python3
"""Scripted walk at 390 px: before (main build) and after (this branch), side by side.
Usage: python3 shoot.py <dist-before> <dist-after> <out-dir>   (one headless browser, closed at the end)"""
import http.server, socketserver, sys, threading, functools
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image

before, after, out = map(Path, sys.argv[1:4])
out.mkdir(parents=True, exist_ok=True)

def serve(root):
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(root))
    h.log_message = lambda *a, **k: None
    s = socketserver.TCPServer(("127.0.0.1", 0), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s

SHOTS = [
    ("1-de-psalm23-note-v2", "/de/psalms/23/der-hirte/", 2, "note"),
    ("2-en-psalm23-note-v4", "/en/psalms/23/the-shepherd/", 4, "note"),
    ("3-pl-psalm23-v1", "/pl/psalms/23/pasterz/", 1, "verse"),
]

KEY_JS = """(verse) => { for (const el of document.querySelectorAll(`.footnote-inline[data-verse="${verse}"]`)) {
  if (/\\\\it|\\*|\\\\nd/.test(el.querySelector('.footnote-tooltip-content').textContent)) return el.dataset.fnKey; } return null; }"""
keys = {}

servers = {"before": serve(before), "after": serve(after)}
with sync_playwright() as p:
    b = p.chromium.launch()
    try:
        for name, url, verse, kind in SHOTS:
            files = []
            for label, srv in servers.items():
                ctx = b.new_context(viewport={"width": 390, "height": 1000}, device_scale_factor=2, is_mobile=True, has_touch=True)
                pg = ctx.new_page()
                pg.goto(f"http://127.0.0.1:{srv.server_address[1]}{url}")
                pg.wait_for_load_state("networkidle")
                verse_el = pg.locator(f'.verse-text:has([data-verse-anchor="{verse}"])').first
                if kind == "note":
                    if label == "before":
                        keys[name] = pg.evaluate(KEY_JS, verse)
                    inline = pg.locator(f'.footnote-inline[data-fn-key="{keys[name]}"]').first
                    inline.scroll_into_view_if_needed()
                    inline.locator(".footnote-trigger").tap()
                    pg.wait_for_timeout(400)
                    box = inline
                else:
                    box = verse_el
                box.scroll_into_view_if_needed()
                pg.evaluate("window.scrollBy(0,-80)")
                pg.wait_for_timeout(300)
                f = out / f"{name}-{label}.png"
                pg.screenshot(path=str(f))
                files.append(f)
                ctx.close()
            a, c = Image.open(files[0]), Image.open(files[1])
            w = Image.new("RGB", (a.width + c.width + 40, max(a.height, c.height)), "white")
            w.paste(a, (0, 0)); w.paste(c, (a.width + 40, 0))
            w.convert("RGB").save(out / f"{name}-before-after.jpg", quality=80)
            for f in files: f.unlink()
    finally:
        b.close()
        for s in servers.values(): s.shutdown()
