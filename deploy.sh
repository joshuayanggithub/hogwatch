#!/bin/sh
# Copy Hogwatch from this folder to the Mac and the desktop, and restart it.
# Passwords and keys are not in this folder: see docs/setup.md.
set -eu
cd "$(dirname "$0")"
C="$HOME/.config/hogwatch"
site() { python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$C/site.json" "$1"; }
[ -s "$C/site.json" ] || { echo "First make $C/site.json: see docs/setup.md"; exit 1; }
DESKTOP="${DESKTOP:-$(site desktop)}"

for f in hogwatch hogwatch-run; do python3 -I -c 'import sys; compile(open(sys.argv[1]).read(), sys.argv[1], "exec")' $f; done
if command -v node >/dev/null; then node --check panel/panel.js; fi

# Mac
mkdir -p "$C/panel" "$HOME/.local/bin"
[ -s "$C/panel-key" ] || (umask 077; openssl rand -hex 24 | tr -d '\n' > "$C/panel-key")
cp panel/* "$C/panel/"
[ -e "$C/rules.txt" ] || cp rules.txt "$C/"      # your own changes stay
cmp -s rules.txt "$C/rules.txt" || echo "Note: $C/rules.txt is different from rules.txt here. It was not changed."
for f in hogwatch hogwatch-run; do
  cp $f "$HOME/.local/bin/$f.new"
  chmod 755 "$HOME/.local/bin/$f.new"
  mv "$HOME/.local/bin/$f.new" "$HOME/.local/bin/$f"
done
if [ -d "$HOME/.claude/hooks" ]; then cp claude/hogwatch.sh "$HOME/.claude/hooks/"; fi   # see docs/jobs.md
# the saved data holds command lines: only this user may read it
chmod 600 "$HOME/Library/Logs/hogwatch/"*.json "$HOME/Library/Logs/hogwatch/alerts.log" 2>/dev/null || true
launchctl kickstart -k "gui/$(id -u)/com.joshuayang.hogwatch"
# The app is built only when its source changed. It loads a new page by itself.
NEW=$(cat app/Hogwatch.swift app/build.sh app/Info.plist mac/com.joshuayang.hogwatch-menu.plist app/Hogwatch.icns | shasum | cut -c1-40)
if [ "$NEW" != "$(cat "$C/app-version" 2>/dev/null)" ]; then
  app/build.sh "$HOME/Applications"
  echo "$NEW" > "$C/app-version"
  P=com.joshuayang.hogwatch-menu
  sed "s|@HOME@|$HOME|g" "mac/$P.plist" > "$HOME/Library/LaunchAgents/$P.plist"
  launchctl bootout "gui/$(id -u)/$P" 2>/dev/null || true
  for i in 1 2 3 4 5; do launchctl bootstrap "gui/$(id -u)" "$HOME/Library/LaunchAgents/$P.plist" 2>/dev/null && break; sleep 1; done
fi
echo "Mac: done"

# Desktop: the same script with a different first line. Its Python is older: compile
# the file there before it replaces the running one.
sed '1s|.*|#!/usr/bin/env -S python3 -I|' hogwatch-run | ssh -o BatchMode=yes -o ConnectTimeout=10 "$DESKTOP" \
  'cat > ~/.local/bin/hogwatch-run.new && chmod 755 ~/.local/bin/hogwatch-run.new &&
   python3 -I -c "import sys; compile(open(sys.argv[1]).read(), \"hogwatch-run\", \"exec\")" ~/.local/bin/hogwatch-run.new &&
   mv ~/.local/bin/hogwatch-run.new ~/.local/bin/hogwatch-run'
sed '1s|.*|#!/usr/bin/env -S python3 -I|' hogwatch | ssh -o BatchMode=yes -o ConnectTimeout=10 "$DESKTOP" \
  'cat > ~/.local/bin/hogwatch.new && chmod 755 ~/.local/bin/hogwatch.new'
ssh -o BatchMode=yes -o ConnectTimeout=10 "$DESKTOP" \
  'python3 -I -c "import sys; compile(open(sys.argv[1]).read(), \"hogwatch\", \"exec\")" ~/.local/bin/hogwatch.new &&
   { chmod 600 ~/.local/state/hogwatch/*.json ~/.local/state/hogwatch/alerts.log 2>/dev/null; true; } &&
   mv ~/.local/bin/hogwatch.new ~/.local/bin/hogwatch &&
   systemctl --user restart hogwatch && systemctl --user is-active hogwatch'
echo "Desktop: done"
