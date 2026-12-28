// The Hogwatch panel. Data comes from the hogwatch daemon on this Mac.
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const size = mb => mb >= 1048576 ? (mb / 1048576).toFixed(1) + ' TB' : mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : Math.round(mb) + ' MB';
// Disks use 1000-based units, the same as the drive label and the Finder.
const disk = b => b >= 1e12 ? (b / 1e12).toFixed(1) + ' TB' : b >= 1e10 ? Math.round(b / 1e9) + ' GB' : (b / 1e9).toFixed(1) + ' GB';
const sum = (list, f) => list.reduce((a, x) => a + f(x), 0);
const part = p => p.used / Math.max(1, p.used + p.free) * 100;
const bad = p => p.state !== 'ok' ? p.state : part(p) >= 92 ? 'almost full' : '';
const SPANS = {'1h': '1 h', '12h': '12 h', '24h': '24 h', '1w': '1 week', '30d': '30 days'};
const START = {'1h': '1 hour ago', '12h': '12 hours ago', '24h': '24 hours ago', '1w': '1 week ago', '30d': '30 days ago'};

// tab: pc, jobs or settings. The full window (address with ?window) remembers its own choices.
const big = location.search === '?window', store = big ? 'hogwatch-window' : 'hogwatch';
const state = {tab: 'pc', pc: 'This Mac', span: '1h', sort: 'mem', view: 'prog', cards: big ? {gpu: true, disk: true, net: true, cpu: true, temp: true} : {}};
try { Object.assign(state, JSON.parse(localStorage[store] || '{}')); } catch {}
if (state.tab === 'settings') state.tab = 'pc';
const save = () => { localStorage[store] = JSON.stringify(state); };
const tell = (what, value) => window.webkit?.messageHandlers.hogwatch?.postMessage({do: what, value});
const opened = new Set(), full = new Set(), info = new Set(), infos = new Map();
let now = null, ask = null, busy = false, hist = null, asked = 0, cardsAt = '';
// The Hogwatch app keeps this page loaded while the panel is closed ("parked"). The last data
// of each computer is kept too, so that the panel and a change of computer show it at once.
let parked = false;
const kept = {}, keptHist = {};

async function get(path, opt) {
  const r = await fetch(path, opt), d = await r.json();
  if (!r.ok) throw new Error(d.problem || r.status);
  return d;
}

function seg(box, items, value, choose) {
  box.innerHTML = items.map(([v, html]) =>
    `<button data-v="${esc(v)}" aria-pressed="${v === value}">${html}</button>`).join('');
  box.onclick = e => { const b = e.target.closest('button'); if (b) choose(b.dataset.v); };
}

function ring(label, parts, bad, calm) {
  const C = 2 * Math.PI * 27, sum = parts.reduce((a, p) => a + p[0], 0);
  let at = 0;
  const arcs = parts.map(([p, color]) => {
    const long = Math.max(0, C * Math.min(p, 100) / 100 - (parts.length > 1 ? 2.5 : 0));
    const arc = `<circle cx="35" cy="35" r="27" stroke="var(${bad && !calm ? '--crit' : color})" stroke-dasharray="${long} ${C - long}" stroke-dashoffset="${-C * at / 100}"/>`;
    at += p;
    return arc;
  }).join('');
  return `<div><svg width="70" height="70" viewBox="0 0 70 70" role="img" aria-label="${esc(label)} ${Math.round(sum)}%"><g transform="rotate(-90 35 35)"><circle cx="35" cy="35" r="27" stroke="var(--track)"/>${arcs}</g><text x="35" y="40" text-anchor="middle">${Math.round(sum)}%</text></svg><br><small class="${bad ? 'flag' : ''}">${bad ? '⚠ ' : ''}${esc(label)}</small></div>`;
}

// All storage together. With one disk the ring itself turns red; with more, only the label.
function diskRing(places) {
  const wrong = places.filter(bad), all = sum(places, p => p.used + p.free);
  const full = all ? sum(places, p => p.used) / all * 100 : 0;
  if (places.length < 2) return ring(wrong.length ? 'Disk ' + bad(wrong[0]) : 'Disk', [[full, '--c1']], wrong.length > 0);
  return ring('All disks', [[full, '--c1']], false);   // the list below shows which one has a problem
}

// Always visible when there is more than one place: every disk and RAID on its own line.
function placeList({places, unused}) {
  if (places.length < 2) return '';
  const drives = new Set(places.flatMap(p => p.drives.map(x => x.id)).concat(unused.map(x => x.id))).size;
  return `<div class="kv"><b>Disks</b><span class="lab">${drives} drives, ${disk(sum(places, p => p.free))} free</span></div>` + places.map(p => {
    const d = p.drives, same = d.length > 1 && d.every(x => x.size === d[0].size && x.kind === d[0].kind);
    const what = d.length === 1 ? `${esc(d[0].kind)} ${disk(d[0].size)}` : `${d.length} ${same ? `× ${esc(d[0].kind)} ${disk(d[0].size)}` : 'drives'}`;
    return `<button class="place" data-place="1" title="Show the drives"><div class="kv"><span class="name">${esc(p.name)} <span class="chip">${esc(method(p))}</span></span><b class="r">${disk(p.free)} free</b></div>`
      + splitBar(p) + `<div class="kv lab"><span>${what}${safety(p) ? `, ${safety(p)}` : ''}</span>${bad(p) ? `<span class="flag">⚠ ${esc(bad(p))}</span>` : `<span>${disk(p.used + p.free)} usable</span>`}</div></button>`;
  }).join('');
}

const METHODS = {single: 'Single disk', stripe: 'ZFS stripe', mirror: 'ZFS mirror', raidz1: 'RAIDZ1', raidz2: 'RAIDZ2', raidz3: 'RAIDZ3',
  raid0: 'RAID 0', raid1: 'RAID 1', raid4: 'RAID 4', raid5: 'RAID 5', raid6: 'RAID 6', raid10: 'RAID 10', linear: 'Joined disks'};

const method = p => METHODS[p.method] || p.method.replace(/raidz/g, 'RAIDZ');
const safety = p => p.can_fail > 0 ? `${p.can_fail} drive${p.can_fail > 1 ? 's' : ''} can fail` : p.can_fail < 0 || p.drives.length < 2 ? '' : 'no protection';

function splitBar(p) {
  const usable = p.used + p.free, lost = Math.max(0, p.raw - usable);
  const width = v => `style="width:${v / Math.max(p.raw, usable, 1) * 100}%"`;
  return `<div class="bar split" title="Used ${disk(p.used)}, free ${disk(p.free)}, not usable ${disk(lost)}"><i class="${bad(p) ? 'bad' : ''}" ${width(p.used)}></i><i class="free" ${width(p.free)}></i><i class="lost" ${width(lost)}></i></div>`;
}

function storagePlace(p) {
  const wrong = bad(p), usable = p.used + p.free, raid = p.drives.length > 1, safe = safety(p);
  return `<div class="disk"><div class="kv"><span class="name">${esc(p.name)} <span class="chip">${esc(method(p))}</span>${wrong ? ` <span class="flag">⚠ ${esc(wrong)}</span>` : ''}</span><b class="r">${disk(p.free)} free</b></div>`
    + splitBar(p)
    + `<div class="lab">${disk(p.used)} used of ${disk(usable)} usable. Drive${raid ? 's' : ''}: ${disk(p.raw)}</div>`
    + (p.note ? `<div class="lab">${esc(p.note)}</div>` : '')
    + (raid && safe ? `<div class="lab">${p.drives.length} drives, ${safe}</div>` : '')
    + p.drives.map(d => driveRow(d)).join('') + '</div>';
}

const driveRow = d => `<div class="kv drive"><span class="name"><i class="dot ${d.state === 'ok' ? 'ok' : 'wrong'}"></i>${esc(d.name)}</span><span class="r">${d.state === 'ok' ? '' : `<span class="flag">${esc(d.state)}</span> `}${esc(d.kind)} ${disk(d.size)}</span></div>`;

const tooBig = (name, mem, limit) => mem >= limit && !now.limits.ignore.includes(name);

const pcName = (c, all) => c.name === 'This Mac' ? 'Mac' : all.length === 2 ? 'Desktop' : c.name;

function drawTabs() {
  const pcs = now ? now.computers : [{name: 'This Mac', state: ''}];
  const live = jobs ? jobs.jobs.filter(j => LIVE.includes(j.state)).length : 0;
  seg($('pcs'), pcs.map(c => ['pc:' + c.name, `<i class="dot ${c.state}" title="${c.state}"></i>${esc(pcName(c, pcs))}${c.state === 'offline' ? ' (offline)' : ''}`])
    .concat([['jobs', `Jobs${live ? ` <span class="count">${live}</span>` : ''}`]]),
    state.tab === 'pc' ? 'pc:' + state.pc : state.tab, v => v === 'jobs' ? go('jobs') : go('pc', v.slice(3)));
  $('gear').setAttribute('aria-pressed', state.tab === 'settings');
}

// Change to another view: a computer, the jobs or the settings.
function go(tab, pc) {
  const other = pc && pc !== state.pc;
  state.tab = tab;
  if (other) { state.pc = pc; ask = null; hist = null; opened.clear(); info.clear(); infos.clear(); say(''); }
  save();
  drawTabs();
  $('body').hidden = tab !== 'pc' || !now || !now.procs;
  $('foot').hidden = tab !== 'pc'; $('jobs').hidden = tab !== 'jobs'; $('settings').hidden = tab !== 'settings';
  if (tab === 'jobs') { if (jobs) drawJobs(); loadJobs(); }
  else if (tab === 'settings') loadSettings();
  else { if (other) fromKept(); else if (now && now.procs) drawCharts(); load(); loadHistory(); }
}

function drawTop() {
  drawTabs();
  $('body').hidden = state.tab !== 'pc' || !now.procs;
  if (!now.procs) { $('foot').textContent = 'No data from this computer yet.'; return; }
  const m = now.machine, colors = ['--c1', '--c2', '--c3'];
  const parts = m.parts.map(([, mb], i) => [mb / m.total * 100, colors[i]]);
  const used = m.parts.reduce((a, p) => a + p[1], 0);
  $('rings').innerHTML = ring('CPU', [[now.cpu, '--c1']]) + ring('Memory', parts)
    + (now.gpu ? ring('GPU', [[now.gpu.use, '--c1']]) : '')
    + diskRing(m.storage.places);
  const row = (name, v, color) => `<div><span>${color ? `<i class="sw" style="background:var(${color})"></i>` : ''}${name}</span><b>${v}</b></div>`;
  $('mem').innerHTML = m.parts.map(([n, mb], i) => row(n, size(mb), colors[i])).join('')
    + row('Free', size(Math.max(0, m.total - used)), '--track')
    + (m.pressure ? row('Pressure', m.pressure) : '')
    + (now.gpu && !now.gpu.shared ? row('GPU memory', size(now.gpu.mem)) : '') + row('Disk free', disk(sum(m.storage.places, p => p.free)));
  $('swap').innerHTML = swapPart(m, used);
  $('places').innerHTML = placeList(m.storage);
  $('places').hidden = m.storage.places.length < 2;
  $('cpu').textContent = Math.round(now.cpu) + '%';
  $('memp').textContent = Math.round(used / m.total * 100) + '%';
  $('swapv').textContent = size(now.swap);
  $('alerts').innerHTML = '<div class="lab">Last alerts</div>' + (now.alerts.length ? now.alerts.map(a =>
    `<div class="kv" title="${esc(a.more)}"><span class="name"><span class="flag">⚠</span> ${esc(a.title)}</span><span class="lab">${when(a.t)}</span></div>`).join('')
    : '<div>None</div>');
  const age = Date.now() / 1000 - now.t;
  $('foot').textContent = age > 240 ? `Old data: ${when(now.t)}. The computer is off or not connected.`
    : `CPU: live. Memory of each process: ${Math.round(age)} s ago. Right-click the flame for the text menu.`;
}

// Memory and swap on one scale: what fits in the RAM, and what had to go to the disk.
function swapPart(m, used) {
  const swap = now.swap, limit = now.limits.swap, high = limit && swap >= limit, mac = state.pc === 'This Mac';
  const ram = Math.round(m.total / 1024) + ' GB', all = Math.max(m.total + swap, m.total * 1.25), w = v => `style="width:${v / all * 100}%"`;
  if (swap < 100) return `<div class="kv"><b>Swap</b><b>Not used</b></div><div class="lab">All memory fits in the ${ram} of RAM. That is good.</div>`;
  const who = (now.squeezed || []).map(([k, mb]) => `${esc(k)} ${size(mb)}`).join(', '), main = m.storage.places[0];
  return `<div class="kv"><b>Swap</b><b class="${high ? 'flag' : ''}">${high ? '⚠ ' : ''}${size(swap)}</b></div>`
    + `<div class="bar split" role="img" aria-label="RAM ${size(used)} of ${ram} used, swap ${size(swap)}"><i ${w(used)}></i><i class="free" ${w(Math.max(0, m.total - used))}></i><i class="over" ${w(swap)}></i></div>`
    + `<div class="ends lab"><span>RAM, ${ram}</span><span>on the disk, slow</span></div>`
    + `<div class="lab say">Swap is memory that does not fit in the RAM, so the ${mac ? 'Mac' : 'computer'} puts it on the disk.${mac && main ? ` It grows until the disk is full: ${disk(main.free)} left.` : ''}${limit ? ` Your limit: ${size(limit)}.` : ''}</div>`
    + (who ? `<div class="lab say">Most is from: ${who} (compressed or in swap).</div>` : '');
}

function when(t) {
  const d = new Date(t * 1000), today = new Date().toDateString() === d.toDateString();
  return d.toLocaleString([], today ? {hour: '2-digit', minute: '2-digit'} : {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'});
}

const value = p => state.sort === 'mem' ? size(p.mem) : Math.round(p.cpu) + '%';
const acts = p => p && p.id ? `<span class="acts"><button class="btn" data-do="quit" data-pid="${p.pid}">Quit</button><button class="btn red" data-do="force" data-pid="${p.pid}">Force quit</button></span>` : '';
const name = p => p.label || p.name;
const enc = encodeURIComponent;

// Icons: the real icon of the app (Mac apps, Linux .desktop files), else a Simple Icons
// logo of the program, else the system icon of a program, else the first letter.
const light = hex => { const n = parseInt(hex, 16); return (0.2126 * (n >> 16) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255; };
function slug(n) {
  const k = String(n).toLowerCase().replace(/\.app$/, ''), short = k.replace(/[\d.]+$/, '');
  return ICON_NAMES[n] || ICON_NAMES[k] || ICON_NAMES[short] || ICON_NAMES[k.split(' ')[0]] || ICON_NAMES[k.split(/[ /]/).pop()] || (k.startsWith('nvidia') ? 'nvidia' : '');
}
// "vite (node)" -> names to try: the app, "vite", "node", the program name
const keysOf = p => { const m = name(p).match(/^(.*) \((.*)\)$/); return [p.app].concat(m ? [m[1], m[2]] : [], [p.name]); };
function icon(keys) {
  keys = keys.filter(Boolean);
  const letter = esc(((keys[0] || '?').match(/[A-Za-z0-9]/) || ['?'])[0].toUpperCase());
  const img = k => `<span class="ic" aria-hidden="true">${letter}<img src="icon?pc=${enc(state.pc)}&app=${enc(k)}" alt=""></span>`;
  const real = keys.find(k => now.icons.includes(k));
  if (real) return img(real);
  for (const k of keys) {
    const s = slug(k);
    if (!s || !SIMPLE_ICONS[s]) continue;
    const [hex, d] = SIMPLE_ICONS[s], l = light(hex);
    // near black: the colours of the page, so that it shows in light and dark mode
    return l < 0.1 ? `<span class="ic si mono" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${esc(d)}"/></svg></span>`
      : `<span class="ic si" aria-hidden="true" style="background:#${esc(hex)}"><svg viewBox="0 0 24 24"><path fill="${l > 0.62 ? '#1d1d1f' : '#fff'}" d="${esc(d)}"/></svg></span>`;
  }
  return now.icons.includes('_exec') ? img('_exec') : `<span class="ic" aria-hidden="true">${letter}</span>`;
}
const bar = (v, top) => `<span class="bar"><i style="width:${Math.min(100, top ? v / top * 100 : 0)}%"></i></span>`;
const flag = on => on ? ' <span class="flag">⚠ high</span>' : '';

function sheet(p) {
  if (!ask || ask.pid !== p.pid) return '';
  return `<div class="sheet"><b>Force quit ${esc(name(p))}?</b><br><span class="lab">PID ${p.pid}. Work that is not saved will be lost.</span><br><button class="btn" data-do="cancel">Cancel</button><button class="btn red" data-do="yes" data-pid="${p.pid}">Force quit</button></div>`;
}

const HOW = {p: 'Found from the parent processes.', r: 'macOS started the first process in this chain (a helper, or its parent ended). macOS names this app as responsible.',
  g: 'The first process in this chain has no parent app. Found from its process group.', u: 'Found from its systemd service.', a: 'Found from the desktop app that started it.',
  s: 'A system process.', n: 'The first process in this chain has no parent app: its parent ended, or the system started it. The origin is not known.'};

function running(e) {
  const m = String(e || '').match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/);
  if (!m) return e || '';
  const d = +(m[1] || 0), h = +(m[2] || 0), min = +m[3];
  return d ? `${d} day${d > 1 ? 's' : ''} ${h} h` : h ? `${h} h ${min} min` : min ? `${min} min` : 'less than 1 min';
}

// The details of a process, under its row: parents, folder, command line.
function infoBox(p) {
  if (!info.has(p.pid)) return '';
  const d = infos.get(p.pid);
  if (!d) return '<div class="info"><span class="lab">Loading…</span></div>';
  if (d.problem) return `<div class="info"><span class="lab">${esc(d.problem)}</span></div>`;
  const kv = (k, v) => v ? `<span class="lab">${k}</span><span>${v}</span>` : '';
  const up = d.chain.length > 1 ? d.chain[d.chain.length - 2] : null;
  return `<div class="info">${kv('Name', esc(d.label))}${kv('PID', `${d.pid}${up ? ` · parent ${esc(up[1])} (${up[0]})` : d.ppid != null ? ` · parent PID ${d.ppid}` : ''}`)}`
    + `${kv('Origin', esc(d.org) + `<br><span class="lab">${HOW[d.how || 'p'] || ''}</span>`)}${kv('Session', esc(d.ses))}`
    + `${kv('Parents', d.chain.map(c => esc(c[1])).join(' › '))}${kv('Folder', esc(d.cwd))}${kv('Running', esc(running(d.up)))}`
    + `${kv('Threads', esc(d.th))}${kv('User', esc(d.user))}${kv('Command', `<code>${esc(d.cmd)}</code>`)}</div>`;
}

async function loadInfo(pid) {
  infos.delete(pid);
  try { infos.set(pid, await get(`proc?pc=${enc(state.pc)}&pid=${pid}`)); }
  catch (err) { infos.set(pid, {problem: err.message}); }
  if (info.has(pid)) drawList();
}

// depth 0: a row of its own; 1: in an open group; 2: in an open session
function procRow(p, top, depth = 0) {
  const org = depth && state.view === 'prog' && p.org && p.org !== p.app ? `<span class="org"> · ${esc(p.org)}</span>` : '';
  const pic = depth && state.view === 'prog' ? '<span></span>' : icon(keysOf(p));
  return `<div class="row ${depth ? 'sub' : ''} ${depth > 1 ? 'd2' : ''}">${pic}<span class="name" title="${esc(name(p))} (PID ${p.pid})${p.org ? ' · ' + esc(p.org) : ''}"><button class="pn" data-info="${p.pid}" aria-expanded="${info.has(p.pid)}">${esc(name(p))}</button>${org}${flag(tooBig(p.name, p.mem, now.limits.proc))}</span>${bar(p[state.sort], top)}<span class="r">${value(p)}</span>${acts(p)}</div>${infoBox(p)}${sheet(p)}`;
}

// By origin: each app or service with all that it started. Agent sessions are groups in it.
function drawOrigins(by, key) {
  const groups = new Map();
  for (const p of now.procs) {
    const o = p.org || 'Not known', g = groups.get(o) || {name: o, mem: 0, cpu: 0, procs: [], ses: new Map()};
    g.mem += p.mem; g.cpu += p.cpu; g.procs.push(p); groups.set(o, g);
    if (!p.sid) continue;
    const s = g.ses.get(p.sid) || {sid: p.sid, name: p.ses || '?', mem: 0, cpu: 0, procs: []};
    s.mem += p.mem; s.cpu += p.cpu; s.procs.push(p); g.ses.set(p.sid, s);
  }
  const all = [...groups.values()].sort(by), top = full.has('o:') ? all : all.slice(0, 10), max = all.length ? all[0][key] : 0;
  const group = (k, label, keys, n, x, depth, data) => `<div class="row ${depth ? 'sub' : ''}">${icon(keys)}<span class="name" title="${esc(label)}: ${n} process${n > 1 ? 'es' : ''}"><button class="open" ${data}="${esc(k)}" aria-expanded="${opened.has(k)}">${esc(label)}</button><span class="org"> ${n}</span></span>${bar(x[key], max)}<span class="r">${value(x)}</span></div>`;
  const more = (k, n, depth) => n > 0 ? `<button class="more ${depth > 1 ? 'd2' : ''}" data-full="${esc(k)}">${n} more</button>` : '';
  $('list').innerHTML = top.map(g => {
    if (g.procs.length === 1 && name(g.procs[0]) === g.name) return procRow(g.procs[0], max);
    const k = 'o:' + g.name;
    let h = group(k, g.name, [g.name], g.procs.length, g, 0, 'data-org');
    if (!opened.has(k)) return h;
    const items = [...g.ses.values()].map(s => [s[key], s]).concat(g.procs.filter(p => !p.sid).map(p => [p[key], null, p])).sort((a, b) => b[0] - a[0]);
    const show = full.has(k) ? items : items.slice(0, 6);
    h += show.map(([, s, p]) => {
      if (!s) return procRow(p, max, 1);
      const sk = `s:${g.name}|${s.sid}`;
      let r = group(sk, s.name, [s.name.split(' · ')[0]], s.procs.length, s, 1, 'data-ses');
      if (!opened.has(sk)) return r;
      s.procs.sort(by);
      const list = full.has(sk) ? s.procs : s.procs.slice(0, 6);
      return r + list.map(p => procRow(p, max, 2)).join('') + more(sk, s.procs.length - list.length, 2);
    }).join('') + more(k, items.length - show.length, 1);
    return h;
  }).join('') + (top.length < all.length ? `<button class="more" data-full="o:">${all.length - top.length} more origins</button>` : '');
}

function drawList() {
  seg($('sort'), [['mem', 'Memory'], ['cpu', 'CPU']], state.sort, v => { state.sort = v; save(); drawList(); });
  seg($('view'), [['prog', 'By program'], ['org', 'By origin']], state.view, v => { state.view = v; save(); drawList(); });
  const key = state.sort, by = (a, b) => b[key] - a[key], find = $('find').value.trim().toLowerCase();
  if (find) {
    const hits = now.procs.filter(p => [p.name, p.label, p.app, p.org, p.ses, p.pid].join(' ').toLowerCase().includes(find)).sort(by);
    $('list').innerHTML = hits.slice(0, 40).map(p => procRow(p, hits[0][key])).join('')
      + `<div class="lab">${hits.length ? (hits.length > 40 ? `40 of ${hits.length} processes` : `${hits.length} found`) : 'No process with this name'}</div>`;
    return;
  }
  if (state.view === 'org') return drawOrigins(by, key);
  const apps = new Map();
  for (const p of now.procs) {
    const a = apps.get(p.app) || {app: p.app, mem: 0, cpu: 0, procs: []};
    a.mem += p.mem; a.cpu += p.cpu; a.procs.push(p); apps.set(p.app, a);
  }
  const top = [...apps.values()].sort(by).slice(0, innerWidth < 760 ? 8 : 24);
  $('list').innerHTML = top.map(a => {
    a.procs.sort(by);
    if (a.procs.length === 1) return procRow(Object.assign({}, a.procs[0]), top[0][key]);
    const mains = a.procs.filter(p => p.main && p.id), one = mains.length === 1 ? mains[0] : null, open = opened.has(a.app);
    const show = full.has(a.app) ? a.procs : a.procs.slice(0, 6);
    return `<div class="row">${icon([a.app])}<span class="name"><button class="open" data-app="${esc(a.app)}" aria-expanded="${open}" title="${a.procs.length} processes">${esc(a.app)}</button>${flag(tooBig(a.app, a.mem, now.limits.app))}</span>${bar(a[key], top[0][key])}<span class="r">${value(a)}</span>${acts(one)}</div>`
      + (one && !open ? sheet(one) : '')
      + (open ? show.map(p => procRow(p, top[0][key], 1)).join('') + (show.length < a.procs.length ? `<button class="more" data-full="${esc(a.app)}">${a.procs.length - show.length} more</button>` : '') : '');
  }).join('');
}

const say = text => { $('say').textContent = text; };

$('body').addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b || busy) return;
  if (b.dataset.place) { state.cards.disk = true; save(); drawCards(); return document.querySelector('[data-card=disk]').scrollIntoView({block: 'start'}); }
  if (b.dataset.card) { state.cards[b.dataset.card] = !state.cards[b.dataset.card]; save(); return drawCards(); }
  const group = b.dataset.app || b.dataset.org || b.dataset.ses;
  if (group) { opened.has(group) ? opened.delete(group) : opened.add(group); return drawList(); }
  if (b.dataset.info) {
    const pid = +b.dataset.info;
    if (info.has(pid)) info.delete(pid); else { info.add(pid); loadInfo(pid); }
    return drawList();
  }
  if (!b.dataset.full && !b.dataset.do) return;
  if (b.dataset.full) { full.add(b.dataset.full); return drawList(); }
  const what = b.dataset.do;
  if (what === 'cancel') { ask = null; drawList(); return drawCards(); }
  const p = what === 'yes' ? ask : now.procs.find(x => x.pid === +b.dataset.pid);
  if (!p) return;
  if (what === 'force') { ask = p; say(''); drawList(); drawCards(); return document.querySelector('.sheet')?.scrollIntoView({block: 'nearest'}); }
  busy = true; b.disabled = true; say('');
  try {
    const r = await get('stop', {method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({pc: state.pc, pid: p.pid, id: p.id, mode: what === 'yes' ? 'force' : 'quit'})});
    say(r.problem);
    if (!r.problem) now.procs = now.procs.filter(x => x.pid !== p.pid);
  } catch (err) { say('Not stopped: ' + err.message); }
  busy = false; ask = null; drawList(); drawCards(); load();
});
$('find').addEventListener('input', () => { ask = null; drawList(); });

// Show the last data of the chosen computer now; load() brings the new data.
function fromKept() {
  if (!kept[state.pc]) return;
  now = Object.assign(kept[state.pc], {pc: state.pc});
  hist = keptHist[state.pc + state.span] || null;
  drawTop();
  if (now.procs) { drawList(); drawCards(); drawCharts(); }
}

async function load() {
  const n = ++asked, pc = state.pc, over = id => !parked && $(id).matches(':hover');
  try {
    const d = kept[pc] = await get('now?pc=' + enc(pc));
    if (n !== asked) return;               // the user chose another computer
    const changed = !now || !now.procs || now.pc !== state.pc;
    now = d; now.pc = state.pc;
    drawTop();
    if (changed && hist && !$('body').hidden) drawCharts();      // the history came first
    // Do not move the rows while the pointer is on them or a question is open:
    // a click must never reach a different process.
    if (now.procs && !busy && (changed || (!ask && !over('list')))) drawList();
    if (now.procs && !busy && (changed || (!ask && !over('cards') && cardsAt !== state.pc + (now.details || {}).at))) drawCards();
  } catch (err) { $('foot').textContent = 'Hogwatch does not answer: ' + err.message; }
}

const speed = b => b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB/s' : Math.round(b / 1e3) + ' KB/s';
const percent = v => Math.round(v) + '%', degrees = v => Math.round(v) + ' °C';

// One graph. With two series, the second one points down.
function chart(id, keys, text, top) {
  const box = $(id);
  if (!box || !box.clientWidth) return;   // not visible now
  if (box.plot) { box.plot.destroy(); box.plot = null; }
  box.innerHTML = '';
  const good = hist && hist.t.length > 1 && hist[keys[0]].some(v => v != null);
  if (!good) { box.innerHTML = '<span class="lab">No data for this time yet</span>'; return; }
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim();
  const two = keys.length === 2, tip = document.createElement('span');
  const peak = top || Math.max(1, ...keys.flatMap(k => hist[k].map(x => x || 0))) * 1.08;
  const line = c => ({stroke: v(c), width: two ? 1 : 2, fill: two ? v(c) : v('--fill'), points: {show: false}});
  const zero = u => Math.round(u.valToPos(0, 'y', true)) - (two ? 0 : 0.5);
  tip.className = 'tip'; tip.hidden = true;
  box.plot = new uPlot({
    width: box.clientWidth, height: 56, padding: [4, 0, 0, 0], legend: {show: false},
    cursor: {sync: {key: 'hog'}, y: false, drag: {x: false, y: false},
      points: {show: !two, size: 8, fill: v('--c1'), stroke: v('--bg'), width: 2}},
    scales: {x: {time: true, range: () => [hist.from, hist.to]}, y: {range: () => [two ? -peak : 0, peak]}},
    axes: [{show: false}, {show: false}],
    series: [{}, line(two ? '--c2' : '--c1')].concat(two ? [line('--c1')] : []),
    hooks: {
      draw: [u => { const c = u.ctx, b = u.bbox; c.save(); c.strokeStyle = v(two ? '--bg' : '--line'); c.lineWidth = devicePixelRatio * (two ? 2 : 1); c.beginPath(); c.moveTo(b.left, zero(u)); c.lineTo(b.left + b.width, zero(u)); c.stroke(); c.restore(); }],
      setCursor: [u => {
        const i = u.cursor.idx, y = i == null ? null : u.data[1][i];
        tip.hidden = y == null || u.cursor.left < 0;
        if (tip.hidden) return;
        tip.textContent = when(u.data[0][i]) + '  ' + (two ? `↑ ${text(y)}  ↓ ${text(-u.data[2][i])}` : text(y));
        const half = tip.offsetWidth / 2;
        tip.style.left = Math.max(half, Math.min(box.clientWidth - half, u.valToPos(u.data[0][i], 'x'))) + 'px';
      }]},
  }, [hist.t, hist[keys[0]]].concat(two ? [hist[keys[1]].map(x => x == null ? null : -x)] : []), box);
  box.append(tip);
}

function drawCharts() {
  chart('g-cpu', ['cpu'], percent, 100);
  chart('g-mem', ['mem'], percent, 100);
  chart('g-swap', ['swap'], v => size(v * 1024));
  $('axis').innerHTML = `<span>${START[state.span]}</span><span>now</span>`;
  drawCardCharts();
}

function drawCardCharts() {
  chart('g-gpu', ['gpu'], percent, 100);
  chart('g-disk', ['write', 'read'], speed);
  chart('g-net', ['up', 'down'], speed);
  chart('g-temp', ['temp'], degrees, 110);
}

function drawCards() {
  const d = now.details || {};
  cardsAt = state.pc + d.at;
  if (!d.cores) { $('cards').innerHTML = '<div class="lab">No details: the history service does not answer.</div>'; return; }
  const pair = (n, v, c) => `<div><span>${c ? `<i class="sw" style="background:var(${c})"></i>` : ''}${n}</span><b>${v}</b></div>`;
  const kv = (n, v) => `<div class="kv"><span>${n}</span><b>${v}</b></div>`;
  const meter = (n, v, all, text) => `<div class="meter"><span>${n}</span>${all ? bar(v, all) : '<i></i>'}<b>${text}</b></div>`;
  const list = [];
  const g = now.gpu, chip = now.chip;
  if (g) {
    const users = now.procs.filter(p => p.gpu > 0).sort((a, b) => b.gpu - a.gpu), have = v => v != null;
    const watt = g.watt ?? (d.gpu || {}).p, temp = g.temp ?? (d.temps.find(t => t[0] === 'GPU') || [])[1];
    list.push(['gpu', 'GPU', percent(g.use), `<div class="lab">${esc(g.name)}${g.cores ? `, ${g.cores} GPU cores` : ''}</div><div class="graph" id="g-gpu"></div>`
      + (g.shared ? meter('Drawing', g.draw, 100, percent(g.draw)) + meter('Geometry', g.tile, 100, percent(g.tile)) + kv('Memory in use', size(g.mem)) + '<div class="lab">The GPU of a Mac has no memory of its own: it uses the RAM. macOS does not say which app uses the GPU.</div>'
        : meter('Memory', g.mem, g.total, `${size(g.mem)} of ${size(g.total)}`)
        + (have(watt) ? meter('Power', watt, g.watt_max || 0, `${Math.round(watt)}${g.watt_max ? ` of ${Math.round(g.watt_max)}` : ''} W`) : '')
        + (have(g.mhz) ? meter('Clock', g.mhz, g.mhz_max || 0, `${Math.round(g.mhz)}${g.mhz_max ? ` of ${Math.round(g.mhz_max)}` : ''} MHz`) : '')
        + (have(g.fan) ? meter('Fan', g.fan, 100, percent(g.fan)) : '') + (have(temp) ? kv('Temperature', degrees(temp)) : '')
        + (have(g.enc) ? kv('Video: encode, decode', `${percent(g.enc)} &nbsp; ${percent(g.dec || 0)}`) : '')
        + '<div class="lab" style="margin-top:8px">Processes with GPU memory</div>'
        + (users.map(p => `<div class="row">${icon(keysOf(p))}<span class="name">${esc(name(p))}</span>${bar(p.gpu, g.total)}<span class="r">${size(p.gpu)}</span>${acts(p)}</div>${sheet(p)}`).join('') || '<div>None</div>'))]);
  }
  const {places, unused} = now.machine.storage, wrong = places.filter(bad);
  const raw = sum(places, p => p.raw) + sum(unused, d => d.size), usable = sum(places, p => p.used + p.free), used = sum(places, p => p.used);
  const drives = new Set(places.flatMap(p => p.drives.map(x => x.id)).concat(unused.map(x => x.id))).size;
  list.push(['disk', 'Disk', wrong.length && places.length < 2 ? `<span class="flag">⚠ ${esc(wrong[0].name)} ${esc(bad(wrong[0]))}</span>` : `${drives} drive${drives > 1 ? 's' : ''}, ${disk(usable - used)} free`,
    `<div class="legend">${pair('Drives', drives)}${pair('Actual size', disk(raw))}${pair('Usable', disk(usable))}${pair('Free', disk(usable - used))}</div>`
    + places.map(storagePlace).join('')
    + (unused.length ? '<div class="disk"><div>Not in use</div>' + unused.map(driveRow).join('') + '</div>' : '')
    + `<div class="lab" style="margin-top:12px">Read and write, main disk</div><div class="graph" id="g-disk"></div><div class="legend">${pair('Write', speed(d.write), '--c2')}${pair('Read', speed(d.read), '--c1')}</div>`]);
  list.push(['net', 'Network', `↑ ${speed(d.up)} &nbsp;↓ ${speed(d.down)}`,
    `<div class="graph" id="g-net"></div><div class="legend">${pair('Upload', speed(d.up), '--c2')}${pair('Download', speed(d.down), '--c1')}</div>`]);
  const up = d.uptime, days = Math.floor(up / 86400), hours = Math.floor(up % 86400 / 3600);
  const cores = chip ? chip.cores : d.cores, kinds = chip ? chip.kinds : [], load = now.machine.load, n = cores.length;
  const group = (label, list, first) => `<div class="kv lab"><span>${label}</span><span>${percent(sum(list, v => v) / (list.length || 1))}</span></div><div class="cores">${list.map((v, i) => `<i style="height:${v}%" title="Core ${first + i + 1}: ${v}%"></i>`).join('')}</div>`;
  const of = k => cores.filter((_, i) => kinds[i] === k), fast = of('P'), slow = of('E');
  const top = now.procs.filter(p => p.cpu >= 1).sort((a, b) => b.cpu - a.cpu).slice(0, 5);
  list.push(['cpu', 'CPU details', `${n} ${chip && chip.real && chip.real < n ? 'threads' : 'cores'}`,
    (chip ? `<div class="lab">${esc(chip.name)}${chip.real && chip.real < n ? `, ${chip.real} cores, ${n} threads` : ''}</div>` : '')
    + (fast.length && slow.length ? group(`${fast.length} fast cores`, fast, kinds.indexOf('P')) + group(`${slow.length} efficient cores`, slow, kinds.indexOf('E')) : group('Each core', cores, 0))
    + (chip ? meter('Programs', chip.user, 100, percent(chip.user)) + meter('System', chip.system, 100, percent(chip.system)) + (chip.kinds.length ? '' : meter('Waits for the disk', chip.wait, 100, percent(chip.wait)))
      + (chip.mhz ? kv('Fastest core now', (chip.mhz / 1000).toFixed(1) + ' GHz') : '') : '')
    + kv('Load: 1, 5, 15 min', load.map(x => x.toFixed(1)).join(' &nbsp; '))
    + `<div class="lab">${load[0] > n ? `⚠ ${Math.round(load[0])} tasks want to run, for ${n} places: about ${(load[0] / n).toFixed(load[0] / n < 10 ? 1 : 0)} times too many.` : `Load below ${n} is good: each task gets a place at once.`}</div>`
    + (top.length ? '<div class="lab" style="margin-top:8px">Most CPU now (100% is one full core)</div>' + top.map(p => kv(esc(name(p)), percent(p.cpu))).join('') : '')
    + kv('Running for', days ? `${days} day${days > 1 ? 's' : ''} ${hours} h` : `${hours} h`)]);
  if (d.temps.length) list.push(['temp', 'Temperatures', degrees(d.temps[0][1]),
    `<div class="lab">${esc(d.temps[0][0])}</div><div class="graph" id="g-temp"></div>` + d.temps.map(t => kv(esc(t[0]) + (t[1] >= t[2] ? ' <span class="flag">⚠ hot</span>' : ''), degrees(t[1]))).join('')]);
  document.querySelectorAll('#cards .graph').forEach(g => g.plot && g.plot.destroy());
  $('cards').innerHTML = list.map(([id, name, short, html]) => {
    const on = !!state.cards[id];
    return `<div class="card"><button class="head" data-card="${id}" aria-expanded="${on}"><span>${name}</span><span class="lab">${short}</span></button>${on ? `<div class="in">${html}</div>` : ''}</div>`;
  }).join('');
  drawCardCharts();
}

async function loadHistory() {
  seg($('spans'), Object.entries(SPANS), state.span, v => { state.span = v; save(); loadHistory(); });
  const want = state.pc + state.span;
  try {
    const d = await get(`history?pc=${encodeURIComponent(state.pc)}&span=${state.span}`);
    if (want !== state.pc + state.span) return;
    hist = keptHist[want] = d;
  } catch (err) { hist = null; }
  if (!$('body').hidden) drawCharts();
}

const update = () => state.tab === 'jobs' ? loadJobs() : state.tab === 'pc' ? load() : null;
const awake = () => !document.hidden && !parked;
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (now) drawCharts(); });
setInterval(() => { if (awake()) update(); }, 5000);
setInterval(() => { if (awake() && state.tab === 'pc') loadHistory(); }, 60000);
setInterval(() => { if (awake() && state.tab !== 'jobs') loadJobs(); }, 30000);
setInterval(() => { if (awake() && state.tab === 'jobs') tick(); }, 1000);
document.addEventListener('visibilitychange', () => { if (awake()) update(); });
let resizing = 0, wide = innerWidth, rows = innerWidth < 760;
addEventListener('resize', () => {            // also while the size changes, but not at each pixel
  if (innerWidth === wide || resizing) return;
  resizing = setTimeout(() => {
    resizing = 0; wide = innerWidth;
    if (state.tab === 'jobs') drawLines();
    else if (state.tab === 'pc' && now && now.procs) { drawCharts(); if (rows !== wide < 760) { rows = wide < 760; drawList(); } }
  }, 40);
});
$('gear').onclick = () => !big && window.webkit ? tell('window', 'settings') : go(state.tab === 'settings' ? 'pc' : 'settings');
$('grow').onclick = () => tell('window', state.tab);
$('grow').hidden = big || !window.webkit;
document.addEventListener('click', e => { const b = e.target.closest('[data-app-do]'); if (b) tell(b.dataset.appDo); });
if (!window.webkit) document.head.insertAdjacentHTML('beforeend', '<style>[data-app-do]{display:none}</style>');
document.body.classList.toggle('window', big);

// The Hogwatch app calls these (app/Hogwatch.swift).
window.hogwatch = {
  go, computer(i) { const c = (now || {computers: []}).computers[i]; if (c) go('pc', c.name); },
  native(what) { native = what; if (state.tab === 'settings') loadSettings(); },
  show() {
    parked = false;
    update(); if (state.tab === 'pc') loadHistory();
    requestAnimationFrame(() => setTimeout(() => tell('painted')));
  },
  hide() {                                  // the next open starts clean: no old question, no search
    parked = true; ask = null; $('find').value = ''; say(''); document.activeElement?.blur(); scrollTo(0, 0);
    if (now && now.procs && !busy) { drawList(); drawCards(); }
  },
  async warm() {                            // once a minute while the panel is closed
    await load();
    await Promise.all([loadHistory(), loadJobs()]);
    for (const {name} of now ? now.computers : []) {
      if (name === state.pc) continue;
      try {
        kept[name] = await get('now?pc=' + enc(name));
        keptHist[name + state.span] = await get(`history?pc=${enc(name)}&span=${state.span}`);
      } catch {}                            // off: the panel says so after the click
    }
  },
};
