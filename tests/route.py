# Tests where commands go, and why. No job is started.
import importlib.machinery
import importlib.util
import os
import sys

sys.dont_write_bytecode = True
base = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
loader = importlib.machinery.SourceFileLoader("hr", os.path.join(base, "hogwatch-run"))
hr = importlib.util.module_from_spec(importlib.util.spec_from_loader("hr", loader))
loader.exec_module(hr)
rules, _ = hr.parse_rules(open(os.path.join(base, "rules.txt")).read())
ROOT = hr.HOME + "/Documents/app"
failed = 0


def check(name, got, want):
    global failed
    failed += got != want
    print("PASS" if got == want else "FAIL", name, "" if got == want else f": got {got}, want {want}")


for cmd, want in [
        ("xcodebuild -scheme Heat build", "mac"),
        ("taskpolicy -b nice -n 10 xcodebuild -scheme Heat -jobs 4", "mac"),
        ("npm ci && npm run build", "cpu"),
        ("npm run build && xcrun simctl list", "mac"),
        ("NODE_ENV=production npx vite build", "cpu"),
        ("/usr/local/bin/pytest -q tests", "cpu"),
        ("cd web; npm test", "cpu"),
        ("torchrun train.py", "gpu"),
        ("ffmpeg -i in.mov out.mp4", "cpu"),
        ("ffmpeg -i ~/Movies/in.mov out.mp4", "mac"),
        ("ffmpeg -i /Volumes/tank/a.mov out.mp4", "mac"),
        ("python3 ../other/x.py", "mac"),
        (f"python3 {ROOT}/x.py", "cpu"),
        (f"python3 {ROOT}-old/x.py", "mac"),
        ("python3 x.py --url https://a.b/tmp/c", "cpu"),
        ("ls -la", "here"),
        ("git commit -m 'run pytest later'", "here"),
        ("echo xcodebuild", "here")]:
    check(cmd.replace(hr.HOME, "~"), hr.decide(cmd, ROOT, rules)[0], want)
check("--gpu", hr.decide("python3 x.py", ROOT, rules, gpu=True)[0], "gpu")
check("--on mac", hr.decide("npm test", ROOT, rules, on="mac")[0], "mac")
own, extra = hr.parse_rules("here | npm test | it is short\nsetup | npm ci | cat\ncopy | .env\n# mac | x | y")
check("project rule first", hr.decide("npm test", ROOT, own + rules)[0], "here")
check("project setup", extra, {"setup": ["npm ci | cat"], "copy": [".env"]})
check("passwords", hr.hide("x --token abc https://u:pw@h API_KEY=k"), "x --token … https://u:…@h API_KEY=…")
sys.exit(failed > 0)
