# Setup

Hogwatch is made for one Mac and one Linux computer that reach each other by SSH, for example through [Tailscale](https://tailscale.com). It is a personal project: there is no installer, and you do some steps by hand. To look at it first, use the [demo](../demo/README.md). It needs no setup.

## What you need

| Computer | Software |
|---|---|
| Mac (macOS 14 or later) | Xcode command line tools, Homebrew Python 3, `beszel-agent`, `pueue` 4 |
| Linux | Python 3.10 or later, [Beszel](https://github.com/henrygd/beszel) hub and agent, [Glances](https://github.com/nicolargo/glances) 5, `pueue` 4, `rsync` |

`ssh you@linux-box` must work from the Mac without a question.

## 1. Tell Hogwatch the names of your computers

Make `~/.config/hogwatch/site.json` on **both** computers, with mode 600:

```json
{
  "desktop": "you@linux-box",
  "history": "https://linux-box.example.ts.net:8090",
  "live": "https://linux-box.example.ts.net:61208",
  "mac_name": "MacBook Air",
  "big_disk": "/mnt/data",
  "archive": "/mnt/raid/from-mac"
}
```

| Name | Meaning |
|---|---|
| `desktop` | SSH address of the Linux computer |
| `history` | address of the Beszel hub |
| `live` | address of Glances |
| `mac_name` | name of the Mac in the Beszel hub |
| `big_disk` | a Linux folder with much free space, for the copies of job folders |
| `archive` | Folder on the Linux computer for `hogwatch move`; see [Disk and swap](space.md) |

## 2. Linux

1. Put `beszel`, `beszel-agent` and Glances in `~/.local/share/hogwatch/bin`, and `pueue` and `pueued` in `~/.local/bin`.
2. Make `hub.env`, `agent.env` and `glances.conf` in `~/.config/hogwatch/` from the examples in [`desktop/`](../desktop). Put the password in `~/.config/hogwatch/password`. All of these files get mode 600.
3. Copy `desktop/*.service` to `~/.config/systemd/user/`, then enable them with `systemctl --user enable --now <name>`.
4. The services listen only on 127.0.0.1. Publish ports 8090 and 61208 in your private network, for example with `tailscale serve`. Do not open them to the internet.
5. Make the job queues: `pueue group add cpu; pueue parallel -g cpu 2; pueue group add gpu; pueue parallel -g gpu 1`.

## 3. Mac

1. `brew install beszel-agent pueue`
2. Put `password`, `token-mac` and `hub-key.pub` (from the hub) in `~/.config/hogwatch/`, with mode 600.
3. Install the background services. Do not use `brew services` for the agent: it gets a low priority and stops on a loaded Mac.

   ```sh
   HISTORY=https://linux-box.example.ts.net:8090      # the same as in site.json
   for f in mac/*.plist; do
     to=~/Library/LaunchAgents/$(basename "$f")
     sed "s|@HOME@|$HOME|g; s|@HISTORY@|$HISTORY|g" "$f" > "$to"
     launchctl bootstrap "gui/$(id -u)" "$to"
   done
   ```
4. Make the queue: `pueue group add mac; pueue parallel -g mac 1`.
5. Run `./deploy.sh`. It builds `Hogwatch.app` into `~/Applications`, copies the files to both computers and starts everything.

The flame shows in the menu bar.

## Change something

Edit the files here and run `./deploy.sh` again. The app loads a new version of the panel by itself.

## Tests

| Command | What it tests |
|---|---|
| `python3 -I tests/rules.py` | alert rules, with made-up data |
| `python3 -I tests/route.py` | where commands go, and why |
| `python3 -I tests/space.py` | the note for a full disk, and `hogwatch move` with made-up files |
| `python3 -I tests/hook.py` | which slow commands the hook counts |
| `python3 -I tests/catch.py` | which commands the hook stops, and which never |
| `python3 -I tests/storage.py` | storage and RAID detection, with sample data |
| `python3 -I tests/names.py` | names, origins, sessions, and the removal of secrets (`--fast` leaves out the real measurement) |
| `python3 -I tests/stop.py` | the stop command, on its own test processes |
| `tests/app.sh` | the app: loading, size, full window, time from a click to a visible panel |
| `tests/panel.sh` | the live panel in a hidden browser, with its stop buttons on both computers |

`storage.py` and `names.py` test the files in this folder. The others test the installed version, so run `./deploy.sh` first.
