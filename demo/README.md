# Demo

Look at Hogwatch without any setup. All computers, processes, disks and jobs are invented. Nothing is measured, and nothing real can be stopped.

```sh
python3 demo/demo.py
```

- <http://127.0.0.1:8399/>: the panel
- <http://127.0.0.1:8399/?window>: the full window
- <http://127.0.0.1:8399/?window#jobs>: the Jobs view. The jobs start again when you load the page.

The place of each job and the reason come from the real decision code in `hogwatch-run` with the real `rules.txt`, so "Where would a command go?" gives real answers.

## Make the pictures again

All pictures and animations in the README files come from this demo:

```sh
uv run --with playwright python demo/record.py          # all, about 40 s
uv run --with playwright python demo/record.py jobs     # only names with "jobs"
```

It needs Google Chrome and ffmpeg. Set `CHROME` if Chrome is not at `/usr/bin/google-chrome`. The menu bar and the window frame in the animations are drawn by `stage.html`; the content is the real panel page.
