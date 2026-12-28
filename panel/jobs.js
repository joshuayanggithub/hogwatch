// The Jobs and Settings views of Hogwatch. It uses the helpers of panel.js.
const QUEUE = {mac: 'Mac', cpu: 'Desktop CPU', gpu: 'Desktop GPU', here: 'Here, at once'};
const LIVE = ['waiting', 'running', 'paused', 'unknown'];
const WORD = {running: 'Runs', waiting: 'Waits', paused: 'Paused', unknown: 'Unknown', done: 'Done', failed: 'Failed', cancelled: 'Cancelled'};
let jobs = null, picked = null, logOf = null, logText = '', asking = 0;

const gb = v => (v >= 10 ? Math.round(v) : v.toFixed(1)) + ' GB';
const capital = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const long = s => s < 60 ? Math.max(0, Math.round(s)) + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h';
const since = j => j.state === 'running' && j.started ? j.started : j.t;
const clock = j => `<span data-since="${since(j)}"></span>`;      // tick() writes the time
const jobState = j => LIVE.includes(j.state)
  ? `<span class="st ${j.state === 'running' ? 'run' : ''}">${WORD[j.state]}, ${clock(j)}</span>`
  : `<span class="st ${j.state === 'failed' ? 'flag' : ''}">${j.state === 'failed' ? `⚠ Failed, code ${j.code}` : WORD[j.state]}</span>`;

async function loadJobs() {
  const n = ++asking;
  try {
    const d = await get('jobs');
    if (n !== asking) return;
    const first = !jobs;
    jobs = d;
    if (first && state.tab === 'settings') loadSettings();
    if (state.tab === 'jobs') drawJobs();
    drawTabs();
    if (logOf && jobs.jobs.some(j => j.id === logOf && j.state === 'running')) loadLog(logOf);
  } catch (err) {
    if (state.tab === 'jobs' && !jobs) $('jobs').innerHTML = `<div class="lab">The jobs cannot be read: ${esc(err.message)}</div>`;
  }
}

async function loadLog(id) {
  logOf = id;
  try { logText = (await get('joblog?id=' + enc(id))).log || 'No output yet.'; } catch (err) { logText = err.message; }
  const box = $('log');
  if (box && logOf === id) { const end = box.scrollTop + box.clientHeight > box.scrollHeight - 30; box.textContent = logText; if (end) box.scrollTop = box.scrollHeight; }
}

function queueBox(q) {
  const run = jobs.jobs.filter(j => j.queue === q && (j.state === 'running' || j.state === 'paused')), all = jobs.limits[q];
  const wait = jobs.jobs.filter(j => j.queue === q && j.state === 'waiting').length;
  const m = q === 'mac' ? jobs.mac : jobs.desk, off = q !== 'mac' && !jobs.desktop;
  const facts = off ? '<span class="flag">⚠ Offline</span>' : !m ? '' : q === 'gpu'
    ? (m.gpu ? `${gb((m.gpu.total - m.gpu.mem) / 1024)} of ${gb(m.gpu.total / 1024)} GPU memory free` : '')
    : `CPU ${Math.round(m.cpu)}%, ${gb(m.free)} memory free`;
  const idle = !jobs.jobs.some(j => LIVE.includes(j.state)), slots = idle ? '' : run.map(j => `<div class="slot"><span class="name">${esc(j.name)}</span><span class="lab">${clock(j)}</span></div>`).join('')
    + '<div class="slot empty">Free place</div>'.repeat(Math.max(0, (all || 0) - run.length));
  return `<div class="q" id="q-${q}"><div class="kv"><b>${QUEUE[q]}</b><span class="lab">${run.length} of ${all ?? '?'}${wait ? `, ${wait} wait${wait > 1 ? '' : 's'}` : ''}</span></div><div class="slots">${slots}</div><div class="lab">${facts}</div></div>`;
}

function jobRow(j) {
  return `<button class="job ${j.id === picked ? 'sel' : ''} ${j.state}" id="j-${j.id}" data-job="${j.id}" aria-expanded="${j.id === picked}"><span class="kv"><span class="name"><b>${esc(j.name)}</b> <span class="lab">${esc(j.project)}, ${esc(j.by)}</span></span>${jobState(j)}</span>`
    + `<span class="why"><span class="chip to">→ ${QUEUE[j.queue]}</span> ${esc(capital(j.reason))}</span>${j.now ? `<span class="why lab">${WORD[j.state]}: ${esc(j.now)}</span>` : ''}</button>`;
}

function jobDetails(j) {
  const kv = (k, v) => v ? `<span class="lab">${k}</span><span>${v}</span>` : '';
  const then = (s, gpu) => s ? `CPU ${s.cpu}%, ${s.free}% memory free${s.gpu_free ? `, ${gb(s.gpu_free / 1024)} GPU memory free` : ''}` : '';
  const btn = (what, text, red) => `<button class="btn ${red ? 'red' : ''}" data-jobdo="${what}" data-id="${j.id}">${text}</button>`;
  const live = LIVE.includes(j.state), seen = j.seen || {};
  return `<div class="det"><div class="kvs">${kv('Command', `<code>${esc(j.cmd)}</code>`)}${kv('Computer', QUEUE[j.queue])}${kv('Reason', esc(capital(j.reason)))}${kv('Rule', esc(j.rule))}${kv('Why not the other', esc(j.other))}`
    + kv('Mac at that time', then(seen.mac)) + kv('Desktop at that time', then(seen.desktop)) + kv('Started by', esc(j.by)) + kv('Asked', `${dayOf(j.t)}, ${clockAt(j.t, true)}`)
    + (j.started ? kv('Started', clockAt(j.started, true) + (j.started - j.t >= 2 ? `, after ${long(j.started - j.t)}` : '')) : '') + (j.ended ? kv('Ended', clockAt(j.ended, true)) : '') + (j.ended && j.started ? kv('Time', long(j.ended - j.started)) : '') + `</div><div class="acts2">${btn('log', logOf === j.id ? 'Hide output' : 'Show output')}`
    + (live ? (j.now === 'the desktop is offline' && j.queue === 'cpu' ? btn('mac', 'Run on the Mac') : '') + (j.state === 'running' ? btn('pause', 'Pause') : j.state === 'paused' ? btn('resume', 'Continue') : '') + btn('cancel', 'Cancel job', true) : '')
    + `</div>${logOf === j.id ? `<pre id="log" tabindex="0">${esc(logText || 'Loading…')}</pre>` : ''}</div>`;
}

// ---- what ran, where, and was it balanced? Jobs of the queue, and slow commands that Claude ran without it.
const DAY = 86400, KINDS = [[/^(xcodebuild|xcrun|fastlane|pod|tuist)\b/, 'Xcode'], [/^swift/, 'Swift'], [/^(npx |uv run )?playwright/, 'Browser'],
  [/^(npm|npx|pnpm|yarn|bun|node|vite|tsc|next)\b/, 'Web'], [/^(ffmpeg|ffprobe|yt-dlp)\b/, 'Video'], [/^(python|uv|pytest|pip)/, 'Python'], [/^(cargo|make|cmake|go|ninja)\b/, 'Other builds']];
const kindOf = cmd => (KINDS.find(([re]) => re.test(cmd)) || [0, 'Other'])[1];
const range = () => state.range === 168 ? 168 : 24;
let items = [], few = [], only = {}, shown = 10;      // few: the kinds with their own name in the diagram

function collect() {
  items = jobs.jobs.map(j => ({id: j.id, job: j, ok: true, live: LIVE.includes(j.state), kind: kindOf(j.cmd), name: j.name, project: j.project, by: j.by,
    at: j.queue, start: j.started, end: j.ended, t: j.ended || j.started || j.t}))
    .concat((jobs.hints || []).map((h, i) => ({id: `h${h.t}-${h.name}`, ok: false, kind: kindOf(h.name), name: h.name, project: h.project, by: 'Claude', at: 'mac', want: h.queue, why: h.reason,
      start: h.t - (h.seconds || 0), end: h.seconds == null ? null : h.t, t: h.t})))
    .sort((a, b) => b.t - a.t);
}
const place = x => (x.ok ? '' : 'no-') + (x.ok ? x.at : x.want);
const inRange = () => { const from = Date.now() / 1000 - range() * 3600; return items.filter(x => x.start && x.t >= from); };
const busyTime = list => long(sum(list, x => x.start && (x.end || x.live) ? (x.end || Date.now() / 1000) - x.start : 0));
const clockAt = (t, sec) => new Date(t * 1000).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit', ...(sec ? {second: '2-digit'} : {})});
const HM = new Intl.DateTimeFormat([], {hour: 'numeric', minute: '2-digit'});
const span = x => !x.start ? clockAt(x.t) : x.end ? HM.formatRange(x.start * 1000, x.end * 1000) : 'from ' + clockAt(x.start);
const dayOf = t => {
  const d = new Date(t * 1000), days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString([], {weekday: 'long', month: 'short', day: 'numeric'});
};

// The headline: how many slow commands went through the queue.
function headline() {
  const list = inRange(), yes = list.filter(x => x.ok).length, no = list.length - yes, s = list.length === 1 ? '' : 's';
  const text = !list.length ? 'No slow commands' : !no ? `All ${yes} slow command${s} balanced` : `${no} of ${list.length} slow command${s} not balanced`;
  return [text, `${no ? 'They ran on the Mac at once. Hogwatch only watches Claude for now: it moves a command only if it starts with <code>hogwatch run --</code>.'
    : 'Each one went to the computer that fits best, and waited if all places were in use.'}`];
}

// The diagram: from the kind of command to the place where it ran. The width of a band is the number of commands.
function flow(width) {
  const list = inRange();
  if (!list.length) return '';
  const count = {};
  list.forEach(x => { count[x.kind] = (count[x.kind] || 0) + 1; });
  const names = Object.keys(count).sort((a, b) => count[b] - count[a]);
  few = names.length > 6 ? names.slice(0, 5) : names;
  const left = few.map(k => ({key: k, list: list.filter(x => x.kind === k)})), rest = list.filter(x => !few.includes(x.kind));
  if (rest.length) left.push({key: 'Rest', list: rest});
  const right = [['cpu', 'ran on Desktop CPU', ''], ['gpu', 'ran on Desktop GPU', ''], ['mac', 'took turns on the Mac', ''],
    ['no-cpu', 'ran on the Mac', 'better: Desktop CPU'], ['no-gpu', 'ran on the Mac', 'better: Desktop GPU'], ['no-mac', 'ran on the Mac', 'better: one at a time']]
    .map(([key, text, tip]) => ({key, text, tip, ok: !key.startsWith('no'), list: list.filter(x => place(x) === key)})).filter(r => r.list.length || r.key === 'cpu' || r.key === 'mac');
  const scale = Math.min(12, 150 / list.length), wideL = width < 480 ? 74 : 120, wideR = width < 480 ? 156 : 190, x1 = wideL + 6, x2 = width - wideR - 6;
  const lay = (nodes, min, y) => { nodes.forEach((n, i) => {
    if (n.ok !== undefined && (!i || nodes[i - 1].ok !== n.ok)) { y += i ? 8 : 0; n.head = y; y += 19; }
    n.h = n.list.length ? Math.max(2, n.list.length * scale) : 0; n.slot = Math.max(min, n.h); n.y = y + (n.slot - n.h) / 2; n.top = y; n.at = n.y; y += n.slot + 7;
  }); return y; };
  const high = lay(right, 33, 0), used = lay(left, 21, 0), height = Math.max(high, used), move = Math.max(0, (height - used) / 2);
  left.forEach(n => { n.y += move; n.at += move; n.top += move; });
  let bands = '', nodes = '', labels = '';
  for (const l of left) for (const r of right) {
    const both = l.list.filter(x => r.list.includes(x));
    if (!both.length) continue;
    const h = Math.max(1.5, both.length * scale), a = l.at, b = r.at, c = (x1 + x2) / 2;
    l.at += both.length * scale; r.at += both.length * scale;
    bands += `<path class="${r.ok ? 'yes' : 'no'}" data-only='${esc(JSON.stringify({kind: l.key, to: r.key}))}' data-tip="${esc(`${both.length} ${l.key}: ${r.text}, ${busyTime(both)}`)}" d="M${x1 + 5},${a}C${c},${a} ${c},${b} ${x2 - 5},${b}v${h}C${c},${b + h} ${c},${a + h} ${x1 + 5},${a + h}z"/>`;
  }
  const label = (n, x, w, html, o) => `<button class="node ${o.kind ? 'l' : ''} ${n.list.length ? '' : 'zero'}" style="left:${x}px;width:${w}px;top:${n.top}px;height:${n.slot}px" data-only='${esc(JSON.stringify(o))}' ${n.list.length ? '' : 'disabled'}>${html}</button>`;
  left.forEach(n => { nodes += `<rect class="from" x="${x1}" y="${n.y}" width="4" height="${n.h}" rx="1"/>`; labels += label(n, 0, wideL, `<span><b>${n.list.length}</b> ${n.key}</span>`, {kind: n.key}); });
  right.forEach(n => {
    if (n.head !== undefined) labels += `<div class="group" style="left:${x2 - 4}px;top:${n.head}px"><i class="sw ${n.ok ? 'yes' : 'no'}"></i>${n.ok ? 'Balanced' : 'Not balanced'}</div>`;
    nodes += `<rect class="${n.ok ? 'yes' : 'no'}" x="${x2 - 4}" y="${n.list.length ? n.y : n.top + n.slot / 2 - 1}" width="4" height="${n.h || 2}" rx="1"/>`;
    labels += label(n, x2 + 6, wideR, `<span><b>${n.list.length}</b> ${n.text}</span><span class="lab">${[n.tip, n.list.length ? busyTime(n.list) : ''].filter(Boolean).join(', ')}</span>`, {to: n.key});
  });
  return `<div class="flow" style="height:${height}px"><svg width="${width}" height="${height}" role="img" aria-label="${esc(right.map(r => `${r.list.length} ${r.text} ${r.tip}`).join('; '))}">${bands}${nodes}</svg>${labels}</div>`;
}

// The same commands on a clock: bars above each other ran at the same time.
function timeline(width) {
  const list = inRange(), end = Math.ceil(Date.now() / 60000) * 60, from = end - range() * 3600, x = t => Math.max(0, (t - from) / (end - from) * width);
  if (!list.length) return '';
  const lane = (name, mine) => {
    const rows = [], step = width < 480 ? 9 : 13, bars = mine.slice().sort((a, b) => a.start - b.start).map(i => {
      const stop = i.end || (i.live ? end : i.start + 1);
      let r = rows.findIndex(t => t <= i.start); if (r < 0) r = rows.length; rows[r] = stop;
      return `<rect class="${i.ok ? 'yes' : 'no'} ${i.id === picked ? 'sel' : ''}" data-pick="${esc(i.id)}" data-tip="${esc(`${i.name}, ${span(i)}`)}" x="${x(i.start).toFixed(1)}" y="${r * step}" width="${Math.max(2.5, x(stop) - x(i.start)).toFixed(1)}" height="${step - 1}" rx="1.5"/>`;
    });
    const most = rows.length, high = Math.max(1, most) * step;
    return `<div class="kv lane"><span>${name}</span><span class="lab">${!most ? 'nothing' : most === 1 ? 'one at a time' : `up to ${most} at the same time`}</span></div><svg width="${width}" height="${high}">${ticks.map(t => `<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${high}"/>`).join('')}${bars.join('')}</svg>`;
  };
  const ticks = [], d = new Date(from * 1000); d.setHours(0, 0, 0, 0);
  for (; d / 1000 < end; range() === 24 ? d.setHours(d.getHours() + 6) : d.setDate(d.getDate() + 1)) if (d / 1000 > from) ticks.push(d / 1000);
  const text = t => range() === 24 ? new Date(t * 1000).toLocaleTimeString([], {hour: 'numeric'}) : new Date(t * 1000).toLocaleDateString([], {weekday: 'short'});
  return lane('Mac', list.filter(i => i.at === 'mac')) + lane('Desktop', list.filter(i => i.at !== 'mac'))
    + `<div class="hours">${ticks.filter(t => x(t) < width - 34).map(t => `<span style="left:${x(t)}px">${text(t)}</span>`).join('')}</div>`;
}

function hintDetails(x) {
  const kv = (k, v) => v ? `<span class="lab">${k}</span><span>${v}</span>` : '';
  return `<div class="det"><div class="kvs">${kv('Command', `<code>${esc(x.name)}</code>`)}${kv('Started by', x.by)}${kv('Ran on', 'Mac, at once, without the queue')}${kv('Started', `${dayOf(x.start)}, ${clockAt(x.start, true)}`)}${x.end ? kv('Ended', clockAt(x.end, true)) + kv('Time', long(x.end - x.start)) : kv('Time', 'Not known: it ran in the background')}`
    + kv('Better', x.want === 'mac' ? 'Mac queue: one build at a time' : QUEUE[x.want]) + kv('Reason', esc(capital(x.why))) + '</div></div>';
}

// All that ended, with its times.
function past() {
  const over = items.filter(x => !x.live), list = over.filter(x => (only.ok === undefined || x.ok === only.ok) && (!only.to || place(x) === only.to)
    && (!only.kind || x.kind === only.kind || (only.kind === 'Rest' && !few.includes(x.kind))));
  const at = list.findIndex(x => x.id === picked), n = Math.max(shown, at + 1);
  let day = '';
  const row = x => {
    const j = x.job, head = dayOf(x.t) === day ? '' : `<div class="day">${day = dayOf(x.t)}</div>`;
    return head + `<button class="old" data-job="${esc(x.id)}" aria-expanded="${x.id === picked}"><span class="when">${span(x)}</span><span class="name">${esc(x.name)} <span class="lab">${esc(x.project)}</span></span>`
      + `<span class="where"><i class="sw ${x.ok ? 'yes' : 'no'}"></i>${x.ok ? QUEUE[x.at] : 'Mac, not balanced'}${j && j.state !== 'done' ? `, <span class="${j.state === 'failed' ? 'flag' : ''}">${j.state === 'failed' ? '⚠ failed' : WORD[j.state].toLowerCase()}</span>` : ''}</span><span class="r">${x.start && x.end ? long(x.end - x.start) : ''}</span></button>`
      + (x.id === picked ? j ? jobDetails(j) : hintDetails(x) : '');
  };
  const picks = only.to || only.kind ? `<button class="chip clear" data-clear="1" aria-label="Show all">${esc([only.kind, only.to && (only.to.startsWith('no-') ? 'not balanced, better: ' + (only.to === 'no-mac' ? 'Mac queue' : QUEUE[only.to.slice(3)]) : QUEUE[only.to])].filter(Boolean).join(', '))} ✕</button>` : '';
  return picks + (list.slice(0, n).map(row).join('') || '<div class="lab">None yet</div>') + (list.length > n ? `<button class="more flat" data-more="1">Show more (${list.length - n})</button>` : '');
}

const put = (id, html) => { const e = $(id); if (e.was !== html) { e.innerHTML = e.was = html; return true; } };

function drawJobs() {
  if (!$('map')) {
    $('jobs').innerHTML = `<div id="off"></div><section class="first"><div class="kv top"><b class="big" id="headline"></b><div class="seg" id="range" role="group" aria-label="Time"></div></div><div class="lab" id="why"></div></section>`
      + `<div class="pair charts"><section><div id="flow"></div></section><section><b>When it ran</b><div id="time"></div><div class="lab note">Counted: jobs of the queue, and Claude commands of 20 s or more on this Mac. Codex and your own terminal commands count only if they use the queue.</div></section></div>`
      + `<section><div class="kv"><b>In the queue now</b><span class="lab" id="many"></span></div><div id="map"><div id="live"></div><div id="qs"></div><svg id="lines" aria-hidden="true"></svg></div></section>`
      + `<div class="pair last"><section><div class="kv"><b>Finished</b></div><div class="seg" id="which" role="group" aria-label="Show"></div><div id="past"></div></section>`
      + `<section><div class="kv"><b>Where would a command go?</b></div><input id="ask" placeholder="Type a command, for example: pytest -q" aria-label="Where would a command go?" autocomplete="off" spellcheck="false"><div id="answer" role="status"></div><div class="rules" id="rules"></div><button class="more flat" data-app-do="rules">Change the rules</button></section></div><div id="hint" class="tip" hidden></div>`;
  }
  collect();
  const live = jobs.jobs.filter(j => LIVE.includes(j.state)), run = live.filter(j => j.state === 'running').length;
  put('off', jobs.desktop ? '' : '<div class="flag offline">⚠ The desktop is offline. Its jobs wait, or you can run them on the Mac.</div>');
  const [title, why] = headline();
  put('headline', title); put('why', why);
  seg($('range'), [[24, '24 h'], [168, '7 days']], range(), v => { state.range = +v; save(); drawJobs(); });
  put('many', live.length ? [[run, 'run'], [live.length - run, 'wait']].filter(x => x[0]).map(([n, w]) => `${n} ${w}${n === 1 ? 's' : ''}`).join(', ') : 'empty');
  $('map').classList.toggle('idle', !live.length);
  put('live', live.map(j => jobRow(j) + (j.id === picked ? jobDetails(j) : '')).join(''));
  put('qs', ['mac', 'cpu', 'gpu'].map(queueBox).join(''));
  seg($('which'), [['all', 'All'], ['yes', 'Balanced'], ['no', 'Not balanced']], only.ok === undefined ? 'all' : only.ok ? 'yes' : 'no', v => { only = v === 'all' ? {} : {ok: v === 'yes'}; shown = 10; drawJobs(); });
  put('past', past());
  put('rules', jobs.rules.map(([q, words, why]) => `<div class="rule"><span class="chip to">→ ${QUEUE[q]}</span><span><b>${esc(words)}</b><br><span class="lab">${esc(capital(why))}</span></span></div>`).join(''));
  if ($('log')) $('log').scrollTop = $('log').scrollHeight;
  tick();
  drawLines();
}

function tick() { document.querySelectorAll('#jobs [data-since]').forEach(e => { e.textContent = long(Date.now() / 1000 - e.dataset.since); }); }

// All that depends on the width. One line goes from each job to its queue; the line of a running job moves.
function drawLines() {
  const map = $('map'), svg = $('lines');
  if (!map || !jobs || !map.clientWidth) return;
  put('flow', flow($('flow').clientWidth)); put('time', timeline($('time').clientWidth));
  if (getComputedStyle(svg).display === 'none') return;
  const m = map.getBoundingClientRect(), live = jobs.jobs.filter(j => LIVE.includes(j.state));
  put('lines', live.map(j => {
    const a = $('j-' + j.id).getBoundingClientRect(), b = $('q-' + j.queue).getBoundingClientRect();
    const same = live.filter(x => x.queue === j.queue), k = same.indexOf(j) + 1;
    const x1 = a.right - m.left, y1 = a.top + a.height / 2 - m.top, x2 = b.left - m.left, y2 = b.top - m.top + b.height * k / (same.length + 1), c = (x1 + x2) / 2;
    return `<path class="${j.state} ${j.id === picked ? 'sel' : ''}" d="M${x1},${y1}C${c},${y1} ${c},${y2} ${x2},${y2}"/>`;
  }).join(''));
}

// The name and time under the pointer in the diagrams.
$('jobs').addEventListener('pointermove', e => {
  const tip = $('hint'), text = e.target.dataset?.tip;
  if (!tip) return;
  tip.hidden = !text;
  if (!text) return;
  tip.textContent = text;
  tip.style.left = Math.max(tip.offsetWidth / 2 + 4, Math.min(innerWidth - tip.offsetWidth / 2 - 4, e.clientX)) + 'px';
  tip.style.top = e.clientY - 26 + 'px';
});
$('jobs').addEventListener('pointerleave', () => { if ($('hint')) $('hint').hidden = true; });

$('jobs').addEventListener('click', async e => {
  const c = e.target.closest('[data-only],[data-pick],[data-more],[data-clear]');
  if (c) {
    if (c.dataset.more) shown += 40;
    else if (c.dataset.pick) { picked = c.dataset.pick; logOf = null; only = {}; }
    else { only = c.dataset.only ? JSON.parse(c.dataset.only) : {}; shown = 10; }
    drawJobs();
    if (!c.dataset.more && !c.dataset.clear) (c.dataset.pick && document.querySelector(`#jobs [data-job="${CSS.escape(picked)}"]`) || $('which')).scrollIntoView({block: 'center', behavior: 'smooth'});
    return;
  }
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.job) { picked = picked === b.dataset.job ? null : b.dataset.job; logOf = null; return drawJobs(); }
  if (b.dataset.jobdo === 'log') { if (logOf === b.dataset.id) logOf = null; else { logText = ''; loadLog(b.dataset.id); } return drawJobs(); }
  if (!b.dataset.jobdo) return;
  if (b.dataset.jobdo === 'cancel' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Really cancel?'; return; }
  b.disabled = true;
  try { await post('job', {id: b.dataset.id, do: b.dataset.jobdo}); } catch (err) { b.replaceWith(Object.assign(document.createElement('span'), {className: 'flag', textContent: err.message})); }
  loadJobs();
});

let askTimer = 0;
$('jobs').addEventListener('input', e => {
  if (e.target.id !== 'ask') return;
  clearTimeout(askTimer);
  askTimer = setTimeout(async () => {
    const cmd = $('ask').value.trim();
    if (!cmd) { $('answer').innerHTML = ''; return; }
    try {
      const d = await get('ask?cmd=' + enc(cmd));
      if ($('ask').value.trim() === cmd) $('answer').innerHTML = `<div class="reply"><span class="chip to">→ ${QUEUE[d.queue]}</span> ${esc(capital(d.reason))}. ${d.queue === 'here' ? 'It runs without a queue.' : esc(d.other)}</div>`;
    } catch (err) { $('answer').textContent = err.message; }
  }, 200);
});

const post = (path, data) => get(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)});

// ---------------------------------------------------------------- settings
const LIMIT = [
  ['app_mem_mb', 'One app uses more than', 'GB', 1024], ['proc_mem_mb', 'One process uses more than', 'GB', 1024],
  ['cpu_percent', 'One process uses more CPU than', '%', 1], ['cpu_samples', '… for this many minutes', 'min', 1],
  ['disk_free_gb', 'Free disk space is less than', 'GB', 1], ['swap_used_gb', 'Swap uses more than', 'GB', 1], ['swap_used_percent', 'Swap is fuller than', '%', 1], ['cooldown_min', 'Do not repeat an alert for', 'min', 1]];
let native = null;                          // what the Mac app can change; null in a browser

async function loadSettings() {
  if (!$('settings').innerHTML) $('settings').innerHTML = '<div class="lab">Loading…</div>';
  try { drawSettings(await get('settings')); } catch (err) { $('settings').innerHTML = `<div class="flag">${esc(err.message)}</div>`; }
}

function drawSettings(d) {
  const num = (attrs, value, unit, label, step) => `<label class="set"><span>${label}</span><span><input type="number" ${attrs} value="${value}" step="${step || 1}" min="0"><span class="lab unit">${unit}</span></span></label>`;
  const check = (key, text) => `<label class="set"><span>${text}</span><input type="checkbox" data-native="${key}" ${native[key] ? 'checked' : ''}></label>`;
  $('settings').innerHTML = `<div class="pair">`
    + d.computers.map(c => `<section><b>Alerts for ${c.name === 'This Mac' ? 'the Mac' : 'the desktop'}</b>${c.problem ? `<div class="flag">${esc(c.problem)}</div>`
      : LIMIT.filter(([k]) => c.limits[k] != null).map(([k, text, unit, by]) => num(`data-limit="${k}" data-by="${by}" data-pc="${esc(c.name)}"`, +(c.limits[k] / by).toFixed(2), unit, text, by > 1 ? 0.5 : 1)).join('')}</section>`).join('')
    + `<section><b>Jobs at the same time</b>${jobs ? ['mac', 'cpu', 'gpu'].map(q => jobs.limits[q] == null ? '' : num(`data-queue="${q}" max="16"`, jobs.limits[q], 'jobs', QUEUE[q])).join('') : ''}${jobs ? `<label class="set"><span>Make Claude and Codex use the queue</span><input type="checkbox" data-hook ${jobs.hook === 'catch' ? 'checked' : ''}></label><div class="lab">${jobs.caught || 0} heavy commands caught in 24 hours</div>` : ''}<button class="more flat" data-app-do="rules">Change the rules for commands</button></section>`
    + (native ? `<section><b>App</b>${check('cpu', 'Show the CPU number in the menu bar')}${check('login', 'Start Hogwatch at login')}<div class="set"><span>Size of the menu bar panel</span><button class="btn" data-app-do="resetsize">Standard size</button></div></section>` : '')
    + `</div><div id="saved" class="lab" role="status">A change is saved at once.</div>`;
}

$('settings').addEventListener('change', async e => {
  const f = e.target, say = (text, wrong) => { $('saved').textContent = text; $('saved').className = wrong ? 'flag' : 'lab'; };
  if (f.dataset.native) { native[f.dataset.native] = f.checked; return tell(f.dataset.native, f.checked); }
  if (f.value === '') return;
  try {
    if (f.dataset.hook != null) { await post('hook', {mode: f.checked ? 'catch' : 'watch'}); say('Saved.'); return loadJobs(); }
    if (f.dataset.queue) await post('limit', {queue: f.dataset.queue, n: +f.value});
    else await post('settings', {pc: f.dataset.pc, key: f.dataset.limit, value: Math.round(f.value * f.dataset.by)});
    say('Saved.');
    loadJobs();
  } catch (err) { say(err.message.replace(/^\w+: /, ''), true); }
});

// ---------------------------------------------------------------- start
go(['#settings', '#jobs'].includes(location.hash) ? location.hash.slice(1) : state.tab);
if (state.tab !== 'pc') load().then(loadHistory);
if (state.tab !== 'jobs') loadJobs();
