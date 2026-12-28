# Disk and swap

macOS has no fixed swap size. It writes more swap files to the main disk when it needs them. So "no swap left" on a Mac means "the disk is full", and a percentage of swap says nothing. Hogwatch watches the free disk space and the size of the swap.

The panel shows both on one bar: the memory that fits in the RAM, and the swap that is on the disk. Below it you see which apps cause most of it, and a graph over time.

## Limits

In the settings, for each computer:

| Setting | Mac | Linux |
|---|---|---|
| Free disk space is less than | 10 GB | 10 GB |
| Swap uses more than | 20 GB | |
| Swap is fuller than | | off (101 %) |

If a limit is passed, you get an alert.

## A note to your coding agents

Agents start most builds, simulators and temporary files. While the disk or the swap of the Mac is low, the hook `claude/hogwatch.sh` tells an agent after its next shell command: stop the builds and simulators that you started, delete the old build files that you made, move large important files with `hogwatch move`, and ask the user about everything else.

- It is only a note. The hook deletes nothing, moves nothing and stops nothing.
- One session gets the note each 5 minutes, so that not all sessions clean at the same time. The same session gets it again after an hour.
- **Claude Code:** the entry in [Jobs](jobs.md#claude-code-and-codex-heavy-commands-must-use-the-queue) is enough.
- **Codex:** add this to `~/.codex/hooks.json`. Then open `/hooks` in Codex and trust it: Codex skips a new hook until you do.

```json
{"hooks": {"PostToolUse": [{"matcher": "^Bash$", "hooks": [
  {"type": "command", "command": "sh \"$HOME/.claude/hooks/hogwatch.sh\"", "timeout": 10}]}]}}
```

## Find and move old files

```sh
hogwatch space          # large folders, their last change, and if a program uses them; it only reads
                        # sizes are kept for 12 hours; --new measures again
hogwatch move PATH      # to the folder "archive" of the Linux computer
hogwatch moved          # what was moved, with the command to get it back
```

`hogwatch move` copies with rsync, compares the checksum of every file on both computers, and only then removes the files from the Mac. It refuses:

- files that a program has open, and files that changed in the last 30 minutes
- standard folders such as Documents, settings folders such as `~/.ssh`, and most of `~/Library`
- a part of another git project, and links
