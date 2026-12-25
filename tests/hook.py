"""The Claude Code hook: when it speaks. Made-up commands; nothing is started or saved."""
import importlib.machinery
import importlib.util
import os
import subprocess
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load = importlib.machinery.SourceFileLoader("router", HERE + "/hogwatch-run")
r = importlib.util.module_from_spec(importlib.util.spec_from_loader("router", load))
load.exec_module(r)
with open(HERE + "/rules.txt") as f:
    RULES = r.parse_rules(f.read())[0]
r.all_rules = lambda root: (RULES, {})


def said(cmd, seconds=60, background=False):
    h = r.hint({"tool_input": {"command": cmd, "run_in_background": background}, "duration_ms": seconds * 1000, "cwd": "/no-project"})
    return h and (h["queue"], h["name"])


bad = 0
for cmd, more, want in [
        ("npm run build", {}, ("cpu", "npm run build")),
        ("npm run build", {"seconds": 5}, None),
        ("npm run build", {"seconds": 0, "background": True}, ("cpu", "npm run build")),
        ("cd app && FOO=1 npx vitest run", {}, ("cpu", "npx vitest run")),
        ("xcodebuild -scheme A build | tail -3", {}, ("mac", "xcodebuild")),
        ("swift build -c release", {}, ("mac", "swift build")),
        ("swift --version", {}, None),
        ("xcrun simctl boot X", {}, None),
        ("screencapture -x a.png", {}, None),
        ("python3 fit.py --epochs 3", {}, ("cpu", "python3 fit.py --epochs 3")),
        ("python3 fit.py", {"seconds": 0, "background": True}, None),
        ("ffmpeg -i ~/Movies/a.mov b.mp4", {}, None),
        ("hogwatch run -- npm run build", {}, None),
        ("ssh box npm run build", {}, None),
        ("sleep 60; npm run build", {}, None),
        ("grep -r x .", {}, None),
        ("cd /Users/u/web && npm run build", {}, ("cpu", "npm run build")),
        ("cd '/Users/u/my app'; cd web && npm test", {}, ("cpu", "npm test")),
        ("cd /Users/u/web && ffmpeg -i /Users/u/Movies/a.mov b.mp4", {}, None),
        ("", {}, None),
        ("pytest --token=abc123", {}, ("cpu", "pytest --token=…"))]:
    got = said(cmd, **more)
    bad += got != want
    print("PASS" if got == want else "FAIL", repr(cmd), more or "", "" if got == want else f"got {got}, want {want}")
for text in ("", "no json", '{"duration_ms": 90000}', '{"duration_ms": 99999, "tool_input": {"command": "\'"}}'):
    p = subprocess.run(["sh", HERE + "/claude/hogwatch.sh"], input=text, capture_output=True, text=True)
    ok = p.returncode == 0 and not p.stdout and not p.stderr
    bad += not ok
    print("PASS" if ok else "FAIL", "wrong input does no harm:", repr(text), "" if ok else (p.returncode, p.stdout, p.stderr))
sys.exit(bool(bad))
