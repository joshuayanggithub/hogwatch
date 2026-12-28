# Jobs: the best computer for each command

`hogwatch run -- <command>` puts a heavy command in a queue on the Mac or on the Linux computer, shows its output, and returns its exit code. You use it in place of the command itself, and so can a coding agent.

![Jobs arrive, go to a computer, and wait for a free place](media/jobs.gif)

```sh
hogwatch run --why -- npm run build              # only say where, and why
hogwatch run --get dist -- npm run build         # copy the result back
hogwatch run --vram 12 --get model.pt -- python3 train.py
hogwatch jobs                                    # jobs of both computers, with reasons
hogwatch job 122500-36d8 log|cancel|pause|resume|mac
```

Hogwatch never moves a command by itself. For coding agents, a [hook](#claude-code-and-codex-heavy-commands-must-use-the-queue) makes sure that they use the queue.

## How it decides

1. **Rules.** [`rules.txt`](../rules.txt) has one line for each kind of command: the queue, the commands, and the reason. The first rule that matches wins.
2. **Only a Mac can do it?** One Apple tool in the command (`xcodebuild`, `swift`, …) sends all of it to the Mac.
3. **Files.** The Linux computer gets only the project folder. A command that uses a file outside of it stays on the Mac.
4. **No rule?** The command runs at once, where you started it.

| Queue | Jobs at the same time |
|---|---|
| Mac | 1 |
| Desktop CPU | 2 |
| Desktop GPU | 1 |

You can change the numbers in Settings. A project can have its own rules in a file named `.hogwatch`.

## In the Jobs view

![The full window with the Jobs view](media/window-jobs.png)

- **The diagram:** slow commands of the last 24 hours or 7 days, from their kind to the place where they ran. Blue went through the queue. Orange ran on the Mac at once, and the text says what is better: the desktop, or one at a time on the Mac.
- **When it ran:** the same commands on a clock, one lane for each computer. Bars above each other ran at the same time. Click a bar to see its times.
- **In the queue now:** the jobs that run or wait, and the queues with free places, CPU and memory. In the wide window a line goes from each job to its queue.
- **Finished:** each command with its start, end and length. Click it for the reason, the rule, the state of both computers at that time, and the output.
- **Where would a command go?** Type a command. Nothing is started.

Commands without the queue come from the Claude Code hook below. Commands under 20 s, Codex commands and your own terminal commands show only if they used the queue.

## Claude Code and Codex: heavy commands must use the queue

A coding agent does not know about the queue. The hook `claude/hogwatch.sh` looks at each shell command before it starts. If it is a heavy build or test, the hook stops it and tells the agent what to write:

> Hogwatch did not start this: it belongs in the queue Desktop CPU (…). Write `hogwatch run -- npm run build` in place of `npm run build`.

- **Stopped:** web builds and tests, `pytest`, `ffmpeg`, `cargo`, GPU training; and on the Mac queue `xcodebuild`, `swift build` and `swift test`, so that builds take turns. A script such as `python3 fit.py` is stopped after it was slow once (20 s or more) in that project.
- **Not stopped:** quick commands, `npm install`, `--fix` and `--watch`, a command that uses files outside the project, and all commands for the desktop when it is offline.
- **A way out:** `HOGWATCH=off npm test` runs here at once. An agent that sends the same command again within 15 minutes also gets it. If the hook itself fails, the command runs as usual.
- **Switch:** Settings, "Make Claude and Codex use the queue", or `hogwatch hook watch`. Then the hook only counts: slow commands show in orange in the Jobs view.
- The hook sees the commands that an agent types. It does not see what a script starts, and not your own terminal commands.
- A command costs 6 ms more, or about 50 ms if its text looks like a build.

`./deploy.sh` copies the script. Add this to `~/.claude/settings.json` (and the `PostToolUse` part again under `PostToolUseFailure`):

```json
{"hooks": {
  "PreToolUse":  [{"matcher": "Bash", "hooks": [{"type": "command", "command": "sh \"$HOME/.claude/hooks/hogwatch.sh\"", "timeout": 10}]}],
  "PostToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "sh \"$HOME/.claude/hooks/hogwatch.sh\"", "timeout": 10}]}]}}
```

For Codex, put the same two parts in `~/.codex/hooks.json`. **Then open `/hooks` in Codex and trust them**: Codex skips a new hook until you do. Codex does not tell the hook how long a command took, so it learns slow scripts only from Claude Code.

## Good to know

- **Waiting:** a job waits 10 minutes at most for free memory or CPU, then it runs. A job for the GPU waits until there is enough GPU memory.
- **The Linux computer is off:** the job waits and asks. "Run on the Mac" moves it.
- **Copies:** ignored files, `.git`, `node_modules`, Python environments and secret files are not copied. Each job has its own copy. Only results that you name with `--get` come back, up to 1 GB.
- **Clean up:** copies of the project stay 3 days, the job history 30 days.
- **Broken connection:** the job continues, and its output comes later without lost lines.

The queue itself is [Pueue](https://github.com/Nukesor/pueue), reached only through SSH.
