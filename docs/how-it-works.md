# How it works

```mermaid
flowchart LR
  subgraph Mac
    A[Hogwatch.app<br>menu bar, panel, window] -->|127.0.0.1, secret key| D[hogwatch daemon]
    D --> R[hogwatch-run<br>job router]
    R --> Q1[Pueue: mac]
  end
  subgraph Linux
    D2[hogwatch daemon] --- G[Glances]
    H[Beszel hub] --- B[Beszel agent]
    Q2[Pueue: cpu, gpu]
  end
  D -->|SSH, once a minute| D2
  D -->|live CPU| G
  D -->|history| H
  R -->|SSH| Q2
```

## Why the panel opens at once

The app loads the panel page one time, when it starts, and keeps it. A click only shows the window. While the panel is closed, the page gets new data of both computers and the jobs once a minute; while it is open, every 5 seconds. In the test on a loaded MacBook Air, the panel is visible about 30 ms after the click (`tests/app.sh`).

## The parts

| Part | Where | What it does |
|---|---|---|
| `app/Hogwatch.swift` | Mac | the menu bar icon, the panel, the full window |
| `panel/` | Mac | the page in both windows: plain HTML and JavaScript, no build step |
| `hogwatch` | both | alerts, process data, safe stop; on the Mac also the panel server |
| `hogwatch-run` | both | the job router |
| [Beszel](https://github.com/henrygd/beszel) 0.21.2 | hub on Linux, agent on both | history, temperatures, machine alerts |
| [Glances](https://github.com/nicolargo/glances) 5.0.1 | Linux | live CPU use of each process |
| [Pueue](https://github.com/Nukesor/pueue) 4.0.5 | both | the job queues |
| [uPlot](https://github.com/leeoniya/uPlot) 1.6.32 | `panel/` | graphs (MIT, `panel/uPlot-LICENSE`) |
| [Simple Icons](https://simpleicons.org) 16.41.0 | `panel/icons.js` | logos of command-line programs (CC0, `panel/simple-icons-LICENSE`; made by `tools/simple-icons.py`) |

The values of the GPU come from `ioreg` on a Mac and from `nvidia-smi` on Linux; the values of each core come from the kernel counters. macOS gives GPU power, clock and the GPU use of each app only to an administrator, so Hogwatch does not show them. Beszel has no GPU history of a Mac: Hogwatch keeps it in one small text file.

The daemon measures all processes once a minute. One measurement can take 25 s on a loaded Mac, so the panel never waits for one: it shows the saved data and asks only for new CPU numbers.

## Names and origins

- **Useful names:** for node, python, sh, npx, uv, java and similar, the panel shows the script, module or package, for example "vite (node)".
- **Origin:** the app or service that started a process, for example Terminal, Google Chrome or a systemd unit. Each process has one origin, so the totals add up. Hogwatch uses only sure facts: the parents, the app that macOS names as responsible, the systemd unit, or a live process group leader. If none is known, the origin is "Started by the system".
- **Sessions:** in an origin, each coding agent (claude, codex, gemini, …) with its project folder is a group of its own.

## Storage

- Linux: ZFS (stripe, mirror, RAIDZ1 to 3, dRAID), software RAID (md), Btrfs RAID, LVM, encrypted and single disks. Mac: APFS and Apple RAID.
- Each place shows the actual size of its drives, the usable size and the free size. A RAID that is not healthy gives an alert once a day.
- Limits: a hardware RAID card looks like one drive, the level of an LVM RAID needs administrator rights, and the health of a single drive (SMART) is not read.

## Safety

- The panel server answers only on this Mac, and only if the address contains the key in `~/.config/hogwatch/panel-key`.
- A stop command contains a check value from the PID and the start time of the process. If the PID now belongs to a different process, nothing is stopped.
- System processes and processes of other users cannot be stopped.
- Command lines are cleaned before they are saved: values after token, key, secret, password, auth or bearer, `user:password@` in addresses, known key formats and long random strings become `***`. The saved files have mode 600.
