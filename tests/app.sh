#!/bin/sh
# Test the installed Hogwatch app: loading, size, full window, and the time from a click to a
# visible panel. The test window is transparent, so nothing shows on the screen.
set -eu
OUT="${1:-$(mktemp -d)}"
HOGWATCH_TEST="$OUT" "$HOME/Applications/Hogwatch.app/Contents/MacOS/Hogwatch"
