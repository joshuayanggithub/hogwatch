#!/bin/sh
# Hook for Claude Code and Codex, for each shell command. If something is wrong here, the command runs as usual.
# Before a command: is it a heavy build or test? Then the agent is told to use the queue: hogwatch run -- ...
# After a command:
# 1. Is the disk or the swap of the Mac low? Then the agent is told to clean up what it made.
# 2. Was the command slow, and could it run somewhere else? This shows a message to you only.
# All other commands end here, without Python.
in=$(cat); logs="$HOME/Library/Logs/hogwatch"; go=
case "$in" in
*'"hook_event_name":"PreToolUse"'*|*'"hook_event_name": "PreToolUse"'*)
  case "$in" in *HOGWATCH=off*) ;; *xcodebuild*|*swift*|*fastlane*|*tuist*|*'pod '*|*npm*|*npx*|*vite*|*jest*|*tsc*|*playwright*|*webpack*|*eslint*|*pytest*|*tox*|*mypy*|*ffmpeg*|*HandBrake*|*cargo*|*make*|*ninja*|*torchrun*|*accelerate*|*deepspeed*|*vllm*|*yt-dlp*|*python*|*'uv '*) go=1;; esac;;
*)
  [ -e "$logs/low.txt" ] && [ -z "$(find "$logs/low-told.json" -mmin -5 2>/dev/null)" ] && go=1
  ms=$(printf '%s' "$in" | LC_ALL=C grep -oE '"duration_ms": ?[0-9]+' | tail -1 | LC_ALL=C tr -dc 0-9)
  case "$in" in *'"run_in_background":true'*|*'"run_in_background": true'*) go=1;; esac
  [ "${ms:-0}" -ge 20000 ] && go=1;;
esac
[ -n "$go" ] && [ -x "$HOME/.local/bin/hogwatch-run" ] && printf '%s' "$in" | "$HOME/.local/bin/hogwatch-run" _hook 2>/dev/null
exit 0
