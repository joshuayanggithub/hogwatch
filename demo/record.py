"""Make the pictures and animations of README.md, with the demo data (demo.py).

  uv run --with playwright python demo/record.py      needs Google Chrome and ffmpeg

The scenes run at the same time, each with its own demo server. Result: docs/media.
"""
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from concurrent.futures import ProcessPoolExecutor

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = HERE + "/docs/media/"
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
PORT = 8401


class Scene:
    """One browser with the stage page: a menu bar, the panel, the full window and a pointer."""

    def __init__(self, p, port, width=1100, height=720, dark=False):
        self.url = f"http://127.0.0.1:{port}/"
        self.b = p.chromium.launch(executable_path=CHROME, headless=True)
        self.g = self.b.new_context(viewport={"width": width, "height": height}, device_scale_factor=1,
                                    color_scheme="dark" if dark else "light").new_page()
        self.g.add_init_script("if (parent !== window) window.webkit = {messageHandlers: {hogwatch: {postMessage() {}}}}")
        with open(HERE + "/demo/stage.html") as f:
            page = f.read()
        self.g.route(self.url + "stage", lambda r: r.fulfill(body=page, content_type="text/html"))
        self.g.goto(self.url + "stage")
        self.x, self.y, self.frames, self.dir = 560, 420, [], tempfile.mkdtemp()

    def open(self, box, path=""):
        self.g.evaluate("([b, u]) => { const f = document.createElement('iframe'); f.src = u; f.name = 'in-' + b; document.getElementById(b).append(f); }",
                        [box, self.url + path])
        self.g.wait_for_timeout(1800)
        return self.g.frame(name="in-" + box)

    def shot(self):
        path = f"{self.dir}/{len(self.frames):05}.jpg"
        self.g.screenshot(path=path, type="jpeg", quality=93)
        self.frames.append((path, time.time()))

    def wait(self, seconds):
        end = time.time() + seconds
        while time.time() < end:
            self.shot()

    def move(self, x, y, seconds=.55, also=None):
        x0, y0, t0 = self.x, self.y, time.time()
        while (k := min(1, (time.time() - t0) / seconds)) < 1 or (self.x, self.y) != (x, y):
            e = k * k * (3 - 2 * k)
            self.x, self.y = x0 + (x - x0) * e, y0 + (y - y0) * e
            self.g.evaluate("([x, y]) => { mouse.style.left = x + 'px'; mouse.style.top = y + 'px'; }", [self.x, self.y])
            self.g.mouse.move(self.x, self.y)
            if also:
                also(self.x, self.y)
            self.shot()

    def click(self, target, after=.8, seconds=.55):
        r = target.bounding_box()
        self.move(r["x"] + min(r["width"] / 2, 120), r["y"] + r["height"] / 2, seconds)
        self.g.mouse.down()
        self.g.mouse.up()
        self.wait(after)

    def css(self, code):
        self.g.evaluate(code)

    def gif(self, name, width):
        with open(self.dir + "/list", "w") as f:
            for (path, t), (_, after) in zip(self.frames, self.frames[1:]):
                f.write(f"file '{path}'\nduration {after - t:.3f}\n")
        filt = (f"fps=12,scale={width}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];"
                "[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle")
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", self.dir + "/list",
                        "-filter_complex", filt, OUT + name], check=True)
        self.b.close()


def overview(p, port):
    """Click the icon, look at both computers, make the panel larger, open the full window."""
    s = Scene(p, port)
    f = s.open("panel")
    s.wait(.7)
    s.click(s.g.locator("#hog"), 0)
    s.css("panel.classList.add('on'); hog.classList.add('on')")
    s.wait(1.6)
    s.click(f.locator("#pcs button").nth(1), 1.8)
    r = s.g.locator("#panel").bounding_box()
    left, bottom, right = r["x"] + 2, r["y"] + r["height"] - 2, r["x"] + r["width"]
    s.move(left, bottom)
    s.move(right - 820, bottom, 1.6, lambda x, y: s.g.evaluate("w => { panel.style.width = w + 'px'; }", right - x))
    s.wait(1.6)
    s.move(left, bottom, 1.0, lambda x, y: s.g.evaluate("w => { panel.style.width = w + 'px'; }", right - x))
    s.wait(.4)
    s.open("win", "?window")
    s.click(f.locator("#grow"), 0)
    s.css("panel.classList.remove('on'); hog.classList.remove('on'); win.classList.add('on')")
    s.wait(1.8)
    w = s.g.frame(name="in-win")
    s.click(w.locator("#pcs button").nth(2), 3)
    s.gif("overview.gif", 900)


def jobs(p, port):
    """Commands arrive, go to a computer, wait for a free place, and end."""
    s = Scene(p, port, 1040, 700)
    s.css("bar.remove(); panel.remove(); Object.assign(win.style, {left: '30px', top: '34px'}); win.classList.add('on')")
    s.css("mouse.style.left = '600px'")
    f = s.open("win", "?window#jobs")
    s.wait(11)
    s.click(f.locator(".job.waiting").first, 2.6)
    s.click(f.locator(".job.sel").first, 5)
    s.gif("jobs.gif", 900)


def quit_(p, port):
    """Find a process, see what started it, and stop it."""
    s = Scene(p, port, 460, 700)
    s.css("panel.style.right = '50px'; panel.classList.add('on'); hog.classList.add('on')")
    f = s.open("panel")
    s.wait(.6)
    s.move(230, 500)
    for _ in range(12):
        s.g.mouse.wheel(0, 34)
        s.shot()
    s.click(f.locator("#view button").nth(1), 1)
    s.click(f.locator("#list button[data-org]", has_text="Terminal").first, 1.2)
    ses = f.locator("#list button[data-ses]")
    if ses.count():
        s.click(f.locator("#list button[data-ses]", has_text="web-shop").first, 1.2)
    row = f.locator("#list .row", has_text="tsc (node)").last
    s.click(row.locator(".pn"), 1.8)
    r = row.bounding_box()
    s.move(r["x"] + r["width"] - 60, r["y"] + 13)
    s.wait(.5)
    s.click(row.locator("text=Force quit"), 1.3)
    s.click(f.locator(".sheet .red"), 2)
    s.gif("quit.gif", 460)


STILLS = [("panel-mac", 360, 760, "", "", "light"), ("panel-desktop", 360, 760, "", '{"pc":"linux-box"}', "dark"),
          ("panel-origins", 360, 760, "", '{"view":"org"}', "light"), ("panel-jobs", 360, 760, "#jobs", "", "dark"),
          ("window-mac", 1200, 780, "?window", "", "light"), ("window-desktop", 1200, 900, "?window", '{"pc":"linux-box"}', "dark"),
          ("window-jobs", 1200, 820, "?window#jobs", "", "light"), ("window-settings", 1000, 520, "?window#settings", "", "light")]


def still(p, port, name, w, h, path, store, colour):
    b = p.chromium.launch(executable_path=CHROME, headless=True)
    g = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1.5, color_scheme=colour).new_page()
    if store:
        g.add_init_script(f"localStorage['hogwatch{'-window' if 'window' in path else ''}'] = {store!r}")
    g.goto(f"http://127.0.0.1:{port}/{path}")
    g.wait_for_timeout(13500 if "jobs" in name else 2500)
    if name == "panel-origins":
        g.click("#list button[data-org]:has-text('Terminal')")
        g.evaluate("document.querySelector('#find').scrollIntoView()")
        g.wait_for_timeout(400)
    if name == "window-jobs":
        g.click(".job.waiting")
        g.mouse.move(2, 2)
        g.wait_for_timeout(300)
    g.screenshot(path=OUT + name + ".png")
    b.close()


def run(job):
    port, name, args = job
    server = subprocess.Popen([sys.executable, HERE + "/demo/demo.py", str(port)], stdout=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/icons.js").read(1)
                break
            except OSError:
                time.sleep(.1)
        with sync_playwright() as p:
            globals()[name](p, port, *args)
        return f"{name} {args[0] if args else ''}: done"
    finally:
        server.kill()


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    want = [("overview", ()), ("jobs", ()), ("quit_", ())] + [("still", s) for s in STILLS]
    want = [w for w in want if len(sys.argv) < 2 or re.search(sys.argv[1], " ".join([w[0], str(w[1][:1])]))]
    with ProcessPoolExecutor(6) as pool:
        for line in pool.map(run, [(PORT + i, n, a) for i, (n, a) in enumerate(want)]):
            print(line, flush=True)
