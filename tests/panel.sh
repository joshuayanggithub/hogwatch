#!/bin/sh
# Test the live panel in a hidden browser on the desktop. It also stops four test
# processes (two on each computer) with the buttons of the panel. Pictures: /tmp/hogui here.
set -eu
cd "$(dirname "$0")"
DESKTOP="${DESKTOP:-$(python3 -I -c 'import json,os; print(json.load(open(os.path.expanduser("~/.config/hogwatch/site.json")))["desktop"])')}"
OUT=/tmp/hogui
mkdir -p $OUT
cp /bin/sleep $OUT/hogtest && codesign -s - -f $OUT/hogtest 2>/dev/null
$OUT/hogtest 300 & $OUT/hogtest 300 &
ssh -o BatchMode=yes "$DESKTOP" 'mkdir -p /tmp/hogui; cp /bin/sleep /tmp/hogui/hogtest
  for i in 1 2; do nohup /tmp/hogui/hogtest 300 >/dev/null 2>&1 & done; cat > /tmp/hogui/panel.py' < panel.py
ssh -o BatchMode=yes -o ExitOnForwardFailure=yes -R 8392:127.0.0.1:8392 "$DESKTOP" \
  "cd /tmp/hogui && timeout 240 ~/.local/bin/uv run --no-project --with playwright python panel.py $(cat ~/.config/hogwatch/panel-key) ${DESKTOP#*@}" || true
scp -q -o BatchMode=yes "$DESKTOP:/tmp/hogui/*.png" $OUT/
# The key was on a command line during the test: the saved data must not show it.
echo "Panel key in the saved data, Mac: $(grep -c -F -f ~/.config/hogwatch/panel-key ~/Library/Logs/hogwatch/now.json), desktop: $(
  ssh -o BatchMode=yes "$DESKTOP" 'grep -c -F -f - ~/.local/state/hogwatch/now.json' < ~/.config/hogwatch/panel-key) (must be 0)"
echo "Left on the Mac: $(pgrep -x hogtest | wc -l)"
ssh -o BatchMode=yes "$DESKTOP" 'echo "Left on the desktop: $(pgrep -xc hogtest)"; pkill -x hogtest; rm -r /tmp/hogui' || true
