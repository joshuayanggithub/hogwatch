#!/bin/sh
# Claude Code hook (after each Bash command): was it slow, and could it run somewhere else?
# It only shows a message to you. It never stops or changes a command, and never fails.
# Fast commands end here, without Python: most commands take less than 20 seconds.
in=$(cat)
ms=$(printf '%s' "$in" | LC_ALL=C grep -oE '"duration_ms": ?[0-9]+' | tail -1 | LC_ALL=C tr -dc 0-9)
case "$in" in *'"run_in_background":true'*|*'"run_in_background": true'*) ;; *) [ "${ms:-0}" -ge 20000 ] || exit 0;; esac
[ -x "$HOME/.local/bin/hogwatch-run" ] && printf '%s' "$in" | "$HOME/.local/bin/hogwatch-run" _hook 2>/dev/null
exit 0
