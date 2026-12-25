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

A command that does not start with `hogwatch run --` stays where it is. Hogwatch never moves it by itself.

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

- **Left:** the jobs that run or wait. **Right:** the queues, with free places, CPU and memory. A line shows where each job went.
- **Click a job** for the reason, the rule, the state of both computers at that time, and the output. You can pause, continue or cancel it.
- **Where would a command go?** Type a command to see the answer. Nothing is started.

## Claude Code: a trial that only shows messages

A coding agent does not know about the queue. The hook `claude/hogwatch.sh` looks at each Bash command after it ends. If it took 20 seconds or more and the router would send it to a queue, you see one line, for example:

> Hogwatch trial: npm run build took 64 s on the Mac. With the job router it would go to Desktop CPU, because web builds and tests run on the desktop. Nothing was changed.

- The hook stops nothing and changes nothing, and it tells the agent nothing. The Jobs view lists what it found in the last 7 days.
- Fast commands cost about 0.02 s. Web builds and Xcode builds in the background count too, without a time.
- To use it, add this to `~/.claude/settings.json`, and the same under `PostToolUseFailure`. `./deploy.sh` copies the script.

```json
{"hooks": {"PostToolUse": [{"matcher": "Bash", "hooks": [
  {"type": "command", "command": "sh \"$HOME/.claude/hooks/hogwatch.sh\"", "timeout": 10}]}]}}
```

## Good to know

- **Waiting:** a job waits 10 minutes at most for free memory or CPU, then it runs. A job for the GPU waits until there is enough GPU memory.
- **The Linux computer is off:** the job waits and asks. "Run on the Mac" moves it.
- **Copies:** ignored files, `.git`, `node_modules`, Python environments and secret files are not copied. Each job has its own copy. Only results that you name with `--get` come back, up to 1 GB.
- **Clean up:** copies of the project stay 3 days, the job history 30 days.
- **Broken connection:** the job continues, and its output comes later without lost lines.

The queue itself is [Pueue](https://github.com/Nukesor/pueue), reached only through SSH.
