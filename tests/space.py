"""Disk and swap: the note for agents, and `hogwatch move`. It moves small made-up files to /tmp of the desktop."""
import contextlib
import importlib.machinery
import importlib.util
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FAR = f"/tmp/hogwatch-test-{os.getpid()}"
os.environ["HOGWATCH_ARCHIVE"] = FAR


def program(name, file):
    load = importlib.machinery.SourceFileLoader(name, f"{HERE}/{file}")
    m = importlib.util.module_from_spec(importlib.util.spec_from_loader(name, load))
    load.exec_module(m)
    return m


r, h = program("router", "hogwatch-run"), program("daemon_", "hogwatch")
bad = 0


def ok(name, good, more=""):
    global bad
    bad += not good
    print("PASS" if good else "FAIL", name, more, flush=True)


def make(top, age=7200):
    os.makedirs(top + "/a b/empty")
    for name, text in (("a b/it's \"x\" é.txt", "one"), ("big.bin", "x" * 300000), ("a b/.hidden", "")):
        with open(f"{top}/{name}", "w") as f:
            f.write(text)
    os.symlink("big.bin", top + "/link")
    for base, dirs, files in os.walk(top):
        for n in files:
            os.utime(f"{base}/{n}", (time.time() - age,) * 2, follow_symlinks=False)
        os.utime(base, (time.time() - age,) * 2)
    return top


def move(path, **more):
    out = io.StringIO()
    with contextlib.redirect_stderr(out), contextlib.redirect_stdout(out):
        done = r.move(path, **more)
    return bool(done), out.getvalue().strip()


# ---- the note
cfg = {"disk_free_gb": 10, "swap_used_gb": 20}
ok("no note when all is well", h.low_note(cfg, 30, 5) == "")
ok("a note for a full disk", "3.0 GB of disk" in h.low_note(cfg, 3, 5) and "Do not delete" in h.low_note(cfg, 3, 5))
ok("a note for much swap", h.low_note(cfg, 30, 25) != "")
ok("it stays until it is clearly better", h.low_note(cfg, 11, 5, True) != "" and h.low_note(cfg, 13, 5, True) == "")

# ---- the hook, with its own home folder
home = os.path.realpath(tempfile.mkdtemp())
logs = home + "/Library/Logs/hogwatch"
os.makedirs(logs)
os.makedirs(home + "/.local/bin")
shutil.copy(HERE + "/hogwatch-run", home + "/.local/bin/hogwatch-run")
os.chmod(home + "/.local/bin/hogwatch-run", 0o755)


def hook(session, ms=100):
    event = {"session_id": session, "hook_event_name": "PostToolUse", "tool_name": "Bash", "tool_input": {"command": "ls"}, "duration_ms": ms, "cwd": home}
    p = subprocess.run(["sh", HERE + "/claude/hogwatch.sh"], input=json.dumps(event), capture_output=True, text=True, env={**os.environ, "HOME": home})
    return p.returncode, p.stdout


ok("hook: silent when all is well", hook("a") == (0, ""))
with open(logs + "/low.txt", "w") as f:
    f.write(h.low_note(cfg, 3, 25))
code, out = hook("a")
ok("hook: tells the agent and the user", code == 0 and "Do not delete" in json.loads(out)["hookSpecificOutput"]["additionalContext"]
   and "permission" not in out and "3.0 GB" in json.loads(out)["systemMessage"], json.loads(out)["systemMessage"] if out else "")
ok("hook: the next session waits 5 minutes", hook("b") == (0, ""))
told = json.load(open(logs + "/low-told.json"))
with open(logs + "/low-told.json", "w") as f:
    json.dump({k: t - 400 for k, t in told.items()}, f)
os.utime(logs + "/low-told.json", (time.time() - 400,) * 2)
ok("hook: the same session only once an hour", hook("a") == (0, ""))
ok("hook: then the other session", "Do not delete" in hook("b")[1])
os.utime(logs + "/low.txt", (time.time() - 900,) * 2)
os.remove(logs + "/low-told.json")
ok("hook: an old note counts for nothing", hook("c") == (0, ""))
shutil.rmtree(home)

# ---- what must not move
for path in (r.HOME, r.HOME + "/Documents", r.HOME + "/.ssh", r.HOME + "/.claude/projects", r.HOME + "/Library/Messages", "/private/tmp", "/etc/hosts", "/Applications"):
    ok("refuse " + path.replace(r.HOME, "~"), r.refuse(path) is not None, r.refuse(path) or "")

# ---- a real move
r.MOVED = tempfile.mktemp()
top = tempfile.mkdtemp(dir="/private/tmp", prefix="hogtest-")
try:
    done, text = move(make(top + "/new", age=60))
    ok("refuse: just changed", not done and "30 minutes" in text and os.path.exists(top + "/new"))
    used = make(top + "/used")
    with open(used + "/big.bin"):
        done, text = move(used)
    ok("refuse: a program uses it", not done and "uses it" in text and os.path.exists(used))
    real, r.LIST = r.LIST, r.LIST.replace("print(json.dumps(out))", "print(json.dumps(out if '/hogwatch-test-' not in top else {}))")
    done, text = move(used)
    r.LIST = real
    ok("a bad copy: the original stays", not done and "not the same" in text and os.path.exists(used + "/big.bin"), text[-120:])
    want = json.loads(subprocess.run([sys.executable, "-I", "-c", r.LIST, used], capture_output=True, text=True).stdout)
    done, text = move(used)
    ok("moved, and gone here", done and not os.path.exists(used), text.splitlines()[-1])
    with open(r.MOVED) as f:
        m = json.loads(f.readline())
    subprocess.run(["rsync", "-aHs", f"{r.DESKTOP}:{m['to']}/", used + "/"], check=True)
    back = json.loads(subprocess.run([sys.executable, "-I", "-c", r.LIST, used], capture_output=True, text=True).stdout)
    ok("the way back gives the same files", back == want and len(back) == 5, len(back))
finally:
    shutil.rmtree(top)
    if os.path.exists(r.MOVED):
        os.remove(r.MOVED)
    subprocess.run(r.SSH + [r.DESKTOP, f"rm -r {FAR}"])
sys.exit(bool(bad))
