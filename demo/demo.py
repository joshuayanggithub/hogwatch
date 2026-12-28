#!/usr/bin/env python3
"""Hogwatch with invented data: no setup, nothing is measured, nothing can be stopped.

  python3 demo/demo.py          then open http://127.0.0.1:8399/         (the panel)
                                or        http://127.0.0.1:8399/?window  (the full window)

The pictures in README.md come from here. The jobs start again when the page is loaded.
"""
import http.server
import importlib.machinery
import importlib.util
import json
import math
import os
import random
import sys
import time
import urllib.parse

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8399
sys.dont_write_bytecode = True
load = importlib.machinery.SourceFileLoader("router", HERE + "/hogwatch-run")
router = importlib.util.module_from_spec(importlib.util.spec_from_loader("router", load))
load.exec_module(router)                        # the real rules and the real decision
with open(HERE + "/rules.txt") as f:
    RULES = router.parse_rules(f.read())[0]
GB, TB = 1024, 10**12
begin = time.time()
stopped = set()
limits = {"mac": 1, "cpu": 2, "gpu": 1}
alerts = {"This Mac": {"app_mem_mb": 5120, "proc_mem_mb": 2048, "cpu_percent": 90, "cpu_samples": 4,
                       "disk_free_gb": 10, "swap_used_gb": 20, "cooldown_min": 30},
          "linux-box": {"app_mem_mb": 32768, "proc_mem_mb": 16384, "cpu_percent": 90, "cpu_samples": 4,
                        "disk_free_gb": 10, "swap_used_percent": 85, "cooldown_min": 30}}


def wave(low, high, speed=1.0, shift=0.0, t=None):
    t = (time.time() if t is None else t) * speed + shift
    x = (math.sin(t / 7) + math.sin(t / 3.1 + 1) * .5 + math.sin(t / 17 + 2) * .8) / 4.6 + .5
    return low + (high - low) * x


# app, origin, session, [(label, program, MB, CPU %, GPU MB)]
MAC = [
    ("Google Chrome", "Google Chrome", "", [("Google Chrome", "Google Chrome", 910, 6, 0)] + [
        ("Google Chrome Helper", "Google Chrome Helper", m, c, 0) for m, c in ((740, 9), (520, 3), (410, 1), (380, 1), (300, 0))]),
    ("Xcode", "Xcode", "", [("Xcode", "Xcode", 2450, 12, 0), ("SourceKitService", "SourceKitService", 980, 20, 0)]),
    ("node", "Terminal", "claude in web-shop", [("vite (node)", "node", 640, 14, 0), ("tsc (node)", "node", 420, 31, 0),
                                                ("@playwright/mcp (node)", "node", 180, 0, 0)]),
    ("claude", "Terminal", "claude in web-shop", [("claude", "claude", 610, 8, 0)]),
    ("codex", "Terminal", "codex in ios-app", [("codex", "codex", 380, 5, 0)]),
    ("Slack", "Slack", "", [("Slack", "Slack", 690, 1, 0)]),
    ("Spotify", "Spotify", "", [("Spotify", "Spotify", 430, 2, 0)]),
    ("python", "Terminal", "", [("jupyter (python)", "python", 520, 3, 0)]),
    ("WindowServer", "System", "", [("WindowServer", "WindowServer", 700, 11, 0)]),
]
LINUX = [
    ("python", "Terminal", "", [("train.py (python)", "python", 9800, 210, 11800), ("fit.py (python)", "python", 3100, 96, 0)]),
    ("ollama", "ollama.service", "", [("ollama", "ollama", 5200, 12, 5100)]),
    ("node", "hogwatch-queue.service", "", [("vite (node)", "node", 1400, 88, 0), ("esbuild", "esbuild", 610, 120, 0)]),
    ("jellyfin", "jellyfin.service", "", [("jellyfin", "jellyfin", 1150, 3, 0)]),
    ("Firefox", "Firefox", "", [("firefox", "firefox", 1650, 4, 0), ("Web Content", "firefox", 820, 2, 0)]),
    ("postgres", "postgresql.service", "", [("postgres", "postgres", 640, 1, 0)]),
]


def processes(table, first):
    out, pid = [], first
    for app, org, ses, procs in table:
        for i, (label, name, mem, cpu, gpu) in enumerate(procs):
            pid += 7
            if pid not in stopped:
                out.append({"pid": pid, "name": name, "label": label, "app": app, "org": org, "ses": ses, "sid": ses and "s-" + ses,
                            "mem": mem * wave(.97, 1.03, .4, pid), "cpu": cpu * wave(.5, 1.5, .8, pid),
                            "gpu": gpu, "main": i == 0, "id": "" if org == "System" else "demo%08d" % pid})
    return out


def drive(name, size, kind):
    return {"id": name, "name": name, "size": size, "kind": kind, "state": "ok"}


def place(name, fs, method, drives, used, usable, fail=0):
    return {"name": name, "fs": fs, "method": method, "drives": drives, "state": "ok", "note": "",
            "raw": sum(d["size"] for d in drives), "used": used * usable, "free": (1 - used) * usable, "can_fail": fail}


NVME = drive("NVMe SSD 2 TB", 2 * TB, "SSD")
DISKS = {"This Mac": [place("Main disk", "APFS", "single", [drive("Apple SSD", TB, "SSD")], .71, .995 * TB)],
         "linux-box": [place("Main disk", "ext4", "single", [NVME], .44, 1.9 * TB),
                       place("tank", "ZFS", "raidz1", [drive(f"Hard disk {i}", 8 * TB, "Hard disk") for i in (1, 2, 3)],
                             .38, 15.6 * TB, 1),
                       place("/mnt/media", "btrfs", "raid1", [drive(f"SSD {i}", TB, "SSD") for i in (1, 2)], .94, .98 * TB, 1)]}


def now(pc):
    mac = pc == "This Mac"
    t = time.time()
    procs = processes(MAC, 400) if mac else processes(LINUX, 2000)
    cpu = wave(28, 74) if mac else wave(40, 82, 1, 40)
    machine = {"total": 24 * GB, "parts": [["App", wave(8.6, 9.6, .3) * GB], ["Wired", 3.1 * GB], ["Compressed", 2.7 * GB]],
               "pressure": "Low", "load": [4.2, 3.9, 3.1]} if mac else {
               "total": 64 * GB, "parts": [["Used", wave(25, 28, .3) * GB]], "pressure": "", "load": [6.4, 5.8, 5.1]}
    machine["storage"] = {"places": DISKS[pc], "unused": []}
    gpu = ({"name": "Apple M4", "cores": 10, "shared": True, "use": wave(14, 46), "mem": 1650, "draw": wave(14, 46), "tile": wave(9, 30)} if mac else
           {"name": "GeForce RTX 4090", "use": wave(78, 99), "mem": 16900, "total": 24576, "temp": wave(61, 68), "watt": wave(270, 330),
            "watt_max": 450, "mhz": 2610, "mhz_max": 3105, "fan": 52, "enc": 0, "dec": 0})
    n = 10 if mac else 16
    cores = [round(wave(5, 100, 1, i * 9)) for i in range(n)]
    chip = {"name": "Apple M4" if mac else "AMD Ryzen 7 7700", "kinds": ["E"] * 6 + ["P"] * 4 if mac else [], "real": n if mac else 8, "cores": cores,
            "user": cpu * .72, "system": cpu * .28, "wait": .6, **({} if mac else {"mhz": 5120})}
    return {"computers": [{"name": "This Mac", "state": "ok"}, {"name": "linux-box", "state": "high"}],
            "t": t - t % 60, "cpu": cpu, "swap": 7400 if mac else 0, "squeezed": [["Xcode", 4100], ["Google Chrome", 3200], ["Terminal", 1900]] if mac else [], "gpu": gpu, "chip": chip, "machine": machine, "icons": [],
            "limits": {"swap": alerts[pc].get("swap_used_gb", 0) * 1024, "proc": alerts[pc]["proc_mem_mb"], "app": alerts[pc]["app_mem_mb"], "ignore": ["WindowServer"]},
            "procs": procs, "alerts": [{"t": t - 2400, "title": "CPU: fit.py at 98%", "more": "for 5 min"},
                                       {"t": t - 9000, "title": "Memory: python grew by 3.1 GB", "more": "in 30 min"}],
            "details": {"at": str(t // 60), "cores": cores, "uptime": 640000,
                        "temps": [["Chip, hottest", wave(52, 64), 100], ["SSD", 41, 75]] if mac else
                        [["CPU", wave(58, 71), 88], ["GPU", wave(61, 68), 85], ["Disk 1", 38, 60]],
                        "gpu": None,
                        "read": wave(1e6, 9e7), "write": wave(1e6, 4e7, 1, 5), "up": wave(1e4, 9e5), "down": wave(1e5, 8e6, 1, 9)}}


def history(pc, span):
    long = {"1h": 3600, "12h": 43200, "24h": 86400, "1w": 604800, "30d": 2592000}[span]
    end = time.time()
    t = [end - long + long * i / 90 for i in range(91)]
    k = 0 if pc == "This Mac" else 40
    rnd = random.Random(k + long)
    line = lambda a, b, s: [max(0, wave(a, b, 1, s + k, i * 1.7) + rnd.uniform(-.05, .05) * (b - a)) for i in range(91)]
    return {"from": t[0], "to": end, "t": t, "cpu": line(15, 85, 0), "mem": line(52, 66, 9), "gpu": line(20, 100, 3) if k else line(12, 48, 3),
            "read": line(0, 9e7, 4), "write": line(0, 5e7, 6), "up": line(0, 9e5, 1), "down": line(0, 8e6, 8), "temp": line(48, 74, 2), "swap": line(3, 9, 5) if k == 0 else [0] * 91}


# start (s after the page was loaded), length, command, project, who, name, GPU
PLAN = [(-600, 420, "npx playwright test", "web-shop", "Claude", None), (-900, 95, "python3 fit.py", "forecast", "You", None),
        (-1500, 230, "xcodebuild -scheme App test", "ios-app", "Codex", None),
        (-150, 2600, "python3 train.py --epochs 40", "vision", "You", "Train the small model"),
        (2, 16, "npm run build", "web-shop", "Claude", None), (5, 60, "xcodebuild -scheme App build", "ios-app", "Codex", None),
        (8, 45, "pytest -q", "forecast", "Codex", None), (11, 50, "ffmpeg -i talk.mov talk.mp4", "slides", "You", None)]


def job_list():
    t, run, out = time.time() - begin, {"mac": [], "cpu": [], "gpu": []}, []
    for i, (at, length, cmd, project, who, name) in enumerate(PLAN):
        if t < at:
            continue
        q, rule, why, other = router.decide(cmd, "/p", RULES, gpu=bool(name))
        ends = sorted(x for x in run[q] if x > at)
        start = at if len(ends) < limits[q] else ends[-limits[q]]
        end = start + length
        run[q].append(end)
        state = "waiting" if t < start else "running" if t < end else "done"
        busy = {"mac": "Mac", "cpu": "Desktop CPU"}.get(q, "Desktop GPU")
        out.append({"id": "122514-%04x" % (i + 1), "t": begin + at, "by": who, "name": name or cmd, "project": project, "cmd": cmd,
                    "queue": q, "rule": rule, "reason": why, "other": other, "state": state, "code": 0,
                    "now": f"{busy} already runs {limits[q]} job{'s' * (limits[q] > 1)}" if state == "waiting" else "",
                    "started": begin + start if t >= start else None, "ended": begin + end if t >= end else None,
                    "seen": {"mac": {"cpu": 71, "free": 31, "gpu_free": None}, "desktop": {"cpu": 34, "free": 61, "gpu_free": 7600}}})
    live = [j for j in out if j["state"] != "done"]
    return live[::-1] + sorted((j for j in out if j["state"] == "done"), key=lambda j: -j["ended"])


def jobs():
    rules = {}
    for q, words, why in RULES:
        rules.setdefault((q, why), []).append(" ".join(words))
    return {"jobs": job_list() + OLD, "desktop": True, "limits": limits, "rules": [[q, ", ".join(w), why] for (q, why), w in rules.items()],
            "hints": HINTS, "hook": "catch", "caught": 14,
            "mac": {"cpu": wave(28, 74), "free": 8.4, "total": 24, "swap": 1.3, "gpu": None},
            "desk": {"cpu": wave(40, 82, 1, 40), "free": 38, "total": 64, "swap": 0, "gpu": {"use": 91, "mem": 16900, "total": 24576}}}


# The day before: slow commands without the queue, and jobs that used it.
def day_before():
    rnd, hints, old = random.Random(4), [], []
    kinds = [("swift test", "ios-app", 90), ("xcodebuild -scheme App build", "ios-app", 200), ("npm run build", "web-shop", 60), ("npx vitest run", "web-shop", 45),
             ("python3 fit.py", "forecast", 240), ("pytest -q", "forecast", 70), ("ffmpeg -i talk.mov talk.mp4", "slides", 400)]
    for i in range(64):
        cmd, project, length = rnd.choice(kinds)
        t, length = begin - 2400 - rnd.choice((rnd.uniform(0, 22000), rnd.uniform(50000, 80000))), length * rnd.uniform(.5, 1.8)
        q, rule, why, other = router.decide(cmd, "/p", RULES)
        if i % 3 == 0:
            hints.append({"t": t + length, "name": cmd, "project": project, "queue": q, "seconds": round(length), "reason": why})
        else:
            old.append({"id": "122513-%04x" % i, "t": t, "by": rnd.choice(("Claude", "Codex")), "name": cmd, "project": project, "cmd": cmd, "queue": q, "rule": rule,
                        "reason": why, "other": other, "state": "failed" if i == 7 else "done", "code": int(i == 7), "now": "", "started": t + 1, "ended": t + length, "seen": {}})
    return hints, old


HINTS, OLD = day_before()
LOG = "> web-shop@2.1.0 build\n> vite build\n\nvite v7.1.0 building for production...\n✓ 412 modules transformed.\ndist/index.html        0.61 kB\ndist/assets/index.js   188.20 kB\n✓ built in 14.2s\n"


def proc(pc, pid):
    p = next(p for p in now(pc)["procs"] if p["pid"] == pid)
    org = p["org"]
    return {"pid": pid, "label": p["label"], "name": p["name"], "app": p["app"], "ppid": 311, "org": org, "ses": p["ses"], "user": "sam",
            "how": "parent processes", "cwd": "~/code/" + (p["ses"].split(" in ")[-1] or "home"), "cmd": p["name"] + " --example", "up": "02:14:07",
            "th": 24, "chain": [[311, org], [1, "launchd"]]}


FILES = {"": "index.html", "panel.js": "panel.js", "jobs.js": "jobs.js", "icons.js": "icons.js", "uPlot.js": "uPlot.iife.min.js", "uPlot.css": "uPlot.min.css"}


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def reply(self, body, kind="application/json", code=200):
        body = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", kind + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        global begin
        u = urllib.parse.urlsplit(self.path)
        page, o = u.path[1:], dict(urllib.parse.parse_qsl(u.query))
        if page in FILES:
            if not page:
                begin = time.time()
            with open(f"{HERE}/panel/{FILES[page]}", "rb") as f:
                return self.reply(f.read(), {"js": "text/javascript", "css": "text/css"}.get(page.rsplit(".")[-1], "text/html"))
        try:
            q, rule, why, other = router.decide(o.get("cmd", ""), "/p", RULES)
            self.reply({"now": lambda: now(o["pc"]), "history": lambda: history(o["pc"], o["span"]), "jobs": jobs,
                        "joblog": lambda: {"log": LOG}, "proc": lambda: proc(o["pc"], int(o["pid"])),
                        "ask": lambda: {"queue": q, "rule": rule, "reason": why, "other": other},
                        "settings": lambda: {"computers": [{"name": k, "limits": v} for k, v in alerts.items()]}}[page]())
        except (KeyError, StopIteration):
            self.reply({"problem": "Not in the demo."}, code=404)

    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path == "/stop":
            stopped.add(b["pid"])
        elif self.path == "/limit":
            limits[b["queue"]] = max(1, int(b["n"]))
        elif self.path == "/settings":
            alerts[b["pc"]][b["key"]] = b["value"]
        self.reply({"problem": "" if self.path != "/job" else "The demo has no real jobs."})


if __name__ == "__main__":
    print(f"Panel: http://127.0.0.1:{PORT}/   Full window: http://127.0.0.1:{PORT}/?window")
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
