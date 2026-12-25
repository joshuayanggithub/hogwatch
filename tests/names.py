# Tests the useful names, the origins and the removal of secrets, with made-up
# process lists. The last part starts one test process with a made-up secret in its
# arguments and checks that a real measurement and now.json do not contain it.
# All secrets here are made up.
import importlib.machinery
import importlib.util
import json
import os
import stat
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "hogwatch")
loader = importlib.machinery.SourceFileLoader("hw", path)
hw = importlib.util.module_from_spec(importlib.util.spec_from_loader("hw", loader))
loader.exec_module(hw)
failed = 0


def check(name, got, want):
    global failed
    failed += got != want
    print("PASS" if got == want else "FAIL", name, "" if got == want else f"\n  got  {got}\n  want {want}")


# ---- secrets
FAKE = "FAKE0secret0value0123456789abcdef"
cases = [
    ("--token=" + FAKE, "--token=***"),
    ("--password hunter2 --port 80", "--password *** --port 80"),
    ("--api-key abc --verbose", "--api-key *** --verbose"),
    ("--use-mock-keychain --headless", "--use-mock-keychain --headless"),
    ("curl -H Authorization: Bearer abcdef https://x.org", "curl -H Authorization: Bearer *** https://x.org"),
    ("git clone https://joe:pa55word@github.com/a/b", "git clone https://***@github.com/a/b"),
    ("open https://x.org/cb?code=1&access_token=zzz&b=2", "open https://x.org/cb?code=1&access_token=***&b=2"),
    ("API_KEY=secretvalue node app.js", "API_KEY=*** node app.js"),
    ('run {"token":"abc"}', 'run {"token":***'),
    ("use sk-ant-api03-abcdefghijklmnop now", "use *** now"),
    ("x ghp_abcdefghijklmnopqrstuvwx", "x ***"),
    ("id " + FAKE, "id ***"),
    ("--profile-directory=Default --type=renderer", "--profile-directory=Default --type=renderer"),
    ("rustc --target aarch64-unknown-linux-gnu", "rustc --target aarch64-unknown-linux-gnu"),
    ("/usr/bin/python3 /home/u/train.py --epochs 10", "/usr/bin/python3 /home/u/train.py --epochs 10"),
    ("-u admin:pw http://x", "-u *** http://x"),
]
for raw, want in cases:
    check("redact: " + want, hw.redact(raw), want)
long = "node app.js " + "--flag " * 80 + "--secret=" + FAKE
check("redact: cut after removal", FAKE not in hw.redact(long) and len(hw.redact(long)) <= 300, True)
check("redact: a cut secret is not shown", FAKE[:20] not in hw.redact("x " * 280 + FAKE * 3), True)

# ---- useful names
names = [
    ("node", "node /Users/u/.npm/_npx/1a/node_modules/@playwright/mcp/cli.js --headless", "@playwright/mcp (node)"),
    ("node", "node /Users/u/p/node_modules/vite/bin/vite.js --port 5173", "vite (node)"),
    ("node", "node /Users/u/p/node_modules/.bin/tsc -w", "tsc (node)"),
    ("node", "node /Users/u/p/server/index.js", "server (node)"),
    ("node", "node --require ./hook.js /Users/u/p/worker.mjs", "worker (node)"),
    ("node", "node -e console.log(1)", "node"),
    ("node", "node", "node"),
    ("Python", "/opt/homebrew/Python.app/Contents/MacOS/Python -I /Users/u/.local/bin/hogwatch daemon", "hogwatch (Python)"),
    ("python3.12", "python3.12 -m pytest -q", "pytest (python3.12)"),
    ("python3", "python3 -c import time", "python3"),
    ("sh", "sh -c FOO=1 xcodebuild -scheme App", "xcodebuild (sh)"),
    ("zsh", "-zsh", "zsh"),
    ("sh", "sh -c 3<&0; ffmpeg -i x.mp4", "ffmpeg (sh)"),
    ("npx", "npx -y @modelcontextprotocol/server-github@1.2", "@modelcontextprotocol/server-github (npx)"),
    ("npm", "npm run dev", "run dev (npm)"),
    ("npm", "npm exec playwright-mcp", "playwright-mcp (npm)"),
    ("uv", "uv run pytest", "pytest (uv)"),
    ("uv", "uv run --python 3.13 python /home/u/train.py", "train (uv)"),
    ("npx", "npx tsx /home/u/watch.ts", "watch (npx)"),
    ("chrome-remote-d", "/usr/bin/python3 /opt/google/chrome-remote-desktop/chrome-remote-desktop --start", "chrome-remote-desktop"),
    ("java", "java -Xmx2g -jar /opt/app/server-1.0.jar", "server-1.0 (java)"),
    ("java", "java -cp a.jar org.gradle.launcher.daemon.bootstrap.GradleDaemon 8.5", "GradleDaemon (java)"),
    ("gnome-session-b", "/usr/libexec/gnome-session-binary --session=ubuntu", "gnome-session-binary"),
    ("chrome", "/opt/google/chrome/chrome --type=renderer", "chrome"),
]
for name, args, want in names:
    check("label: " + want, hw.label(name, hw.redact(args)), want)

# ---- origins on a made-up Mac
H = "/Users/u"


def P(pid, ppid, name, path=None, user="u", args=None, cwd="", **more):
    path = path or "/usr/local/bin/" + name
    return pid, dict(pid=pid, ppid=ppid, name=name, path=path, user=user, app=hw.app_of(path),
                     args=hw.redact(args if args is not None else name), cwd=cwd, pgid=more.pop("pgid", pid),
                     mem=10.0, **more)


CMUX = "/Applications/cmux.app/Contents/MacOS/cmux"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
HELPER = "/Applications/Google Chrome.app/Contents/Frameworks/G.framework/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper"
SIM = "/Library/Developer/PrivateFrameworks/CoreSimulator.framework/Resources/bin/launchd_sim"
PY = "/opt/homebrew/Cellar/python/Frameworks/Python.framework/Versions/3/Resources/Python.app/Contents/MacOS/Python"
mac = dict([
    P(1, 0, "launchd", "/sbin/launchd", "root"),
    P(100, 1, "cmux", CMUX, resp=100),
    P(101, 100, "login", "/usr/bin/login", "root"),
    P(102, 101, "-zsh", "-zsh", cwd=H),
    P(103, 102, "claude", cwd=H + "/Documents/proj"),
    P(104, 103, "node", args="node /x/node_modules/@playwright/mcp/cli.js --api-key " + FAKE, cwd=H + "/Documents/proj"),
    P(105, 103, "claude", args="claude -p hi", cwd=H + "/Documents/proj"),
    P(107, 100, "login", "/usr/bin/login", "root"),
    P(108, 107, "-zsh", "-zsh", cwd=H),
    P(109, 108, "codex", cwd=H + "/Documents/other"),
    P(110, 109, "python3", args="python3 -m pytest", cwd=H + "/Documents/other"),
    P(200, 1, "node", args="node /p/node_modules/vite/bin/vite.js", resp=100),
    P(201, 1, "node", args="node /p/build.js", resp=201, pgid=103),
    P(202, 1, "node", args="node /p/lost.js", resp=202),
    P(300, 1, "WindowServer", "/System/Library/PrivateFrameworks/SkyLight.framework/Resources/WindowServer", "_windowserver"),
    P(301, 1, "trustd", "/usr/libexec/trustd", resp=301),
    P(400, 1, "launchd_sim", SIM, resp=400),
    P(401, 400, "SpringBoard", "/Library/Developer/CoreSimulator/Volumes/iOS/RuntimeRoot/System/Library/CoreServices/SpringBoard.app/SpringBoard"),
    P(500, 1, "Google Chrome", CHROME, resp=500),
    P(501, 500, "Google Chrome Helper", HELPER, args="Google Chrome Helper --type=renderer"),
    P(600, 1, "Python", PY, args=PY + " -I /Users/u/.local/bin/hogwatch daemon", resp=600),
    P(700, 1, "claude", cwd=H, resp=100),
    P(701, 700, "claude bg-pty-host", cwd="/private/tmp/cc-daemon-501/x/spare"),
    P(702, 701, "claude bg-spare", cwd=H + "/Documents/proj"),
    P(703, 702, "zsh", cwd=H + "/Documents/proj"),
    P(704, 703, "xcodebuild", "/Applications/Xcode.app/Contents/Developer/usr/bin/xcodebuild"),
    P(800, 1, "agy", cwd=H, resp=100),
])
hw.origins(mac, "u", H, mac=True)
got = {pid: (p["org"], p["how"], p["ses"]) for pid, p in mac.items()}
want = {
    104: ("cmux", "p", "claude · proj"), 105: ("cmux", "p", "claude · proj"),
    110: ("cmux", "p", "codex · other"), 102: ("cmux", "p", ""),
    200: ("cmux", "r", "vite (node) · started by macOS"), 201: ("cmux", "g", "claude · proj"),
    202: ("Started by the system", "n", ""), 300: ("System", "s", ""), 301: ("System", "s", ""),
    401: ("Simulator", "p", ""), 501: ("Google Chrome", "p", ""),
    600: ("Started by the system", "n", ""), 704: ("Xcode" if False else "cmux", "r", "claude · proj"),
    800: ("cmux", "r", "agy · ~"),
}
for pid, w in want.items():
    check(f"mac origin {pid} {mac[pid]['label']}", got[pid], w)
check("mac: nested claude is one session", mac[105]["sid"], mac[104]["sid"])
check("mac: two sessions in one folder stay apart", mac[702]["sid"] != mac[103]["sid"], True)
check("mac: label of the daemon", mac[600]["label"], "hogwatch (Python)")
check("mac: no secret in any field", any(FAKE in json.dumps(p) for p in mac.values()), False)
total = sum(p["mem"] for p in mac.values())
by = {}
for p in mac.values():
    by[p["org"]] = by.get(p["org"], 0) + p["mem"]
check("mac: origin totals add up", round(sum(by.values()), 3), round(total, 3))
chain = [n for _, n in hw.chain_of(104, mac)]
check("mac: chain", chain, ["launchd", "cmux", "login", "-zsh", "claude", "@playwright/mcp (node)"])

# ---- origins on a made-up Linux computer
L = "/home/j"
lin = dict([
    P(1, 0, "systemd", "/sbin/init", "root", unit="init.scope"),
    P(900, 1, "systemd", "/usr/lib/systemd/systemd", "j", unit="init.scope"),
    P(901, 900, "gnome-session-b", "/usr/libexec/gnome-session-binary", "j",
      args="/usr/libexec/gnome-session-binary --session=ubuntu", unit="gnome-session-manager@ubuntu.service"),
    P(902, 901, "chrome", "/opt/google/chrome/chrome", "j", unit="app-gnome-google\\x2dchrome-2536.scope"),
    P(903, 1, "sshd", "/usr/sbin/sshd", "root", unit="ssh.service"),
    P(904, 903, "sshd", "/usr/sbin/sshd", "j", unit="session-5.scope"),
    P(905, 904, "bash", "/usr/bin/bash", "j", cwd=L, unit="session-5.scope"),
    P(906, 905, "claude", "/home/j/.local/bin/claude", "j", cwd=L + "/proj", unit="session-5.scope"),
    P(907, 906, "python3", "/usr/bin/python3.10", "j", args="python3 train.py --api-key " + FAKE,
      cwd=L + "/proj", unit="session-5.scope"),
    P(908, 1, "ollama", "/usr/local/bin/ollama", "ollama", unit="ollama.service"),
    P(909, 900, "hogwatch", "/usr/bin/python3.10", "j", args="python3 -I /home/j/.local/bin/hogwatch daemon",
      unit="hogwatch.service"),
    P(910, 900, "node", "/usr/bin/node", "j", args="node /home/j/x.js", unit="session-5.scope"),
    P(911, 900, "node", "/usr/bin/node", "j", args="node /home/j/y.js", unit="session-5.scope", pgid=906),
])
hw.origins(lin, "j", L, {"google-chrome": "Google Chrome"}, mac=False)
got = {pid: (p["org"], p["how"], p["ses"]) for pid, p in lin.items()}
want = {
    901: ("gnome-session-manager", "u", ""), 902: ("Google Chrome", "a", ""),
    907: ("ssh", "u", "claude · proj"), 908: ("ollama", "u", ""), 909: ("hogwatch", "u", ""),
    910: ("Started by the system", "n", ""), 911: ("ssh", "g", "claude · proj"),
}
for pid, w in want.items():
    check(f"linux origin {pid} {lin[pid]['label']}", got[pid], w)
check("linux: label of a cut name", lin[901]["label"], "gnome-session-binary")
check("linux: label of a script", lin[907]["label"], "train (python3)")

# ---- systemd units and .desktop files
check("unit: second profile", hw.unit_name("app-gnome-google\\x2dchrome\\x2dprofile2-2577.scope", {"google-chrome": "Google Chrome"}), ("Google Chrome (profile2)", "app"))
check("unit: snap", hw.unit_name("snap.firefox.firefox-1a2b.scope", {}), ("firefox", "app"))
check("unit: service with instance", hw.unit_name("syncthing@j.service", {}), ("syncthing", "unit"))
check("unit: docker", hw.unit_name("docker-0123abcd.scope", {}), ("Docker", "unit"))
check("unit: terminal tab", hw.unit_name("vte-spawn-1234.scope", {}), ("", "other"))
check("unit: login session", hw.unit_name("session-5.scope", {}), ("", "other"))
check("unit: cgroup text", hw.unit_of("0::/user.slice/user-1000.slice/user@1000.service/app.slice/hogwatch.service\n"), "hogwatch.service")
d = hw.parse_desktop("[Desktop Entry]\nName=Files\nIcon=org.gnome.Nautilus\nExec=nautilus --new-window %U\n[Desktop Action x]\nName=Other\n")
check("desktop file", (d["Name"], d["Icon"], hw.exec_program(d["Exec"])), ("Files", "org.gnome.Nautilus", "nautilus"))
check("desktop exec: env and flatpak", (hw.exec_program("env A=1 /snap/bin/firefox %u"),
                                        hw.exec_program("/usr/bin/flatpak run --branch=stable org.gimp.GIMP %U")),
      ("firefox", "org.gimp.GIMP"))

# ---- files are private
with tempfile.TemporaryDirectory() as tmp:
    f = os.path.join(tmp, "now.json")
    with open(f, "w") as x:
        x.write("{}")
    os.chmod(f, 0o644)
    hw.write_json(f, {"a": 1})
    check("now.json mode 600", stat.S_IMODE(os.stat(f).st_mode), 0o600)

# ---- a real measurement with a made-up secret
if "--fast" not in sys.argv:
    p = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(120)", "--api-key", FAKE,
                          "https://user:" + FAKE + "@example.org/x"])
    try:
        time.sleep(0.5)
        procs, swap = hw.sample()
        me = procs.get(p.pid, {})
        check("real: test process found", bool(me), True)
        check("real: secret not in the measurement", FAKE in json.dumps(list(procs.values())), False)
        check("real: other arguments kept", "--api-key ***" in me.get("args", ""), True)
        with tempfile.TemporaryDirectory() as tmp:
            hw.NOW = os.path.join(tmp, "now.json")
            hw.STORAGE["t"] = time.time()  # no slow storage read in a test
            hw.save_now(procs, swap, hw.start_times())
            with open(hw.NOW) as x:
                text = x.read()
            check("real: secret not in now.json", FAKE in text, False)
            check("real: now.json mode 600", stat.S_IMODE(os.stat(hw.NOW).st_mode), 0o600)
            saved = {x["pid"]: x for x in json.loads(text)["all"]}
            check("real: origin saved", bool(saved.get(p.pid, {}).get("org")), True)
            print("     real: test process", saved.get(p.pid, {}).get("label"), "| origin:",
                  saved.get(p.pid, {}).get("org"), "| session:", saved.get(p.pid, {}).get("ses", "-"))
    finally:
        p.kill()
        p.wait()
sys.exit(failed > 0)
