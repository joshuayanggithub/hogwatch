<img src="docs/media/icon.png" width="84" align="right" alt="">

# Hogwatch

**One menu bar app for a Mac and a Linux computer: see what uses them, stop it, and send heavy work to the computer that fits best.**

![Open the panel, look at both computers, make it larger, open the full window](docs/media/overview.gif)

- **Two computers, one panel.** CPU, memory, GPU, disks, network and temperatures, with history from 1 hour to 30 days.
- **Details of the chip.** Each core (fast and efficient cores of a Mac apart), programs or system, GPU use, memory, power, clock and fan. No administrator password.
- **Know what "node" is.** Hogwatch shows the script ("vite (node)"), the app that started it, and which coding agent session it belongs to.
- **Quit and Force quit** on both computers.
- **Every disk and RAID**, with the actual, usable and free size.
- **A job router.** `hogwatch run -- npm run build` goes to the best computer, and the Jobs view shows where and why. A hook makes Claude Code and Codex use it.
- **Alerts on the Mac** when something uses too much, keeps growing, or a disk is almost full.
- **Opens at once.** The panel stays loaded in the background.

Try it without any setup (all data is invented):

```sh
git clone https://github.com/joshuayanggithub/hogwatch && cd hogwatch
python3 demo/demo.py        # then open http://127.0.0.1:8399/?window
```

## The menu bar panel

Click the flame. Pull an edge to change the size. A right click gives a simple text menu.

| Mac | Desktop | By origin | Jobs |
|---|---|---|---|
| ![Panel for the Mac](docs/media/panel-mac.png) | ![Panel for the desktop, with its disks and RAID](docs/media/panel-desktop.png) | ![Processes grouped by the app that started them](docs/media/panel-origins.png) | ![Jobs and queues](docs/media/panel-jobs.png) |

## Find the hog, and stop it

See what started a process, then quit it. Hogwatch checks that the PID still belongs to the same process.

<img src="docs/media/quit.gif" width="460" alt="Open an origin, look at the details of a process, and force quit it">

## The full window

The same app as a normal window, with a Dock icon while it is open: the arrows in the panel, or open Hogwatch from Spotlight.

![The full window with the desktop computer](docs/media/window-desktop.png)

| Mac | Settings |
|---|---|
| ![The full window with the Mac](docs/media/window-mac.png) | ![Limits for alerts and jobs](docs/media/window-settings.png) |

## Jobs on the best computer

Xcode builds stay on the Mac. Web builds, Python and video go to the Linux computer. Each job shows its reason, and waits if all places are in use. [More about jobs](docs/jobs.md)

![Commands arrive and go to the Mac, the desktop CPU or the GPU](docs/media/jobs.gif)

## More

- [Setup](docs/setup.md): what you need, step by step
- [How it works](docs/how-it-works.md): the parts, the data, safety
- [Jobs](docs/jobs.md): the router and its rules
- [Disk and swap](docs/space.md): limits, a note to your coding agents, and moving old files away
- [Demo](demo/README.md): invented data, and how the pictures are made

Built on [Beszel](https://github.com/henrygd/beszel), [Glances](https://github.com/nicolargo/glances), [Pueue](https://github.com/Nukesor/pueue), [uPlot](https://github.com/leeoniya/uPlot) and [Simple Icons](https://simpleicons.org). A personal project, made with Claude Code. The pictures use invented data.
