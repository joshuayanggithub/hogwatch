// The Jobs and Settings views of Hogwatch. It uses the helpers of panel.js.
const QUEUE = {mac: 'Mac', cpu: 'Desktop CPU', gpu: 'Desktop GPU', here: 'Here, at once'};
const LIVE = ['waiting', 'running', 'paused', 'unknown'];
const WORD = {running: 'Runs', waiting: 'Waits', paused: 'Paused', unknown: 'Unknown', done: 'Done', failed: 'Failed', cancelled: 'Cancelled'};
let jobs = null, jobsAt = '', picked = null, logOf = null, logText = '', asking = 0;

const gb = v => (v >= 10 ? Math.round(v) : v.toFixed(1)) + ' GB';
const capital = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const long = s => s < 60 ? Math.max(0, Math.round(s)) + ' s' : s < 5400 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h';
const since = j => j.state === 'running' && j.started ? j.started : j.t;
const clock = j => `<span data-since="${since(j)}">${long(Date.now() / 1000 - since(j))}</span>`;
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
  const slots = run.map(j => `<div class="slot"><span class="name">${esc(j.name)}</span><span class="lab">${clock(j)}</span></div>`).join('')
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
    + kv('Mac at that time', then(seen.mac)) + kv('Desktop at that time', then(seen.desktop)) + kv('Started by', `${esc(j.by)}, ${when(j.t)}`)
    + (j.ended && j.started ? kv('Time', long(j.ended - j.started)) : '') + `</div><div class="acts2">${btn('log', logOf === j.id ? 'Hide output' : 'Show output')}`
    + (live ? (j.now === 'the desktop is offline' && j.queue === 'cpu' ? btn('mac', 'Run on the Mac') : '') + (j.state === 'running' ? btn('pause', 'Pause') : j.state === 'paused' ? btn('resume', 'Continue') : '') + btn('cancel', 'Cancel job', true) : '')
    + `</div>${logOf === j.id ? `<pre id="log" tabindex="0">${esc(logText || 'Loading…')}</pre>` : ''}</div>`;
}

function drawJobs() {
  const at = JSON.stringify([jobs, picked, logOf]);
  if (at === jobsAt && $('map')) return tick();       // nothing new: do not restart the lines
  jobsAt = at;
  const live = jobs.jobs.filter(j => LIVE.includes(j.state)), over = jobs.jobs.filter(j => !LIVE.includes(j.state));
  const one = jobs.jobs.find(j => j.id === picked), typed = $('ask') ? $('ask').value : '', answer = $('answer') ? $('answer').innerHTML : '', focus = document.activeElement === $('ask');
  const run = live.filter(j => j.state === 'running').length;
  const none = `<div class="none"><b>No jobs now</b><p>A heavy command that starts with <code>hogwatch run --</code> goes to the computer that fits best. The job and the reason show here.</p><p><code>hogwatch run -- npm run build</code></p></div>`;
  $('jobs').innerHTML = (jobs.desktop ? '' : '<div class="flag offline">⚠ The desktop is offline. Its jobs wait, or you can run them on the Mac.</div>')
    + `<div class="kv"><b>Now</b><span class="lab">${live.length ? [[run, 'run'], [live.length - run, 'wait']].filter(x => x[0]).map(([n, w]) => `${n} ${w}${n === 1 ? 's' : ''}`).join(', ') : ''}</span></div>`
    + `<div id="map"><div id="live">${live.map(j => jobRow(j) + (j.id === picked ? jobDetails(j) : '')).join('') || none}</div><div id="qs">${['mac', 'cpu', 'gpu'].map(queueBox).join('')}</div><svg id="lines" aria-hidden="true"></svg></div>`
    + `<div class="pair"><section><div class="kv"><b>Where would a command go?</b></div><input id="ask" placeholder="Type a command, for example: pytest -q" aria-label="Where would a command go?" autocomplete="off" spellcheck="false"><div id="answer" role="status"></div>`
    + `<div class="rules">${jobs.rules.map(([q, words, why]) => `<div class="rule"><span class="chip to">→ ${QUEUE[q]}</span><span><b>${esc(words)}</b><br><span class="lab">${esc(capital(why))}</span></span></div>`).join('')}</div><button class="more flat" data-app-do="rules">Change the rules</button></section>`
    + `<section><div class="kv"><b>Finished</b><span class="lab">${over.length ? 'click for the reason and the output' : ''}</span></div>${over.slice(0, full.has('jobs') ? 40 : 8).map(j =>
      `<button class="old" data-job="${j.id}" aria-expanded="${j.id === picked}"><span class="name">${esc(j.name)} <span class="lab">${esc(j.project)}</span></span><span class="chip">${QUEUE[j.queue]}</span>${jobState(j)}<span class="lab r">${j.ended && j.started ? long(j.ended - j.started) : when(j.t)}</span></button>` + (one === j ? jobDetails(j) : '')).join('') || '<div class="lab">None yet</div>'}`
    + `${over.length > 8 && !full.has('jobs') ? `<button class="more flat" data-jobs-all="1">${over.length - 8} more</button>` : ''}${trial()}</section></div>`;
  $('ask').value = typed; $('answer').innerHTML = answer; if (focus) $('ask').focus();
  if ($('log')) $('log').scrollTop = $('log').scrollHeight;
  drawLines();
}

// The trial of the Claude Code hook: slow commands that did not use the queue.
function trial() {
  const list = jobs.hints || [], day = list.filter(h => Date.now() / 1000 - h.t < 86400), time = sum(day, h => h.seconds || 0);
  if (!list.length) return '';
  const show = list.slice(0, full.has('hints') ? 60 : 6);
  return `<section><div class="kv"><b>Claude ran these without the queue</b><span class="lab">24 h: ${day.length}, ${long(time)}</span></div><div class="lab">Slow commands, and where the router would send them. This is a trial: nothing was changed.</div>`
    + show.map(h => `<div class="old" title="${esc(capital(h.reason))}"><span class="name">${esc(h.name)} <span class="lab">${esc(h.project)}</span></span><span class="chip to">→ ${h.queue === 'mac' ? 'Mac queue' : QUEUE[h.queue]}</span><span class="lab">${when(h.t)}</span><span class="lab r">${h.seconds == null ? '' : long(h.seconds)}</span></div>`).join('')
    + (list.length > show.length ? `<button class="more flat" data-hints-all="1">${list.length - show.length} more</button>` : '') + '</section>';
}

function tick() { document.querySelectorAll('#jobs [data-since]').forEach(e => { e.textContent = long(Date.now() / 1000 - e.dataset.since); }); }

// One line from each job to its queue. The line of a running job moves.
function drawLines() {
  const map = $('map'), svg = $('lines');
  if (!map || !jobs || getComputedStyle(svg).display === 'none') return;
  const m = map.getBoundingClientRect(), live = jobs.jobs.filter(j => LIVE.includes(j.state));
  svg.innerHTML = live.map(j => {
    const a = $('j-' + j.id).getBoundingClientRect(), b = $('q-' + j.queue).getBoundingClientRect();
    const same = live.filter(x => x.queue === j.queue), k = same.indexOf(j) + 1;
    const x1 = a.right - m.left, y1 = a.top + a.height / 2 - m.top, x2 = b.left - m.left, y2 = b.top - m.top + b.height * k / (same.length + 1), c = (x1 + x2) / 2;
    return `<path class="${j.state} ${j.id === picked ? 'sel' : ''}" d="M${x1},${y1}C${c},${y1} ${c},${y2} ${x2},${y2}"/>`;
  }).join('');
}

$('jobs').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.hintsAll) { full.add('hints'); jobsAt = ''; return drawJobs(); }
  if (b.dataset.jobsAll) { jobsAt = ''; full.add('jobs'); return drawJobs(); }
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
  ['swap_used_percent', 'Swap is fuller than', '%', 1], ['cooldown_min', 'Do not repeat an alert for', 'min', 1]];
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
      : LIMIT.map(([k, text, unit, by]) => num(`data-limit="${k}" data-by="${by}" data-pc="${esc(c.name)}"`, +(c.limits[k] / by).toFixed(2), unit, text, by > 1 ? 0.5 : 1)).join('')}</section>`).join('')
    + `<section><b>Jobs at the same time</b>${jobs ? ['mac', 'cpu', 'gpu'].map(q => jobs.limits[q] == null ? '' : num(`data-queue="${q}" max="16"`, jobs.limits[q], 'jobs', QUEUE[q])).join('') : ''}<button class="more flat" data-app-do="rules">Change the rules for commands</button></section>`
    + (native ? `<section><b>App</b>${check('cpu', 'Show the CPU number in the menu bar')}${check('login', 'Start Hogwatch at login')}<div class="set"><span>Size of the menu bar panel</span><button class="btn" data-app-do="resetsize">Standard size</button></div></section>` : '')
    + `</div><div id="saved" class="lab" role="status">A change is saved at once.</div>`;
}

$('settings').addEventListener('change', async e => {
  const f = e.target, say = (text, wrong) => { $('saved').textContent = text; $('saved').className = wrong ? 'flag' : 'lab'; };
  if (f.dataset.native) { native[f.dataset.native] = f.checked; return tell(f.dataset.native, f.checked); }
  if (f.value === '') return;
  try {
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
