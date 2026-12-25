#!/bin/sh
# Build Hogwatch.app into the folder given (default: ~/Applications). Needs only the
# Xcode command line tools.
set -eu
cd "$(dirname "$0")"
OUT="${1:-$HOME/Applications}"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
APP="$WORK/Hogwatch.app/Contents"
mkdir -p "$APP/MacOS" "$APP/Resources" "$OUT"
swiftc -O -swift-version 5 -o "$APP/MacOS/Hogwatch" Hogwatch.swift
cp Info.plist "$APP/"
cp Hogwatch.icns "$APP/Resources/"
codesign -s - -f "$WORK/Hogwatch.app" 2>/dev/null
rm -rf "$OUT/Hogwatch.app"
mv "$WORK/Hogwatch.app" "$OUT/"
echo "$OUT/Hogwatch.app"
