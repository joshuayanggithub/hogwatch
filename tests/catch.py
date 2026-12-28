"""The hook before a command: what it stops, and what it must never stop. Nothing is started."""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
home = os.path.realpath(tempfile.mkdtemp(prefix="hogcatch-"))
state, project = home + "/Library/Logs/hogwatch", home + "/work/app"
for d in (state, home + "/.config/hogwatch", home + "/.local/bin", project + "/.git", project + "/sub", home + "/other", home + "/work/hogwatch/.git"):
    os.makedirs(d)
shutil.copy(HERE + "/hogwatch-run", home + "/.local/bin/")
os.chmod(home + "/.local/bin/hogwatch-run", 0o755)
shutil.copy(HERE + "/rules.txt", home + "/.config/hogwatch/")
with open(home + "/.config/hogwatch/site.json", "w") as f:
    json.dump({"desktop": "me@linux-box"}, f)
seen, bad, n = state + "/now-linux-box.json", 0, 0
open(seen, "w").close()


def ask(cmd, session=None, cwd=project, space=""):
    global n
    n += 1
    e = {"session_id": session or f"s{n}", "hook_event_name": "PreToolUse", "tool_name": "Bash", "cwd": cwd, "tool_input": {"command": cmd}}
    r = subprocess.run(["sh", HERE + "/claude/hogwatch.sh"], input=json.dumps(e, separators=(",", ":" + space)), capture_output=True, text=True,
                       env={"HOME": home, "PATH": os.environ["PATH"]})
    if r.returncode or r.stderr:
        return f"ERROR {r.returncode} {r.stderr}"
    if not r.stdout:
        return ""
    h = json.loads(r.stdout)["hookSpecificOutput"]
    return h["permissionDecisionReason"] if h["permissionDecision"] == "deny" and h["hookEventName"] == "PreToolUse" else "ERROR"


def ok(name, good, more=""):
    global bad
    bad += not good
    print("PASS" if good else "FAIL", name, more if not good else "")


for cmd, part in [("npm run build", "npm run build"), ("cd sub && npx tsc --noEmit 2>&1 | tail -5", "npx tsc --noEmit"), ("pytest -n 4 -q", "pytest -n 4 -q"),
                  ("CI=1 npx vitest run > out.txt", "CI=1 npx vitest run"), ("git add -A; if npm test; then echo ok; fi", "npm test"),
                  ("xcodebuild -scheme A -destination 'id=1' build 2>&1 | grep -E 'a|b'", "xcodebuild -scheme A -destination 'id=1' build"),
                  ("swift test --filter 'A|B'", "swift test --filter 'A|B'"), ("export A=1\nswift build -c release", "swift build -c release")]:
    said = ask(cmd)
    ok("stops: " + cmd.replace("\n", " / "), f"`hogwatch run -- {part}`" in said, said[:300])
ok("a space in the JSON", "hogwatch run" in ask("npm test", space=" "))
for cmd in ["ls", "git status", "hogwatch run -- npm run build", "HOGWATCH=off npm run build", "npm install", "npm run dev", "xcodebuild -version", "swift --version",
            "xcodebuild -showsdks", "npx eslint --fix src", "npx tsc --watch", "grep -rn 'npm run build' .", "echo \"x; npm test\"", "pkill -f xcodebuild",
            "cat > a.sh <<'E'\nnpm run build\nxcodebuild build\nE\nchmod +x a.sh", "git commit -m \"run\nnpm test\nnow\"", "ssh box 'cd x && npm test'", "python3 a.py",
            "python3 - <<E\nprint(1)\nE", "xcrun simctl list", "npx playwright screenshot http://127.0.0.1:1 a.png", f"npx jest --rootDir {home}/other", "it's (broken"]:
    said = ask(cmd)
    ok("lets go: " + cmd[:50].replace("\n", " / "), said == "", said[:200])
ok("a project with the name hogwatch", "hogwatch run -- pytest -q" in ask(f"cd {home}/work/hogwatch && pytest -q 2>&1 | tail -2"))
ok("only the second part is heavy", "`npm test`" in ask("hogwatch run -- npm run build && npm test"))
ok("home folder", ask("npm test", cwd=home) == "")
first, again, other = ask("npm test", "same"), ask("npm test", "same"), ask("npm test", "new")
ok("the same command again goes on", first and not again and other)
with open(state + "/hints.jsonl", "w") as f:
    f.write(json.dumps({"t": time.time(), "name": "python3 fit.py", "project": "app", "queue": "cpu", "reason": "x", "seconds": 90}) + "\n")
ok("a script that was slow before", "hogwatch run -- python3 fit.py" in ask("python3 fit.py"))
ok("another script", ask("python3 small.py") == "")
os.utime(seen, (time.time() - 900,) * 2)
ok("desktop offline: go on", ask("npm run build") == "")
ok("desktop offline: Mac builds still take turns", "queue Mac" in ask("swift build"))
os.utime(seen)
run = lambda *a: subprocess.run([home + "/.local/bin/hogwatch-run", *a], capture_output=True, text=True, env={"HOME": home, "PATH": os.environ["PATH"]}).stdout
ok("switch: watch", "only watches" in run("hook", "watch") and ask("npm run build") == "")
ok("switch: catch", "must use" in run("hook", "catch") and ask("npm run build") != "")
with open(home + "/.config/hogwatch/rules.txt", "a") as f:
    f.write("this | is not a rule\n")
ok("a broken rules file stops nothing", "ERROR" not in ask("npm run build"))
t = time.time()
for _ in range(5):
    ask("git status")
print(f"time for a small command: {(time.time() - t) / 5 * 1000:.0f} ms")
t = time.time()
for _ in range(3):
    ask("python3 small.py")
print(f"time with Python: {(time.time() - t) / 3 * 1000:.0f} ms")
shutil.rmtree(home)
sys.exit(bool(bad))
