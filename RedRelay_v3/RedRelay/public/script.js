/* RedRelay LifeLine — front-end app.
   Works in two modes: "Live API" (talks to the Express/SQLite server) and "Local" (browser storage),
   chosen automatically at start-up. Demo only: never enter real patient or donor data. */
(() => {
  'use strict';
  const C = window.Compat;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safe = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };

  // Approximate demo coordinates (Hyderabad). Unknown localities get a stable position near the centre.
  const AREAS = { uppal: [17.4058, 78.5591], secunderabad: [17.4399, 78.4983], kukatpally: [17.4948, 78.3996], gachibowli: [17.4401, 78.3489], madhapur: [17.4486, 78.3908], 'lb nagar': [17.3457, 78.5522], dilsukhnagar: [17.3688, 78.5247], ameerpet: [17.4375, 78.4483], 'banjara hills': [17.4126, 78.4482], charminar: [17.3616, 78.4747], mehdipatnam: [17.395, 78.4399], kothapet: [17.368, 78.54], nacharam: [17.4284, 78.5605], habsiguda: [17.417, 78.54], begumpet: [17.444, 78.467] };
  const ACTIVE = ['Open', 'Broadcasted', 'Donors Responded'];
  const FLOW = ['Open', 'Broadcasted', 'Donors Responded', 'Fulfilled', 'Closed'];
  const FLOW_LABEL = ['Open', 'Broadcast', 'Responded', 'Fulfilled', 'Closed'];

  let state = { donors: [], requests: [], donations: [] };
  let mode = 'local';
  let backend;

  /* =====================================================================
     Backends
     ===================================================================== */
  const fail = (m) => { throw new Error(m); };

  // ---- local (browser storage) ----
  const local = (() => {
    const KEY = 'redrelay.v3';
    let db = null;
    const save = () => safe.set(KEY, JSON.stringify(db));
    const clone = () => JSON.parse(JSON.stringify({ donors: db.donors, requests: db.requests, donations: db.donations }));
    const nid = (k) => db.next[k]++;
    function seed() {
      const S = window.RedRelaySeed;
      db = { donors: [], requests: [], donations: [], next: { d: 1, r: 1, n: 1 } };
      S.donors.forEach((d) => db.donors.push({ id: nid('d'), name: d.name, blood: d.blood, area: d.area, phone: C.maskPhone(d.phone), available: true, lastDonation: d.lastDonation }));
      S.donations.forEach((x) => db.donations.push({ id: nid('n'), donorId: db.donors[x.donor].id, date: x.date }));
      S.requests.forEach((r) => db.requests.push({ id: nid('r'), patient: r.patient, hospital: r.hospital, area: r.area, blood: r.blood, units: r.units, urgency: r.urgency, deadline: r.deadline, verification: r.verification, note: r.note, status: r.status, createdAt: new Date().toISOString(), responses: r.responders.map((i) => db.donors[i].id) }));
      save();
    }
    return {
      async load() {
        if (!db) { try { db = JSON.parse(safe.get(KEY)); } catch { db = null; } if (!db || !db.donors) seed(); }
        return clone();
      },
      async addDonor(d) { db.donors.unshift({ id: nid('d'), name: d.name, blood: d.blood, area: d.area, phone: C.maskPhone(d.phone), available: d.available !== false, lastDonation: d.lastDonation || null }); save(); },
      async setAvailable(id, v) { (db.donors.find((d) => d.id === id) || fail('Donor not found')).available = v; save(); },
      async removeDonor(id) { db.donors = db.donors.filter((d) => d.id !== id); db.donations = db.donations.filter((n) => n.donorId !== id); db.requests.forEach((r) => { r.responses = r.responses.filter((x) => x !== id); }); save(); },
      async addRequest(r) { const row = { ...r, id: nid('r'), status: 'Open', createdAt: new Date().toISOString(), responses: [] }; db.requests.unshift(row); save(); return { id: row.id }; },
      async setStatus(id, s) { (db.requests.find((r) => r.id === id) || fail('Request not found')).status = s; save(); },
      async respond(reqId, donorId) {
        const r = db.requests.find((x) => x.id === reqId) || fail('Request not found');
        if (!['Open', 'Broadcasted', 'Donors Responded'].includes(r.status)) fail('This request is already closed.');
        if (r.responses.includes(donorId)) fail('This donor has already responded.');
        r.responses.push(donorId); r.status = C.nextStatusOnResponse(r.status); save();
      },
      async donate(donorId, date) {
        const d = db.donors.find((x) => x.id === donorId) || fail('Donor not found');
        db.donations.unshift({ id: nid('n'), donorId, date });
        if (!d.lastDonation || d.lastDonation < date) d.lastDonation = date; save();
      },
      async reset() { seed(); }
    };
  })();

  // ---- live API ----
  const api = (() => {
    async function call(method, url, body) {
      const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
      let data = null; try { data = await res.json(); } catch { /* empty */ }
      if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
      return data;
    }
    return {
      async load() {
        const [d, r, n] = await Promise.all([call('GET', '/api/donors'), call('GET', '/api/requests'), call('GET', '/api/donations')]);
        return {
          donors: d.map((x) => ({ id: x.id, name: x.name, blood: x.blood, area: x.area, phone: x.phone_masked, available: !!x.available, lastDonation: x.last_donation })),
          requests: r.map((x) => ({ id: x.id, patient: x.patient, hospital: x.hospital, area: x.area, blood: x.blood, units: x.units, urgency: x.urgency, deadline: x.deadline, verification: x.verification, note: x.note, status: x.status, createdAt: x.created_at, responses: x.responses || [] })),
          donations: n.map((x) => ({ id: x.id, donorId: x.donor_id, date: x.donated_on }))
        };
      },
      addDonor: (d) => call('POST', '/api/donors', d),
      setAvailable: (id, v) => call('PATCH', `/api/donors/${id}/availability`, { available: v }),
      removeDonor: (id) => call('DELETE', `/api/donors/${id}`),
      addRequest: (r) => call('POST', '/api/requests', r),
      setStatus: (id, s) => call('PATCH', `/api/requests/${id}/status`, { status: s }),
      respond: (id, donorId) => call('POST', `/api/requests/${id}/responses`, { donorId }),
      donate: (donorId, date) => call('POST', `/api/donors/${donorId}/donations`, { date }),
      reset: () => call('POST', '/api/demo/reset')
    };
  })();

  async function detectBackend() {
    if (!/^https?:$/.test(location.protocol)) return local;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 1500);
      const res = await fetch('/api/health', { signal: ctl.signal }); clearTimeout(t);
      if (res.ok && (await res.json()).ok) { mode = 'api'; return api; }
    } catch { /* no server → local mode */ }
    return local;
  }

  async function refresh() { state = await backend.load(); renderAll(); }

  /* =====================================================================
     Helpers
     ===================================================================== */
  const active = (r) => ACTIVE.includes(r.status);
  const donorById = (id) => state.donors.find((d) => d.id === id);
  const fmtDate = (s) => { const d = C.parseDate(s); return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—'; };
  const fmtDT = (s) => { const d = new Date(s); return isNaN(d) ? '—' : d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
  const initials = (n) => String(n).split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

  function countdown(deadline) {
    const t = new Date(deadline).getTime();
    if (!deadline || isNaN(t)) return { text: 'No deadline', cls: '' };
    const ms = t - Date.now(), abs = Math.abs(ms), m = Math.floor(abs / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
    const span = d >= 1 ? `${d}d ${h % 24}h` : h >= 1 ? `${h}h ${m % 60}m` : `${m}m`;
    if (ms < 0) return { text: `Overdue by ${span}`, cls: 'late' };
    return { text: `${span} left`, cls: ms < 6 * 3600000 ? 'soon' : '' };
  }
  const urgClass = (u) => (u === 'Critical' ? 'crit' : u === 'High' ? 'high' : 'norm');
  const bloodBadge = (g, sm) => `<span class="blood${sm ? ' sm' : ''}" aria-label="Blood group ${esc(g)}"><b>${esc(g)}</b></span>`;
  const empty = (icon, msg) => `<div class="empty"><b>${icon}</b>${msg}</div>`;

  function toast(msg, type = 'ok') {
    const el = document.createElement('div');
    el.className = 'toast' + (type === 'err' ? ' err' : '');
    el.setAttribute('role', type === 'err' ? 'alert' : 'status');
    el.innerHTML = `<span>${type === 'err' ? '⚠️' : '✅'}</span><span>${esc(msg)}</span>`;
    $('#toasts').append(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, type === 'err' ? 5000 : 3200);
  }
  async function run(fn, okMsg) {
    try { await fn(); if (okMsg) toast(okMsg); } catch (e) { toast(e.message || 'Something went wrong', 'err'); }
  }

  function openModal(html) { $('#modalContent').innerHTML = html; const m = $('#modal'); if (!m.open) m.showModal(); }
  function closeModal() { const m = $('#modal'); if (m.open) m.close(); }
  function confirmBox(title, msg, okLabel = 'Confirm') {
    return new Promise((resolve) => {
      openModal(`<h2 id="modalTitle">${esc(title)}</h2><p class="muted">${esc(msg)}</p><div class="row end" style="margin-top:18px"><button class="small" data-c="0" type="button">Cancel</button><button class="primary" data-c="1" type="button">${esc(okLabel)}</button></div>`);
      const m = $('#modal');
      const done = (v) => { m.removeEventListener('click', onClick); m.removeEventListener('close', onClose); resolve(v); };
      const onClick = (e) => { const b = e.target.closest('[data-c]'); if (b) { const v = b.dataset.c === '1'; done(v); closeModal(); } };
      const onClose = () => done(false);
      m.addEventListener('click', onClick); m.addEventListener('close', onClose);
    });
  }

  function animateNumber(el, to) {
    const from = Number(el.dataset.v || 0); el.dataset.v = to;
    if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = to; return; }
    const t0 = performance.now(), dur = 700;
    (function tick(t) { const p = Math.min(1, (t - t0) / dur); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); })(t0);
  }

  function download(name, text) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 500);
  }
  const csvCell = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const toCSV = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

  /* =====================================================================
     Navigation
     ===================================================================== */
  let map = null, mapLayer = null;
  function show(view, { focus = true } = {}) {
    const target = document.getElementById(view); if (!target || !target.classList.contains('view')) view = 'dashboard';
    $$('.view').forEach((s) => s.classList.toggle('hidden', s.id !== view));
    $$('#nav button').forEach((b) => { const on = b.dataset.view === view; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
    if (focus) window.scrollTo({ top: 0, behavior: 'smooth' });
    if (view === 'dashboard') { renderMap(); requestAnimationFrame(renderChart); }
    if (view === 'create') updatePreview();
  }

  /* =====================================================================
     Rendering
     ===================================================================== */
  function renderAll() {
    renderMetrics(); renderFinder(); renderDashRequests(); renderChart(); renderMap();
    renderRequests(); renderDonors(); renderTracker(); renderAdmin(); updatePreview();
    const act = state.requests.filter(active).length;
    $('#navReq').textContent = act; $('#navReq').hidden = !act;
    $('#footCount').textContent = `${state.donors.length} donors · ${state.requests.length} requests`;
    const b = $('#modeBadge');
    b.textContent = mode === 'api' ? '● Live API' : '● Local demo';
    b.classList.toggle('api', mode === 'api'); b.title = mode === 'api' ? 'Data is stored in the SQLite database via the Express API' : 'No server detected: data is stored in this browser only';
  }

  function readyDonors() { return state.donors.filter((d) => d.available && C.eligibility(d.lastDonation).eligible); }

  function renderMetrics() {
    const act = state.requests.filter(active);
    const items = [
      ['Open requests', act.length, ''], ['Critical now', act.filter((r) => r.urgency === 'Critical').length, ''],
      ['Donors available', state.donors.filter((d) => d.available).length, 'info'], ['Ready to donate', readyDonors().length, 'ok'],
      ['Donor responses', act.reduce((n, r) => n + r.responses.length, 0), 'warn'], ['Fulfilled', state.requests.filter((r) => r.status === 'Fulfilled').length, 'ok']
    ];
    const box = $('#metrics');
    if (box.children.length !== items.length) box.innerHTML = items.map(([l, , c], i) => `<div class="metric ${c}"><strong data-v="0" id="m${i}">0</strong><span>${l}</span></div>`).join('');
    items.forEach(([, v], i) => animateNumber($('#m' + i), v));
  }

  /* ---- quick finder ---- */
  let finderGroup = '';
  function renderFinder() {
    const chips = $('#finderChips');
    if (!chips.children.length) chips.innerHTML = C.GROUPS.map((g) => `<button class="chip" type="button" data-finder="${g}" aria-pressed="false">${g}</button>`).join('');
    $$('.chip', chips).forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.finder === finderGroup)));
    const out = $('#finderResult');
    if (!finderGroup) { out.innerHTML = '<p class="muted">Tap a group to see who can help.</p>'; return; }
    const ok = C.compatibleDonorGroups(finderGroup);
    const ready = readyDonors().filter((d) => ok.includes(d.blood));
    out.innerHTML = `<div><b>${esc(finderGroup)}</b> can receive from:</div>
      <div class="pillrow">${ok.map((g) => `<span class="pill ${g === finderGroup ? 'ok' : 'info'}">${g}</span>`).join('')}</div>
      <div><b>${ready.length}</b> ready donor${ready.length === 1 ? '' : 's'} right now${ready.length ? ': ' + ready.slice(0, 3).map((d) => esc(d.name.split(' ')[0]) + ' (' + d.blood + ')').join(', ') + (ready.length > 3 ? '…' : '') : ''}</div>
      <p class="muted" style="margin-top:6px">Demo logic. A blood bank must confirm compatibility.</p>`;
  }

  /* ---- request cards ---- */
  const sortUrgent = (a, b) => C.urgencyRank(a.urgency) - C.urgencyRank(b.urgency) || (new Date(a.deadline) || 9e15) - (new Date(b.deadline) || 9e15);

  function requestCard(r, compact) {
    const cd = countdown(r.deadline), idx = FLOW.indexOf(r.status), done = !active(r);
    const n = r.responses.length, pct = Math.min(100, Math.round((n / r.units) * 100));
    if (compact) {
      return `<article class="req compact u-${esc(r.urgency)}" data-id="${r.id}">${bloodBadge(r.blood)}
        <div><h4>${esc(r.hospital)}</h4><div class="meta"><span>📍 ${esc(r.area)}</span><span>${r.units} unit${r.units > 1 ? 's' : ''}</span><span class="countdown ${cd.cls}" data-deadline="${esc(r.deadline || '')}">⏱ ${cd.text}</span></div></div>
        <button class="small" data-act="matches" data-id="${r.id}">Find donors</button></article>`;
    }
    const next = r.status === 'Open' ? ['Broadcasted', '📢 Broadcast'] : r.status === 'Fulfilled' ? ['Closed', '🗂 Close request'] : active(r) ? ['Fulfilled', '✅ Mark fulfilled'] : null;
    const who = r.responses.map((id) => donorById(id)).filter(Boolean);
    return `<article class="req u-${esc(r.urgency)}${done ? ' done' : ''}" data-id="${r.id}">
      ${bloodBadge(r.blood)}
      <div>
        <div class="row"><h4>${esc(r.hospital)}</h4><span class="pill ${urgClass(r.urgency)}">${esc(r.urgency)}</span><span class="pill ${done ? 'ok' : 'info'}">${esc(r.status)}</span></div>
        <div class="meta"><span>👤 ${esc(r.patient)}</span><span>📍 ${esc(r.area)}</span><span>🩸 ${r.units} unit${r.units > 1 ? 's' : ''} of ${esc(r.blood)}</span>${active(r) ? `<span class="countdown ${cd.cls}" data-deadline="${esc(r.deadline || '')}">⏱ ${cd.text}</span>` : `<span>⏱ by ${fmtDT(r.deadline)}</span>`}</div>
        ${r.note ? `<div class="note">📝 ${esc(r.note)}</div>` : ''}
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${r.units}" aria-valuenow="${n}"><i style="width:${pct}%"></i></div>
        <div class="pl">${n} of ${r.units} donor${r.units > 1 ? 's' : ''} responded${who.length ? ' · ' + who.map((d) => esc(d.name.split(' ')[0])).join(', ') : ''}</div>
        <div class="stepper" aria-label="Status: ${esc(r.status)}">${FLOW.map((_, i) => `<i class="${i <= idx ? 'on' : ''}"></i>`).join('')}</div>
        <div class="stepper-labels">${FLOW_LABEL.map((l) => `<span>${l}</span>`).join('')}</div>
      </div>
      <div class="actions">
        ${active(r) ? `<button class="small" data-act="matches" data-id="${r.id}">👥 Find donors</button>` : ''}
        <button class="small" data-act="share" data-id="${r.id}">📤 Share</button>
        ${next ? `<button class="small ok" data-act="status" data-s="${next[0]}" data-id="${r.id}">${next[1]}</button>` : ''}
        ${active(r) ? `<button class="small" data-act="status" data-s="Closed" data-id="${r.id}">✖ Close</button>` : ''}
        <span class="pl" style="margin-left:auto">Verify: ${esc(r.verification)}</span>
      </div></article>`;
  }

  function renderDashRequests() {
    const list = state.requests.filter(active).sort(sortUrgent).slice(0, 3);
    $('#dashRequests').innerHTML = list.length ? list.map((r) => requestCard(r, true)).join('') : empty('🎉', 'No active requests right now.');
  }

  function renderRequests() {
    const q = $('#requestSearch').value.trim().toLowerCase(), g = $('#requestBlood').value, u = $('#requestUrgency').value, st = $('#requestStatus').value, so = $('#requestSort').value;
    let list = state.requests.filter((r) => (!q || [r.patient, r.hospital, r.area].join(' ').toLowerCase().includes(q)) && (!g || r.blood === g) && (!u || r.urgency === u) && (st !== 'active' || active(r)));
    list.sort(so === 'newest' ? (a, b) => b.id - a.id : so === 'deadline' ? (a, b) => (new Date(a.deadline) || 9e15) - (new Date(b.deadline) || 9e15) : (a, b) => (active(b) - active(a)) || sortUrgent(a, b));
    $('#requestCount').textContent = `${list.length} request${list.length === 1 ? '' : 's'} shown`;
    $('#requestList').innerHTML = list.length ? list.map((r) => requestCard(r)).join('') : empty('🔎', 'No requests match these filters.');
  }

  /* ---- donors ---- */
  const tier = (n) => (n >= 5 ? ['🥇', 'Gold'] : n >= 3 ? ['🥈', 'Silver'] : n >= 1 ? ['🥉', 'Bronze'] : null);
  const donationCount = (id) => state.donations.filter((n) => n.donorId === id).length;

  function renderDonors() {
    const q = $('#donorSearch').value.trim().toLowerCase(), g = $('#donorBlood').value, f = $('#donorFilter').value;
    const list = state.donors.filter((d) => {
      const e = C.eligibility(d.lastDonation);
      return (!q || (d.name + ' ' + d.area).toLowerCase().includes(q)) && (!g || d.blood === g) &&
        (f === '' || (f === 'ready' && d.available && e.eligible) || (f === 'available' && d.available) || (f === 'resting' && !e.eligible));
    });
    $('#donorCount').textContent = `${list.length} of ${state.donors.length} donors shown`;
    $('#donorList').innerHTML = list.length ? list.map((d, i) => {
      const e = C.eligibility(d.lastDonation), t = tier(donationCount(d.id));
      const pill = !d.available ? '<span class="pill">Unavailable</span>' : e.eligible ? '<span class="pill ok">✔ Ready to donate</span>' : `<span class="pill warn">⏳ Ready in ${e.daysLeft}d</span>`;
      return `<div class="donor" style="animation-delay:${Math.min(i, 12) * 30}ms"><div class="top">${bloodBadge(d.blood)}<div><h4>${esc(d.name)} ${t ? `<span class="badge" title="${t[1]} donor">${t[0]}</span>` : ''}</h4><div class="meta">📍 ${esc(d.area)}<br>📞 ${esc(d.phone)}</div></div></div>
        <div class="meta">Last donation: ${d.lastDonation ? fmtDate(d.lastDonation) : 'never recorded'}</div>
        <div class="foot">${pill}<label class="row" style="gap:8px;font-size:.8rem;font-weight:600">Available<span class="switch"><input type="checkbox" data-act="toggle" data-id="${d.id}" ${d.available ? 'checked' : ''} aria-label="Available to donate: ${esc(d.name)}"><span></span></span></label></div>
        <div class="row"><button class="small ok" data-act="donate" data-id="${d.id}">🩸 Record donation</button><button class="small" data-act="remove" data-id="${d.id}">🗑 Remove</button></div></div>`;
    }).join('') : empty('🩸', state.donors.length ? 'No donors match these filters.' : 'No donors yet. Register the first volunteer!');
    $('#areas').innerHTML = Object.keys(AREAS).map((a) => `<option value="${a.replace(/\b\w/g, (c) => c.toUpperCase())}">`).join('');
  }

  /* ---- tracker ---- */
  function renderTracker() {
    const sel = $('#donationDonor'), keep = sel.value;
    sel.innerHTML = '<option value="">Select donor</option>' + state.donors.map((d) => `<option value="${d.id}">${esc(d.name)} (${esc(d.blood)})</option>`).join('');
    sel.value = keep;
    $('#donationForm [name=date]').max = C.todayISO();
    const recent = state.donations.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id)).slice(0, 8);
    $('#donationList').innerHTML = recent.length ? recent.map((n) => { const d = donorById(n.donorId); return d ? `<div class="tl">${bloodBadge(d.blood, true)}<span><b>${esc(d.name)}</b> donated</span><time>${fmtDate(n.date)}</time></div>` : ''; }).join('') : empty('📅', 'No donations recorded yet.');
    const rows = state.donors.map((d) => ({ d, e: C.eligibility(d.lastDonation) })).sort((a, b) => a.e.daysLeft - b.e.daysLeft || a.d.name.localeCompare(b.d.name));
    $('#readiness').innerHTML = rows.length ? rows.map(({ d, e }) => `<div class="rd"><div class="top"><span class="row" style="gap:8px">${bloodBadge(d.blood, true)}<b>${esc(d.name)}</b></span>${e.eligible ? '<span class="pill ok">Ready now</span>' : `<span class="pill warn">${e.daysLeft}d to go</span>`}</div>
      <div class="progress"><i style="width:${Math.round(e.progress * 100)}%"></i></div><div class="pl">${e.never ? 'No donation recorded' : e.eligible ? `Last donated ${e.daysSince} days ago` : `Next eligible ${fmtDate(e.nextDate)}`}</div></div>`).join('') : empty('🩸', 'Register donors to track them.');
  }

  /* ---- admin ---- */
  function renderAdmin() {
    const act = state.requests.filter(active);
    const items = [['Donors', state.donors.length], ['Requests', state.requests.length], ['Active', act.length], ['Responses', state.requests.reduce((n, r) => n + r.responses.length, 0)], ['Donations', state.donations.length]];
    $('#adminStats').innerHTML = items.map(([l, v]) => `<div class="metric"><strong>${v}</strong><span>${l}</span></div>`).join('');
    $('#adminTable tbody').innerHTML = state.requests.map((r) => `<tr><td>${r.id}</td><td>${esc(r.patient)}</td><td>${esc(r.hospital)}</td><td>${esc(r.blood)}</td><td>${r.units}</td><td><span class="pill ${urgClass(r.urgency)}">${esc(r.urgency)}</span></td><td>${r.responses.length}</td>
      <td><select data-act="adminStatus" data-id="${r.id}" aria-label="Status for request ${r.id}">${C.STATUSES.map((s) => `<option${s === r.status ? ' selected' : ''}>${s}</option>`).join('')}</select></td><td></td></tr>`).join('') || '<tr><td colspan="9">No requests.</td></tr>';
  }

  /* ---- demand vs supply chart ---- */
  function renderChart() {
    const demand = {}, supply = {};
    state.requests.filter(active).forEach((r) => { demand[r.blood] = (demand[r.blood] || 0) + Math.max(0, r.units - r.responses.length); });
    readyDonors().forEach((d) => { supply[d.blood] = (supply[d.blood] || 0) + 1; });
    const max = Math.max(1, ...C.GROUPS.map((g) => Math.max(demand[g] || 0, supply[g] || 0)));
    const box = $('#chart');
    box.innerHTML = C.GROUPS.map((g) => `<div class="bar"><b>${g}</b><div class="tracks"><div class="t d"><i data-w="${((demand[g] || 0) / max) * 100}"></i></div><div class="t s"><i data-w="${((supply[g] || 0) / max) * 100}"></i></div></div><div class="vals"><span style="color:var(--red)">Still needed: ${demand[g] || 0}</span><span style="color:var(--ok)">Ready donors: ${supply[g] || 0}</span></div></div>`).join('');
    requestAnimationFrame(() => requestAnimationFrame(() => $$('i[data-w]', box).forEach((i) => { i.style.width = i.dataset.w + '%'; })));
  }

  /* ---- map ---- */
  function coords(area, id, kind) {
    const base = AREAS[String(area).trim().toLowerCase()];
    let h = 0; for (const ch of String(area) + kind + id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const j = (n) => ((h >> n) % 100) / 100 - 0.5;
    if (base) return [base[0] + j(3) * 0.012, base[1] + j(9) * 0.012];
    return [17.385 + j(3) * 0.1, 78.4867 + j(9) * 0.1];
  }
  function renderMap() {
    const el = $('#map');
    if (typeof L === 'undefined') { el.textContent = 'Map tiles unavailable offline. Everything else still works.'; return; }
    if ($('#dashboard').classList.contains('hidden')) return;
    if (!map) {
      el.textContent = ''; map = L.map(el, { scrollWheelZoom: false }).setView([17.4, 78.48], 11);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' }).addTo(map);
      mapLayer = L.layerGroup().addTo(map);
    }
    mapLayer.clearLayers();
    const icon = (c) => L.divIcon({ className: '', html: `<div class="pin ${c}"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
    state.donors.filter((d) => d.available).forEach((d) => L.marker(coords(d.area, d.id, 'd'), { icon: icon('g') }).bindTooltip(`${d.name} · ${d.blood}`).addTo(mapLayer));
    state.requests.filter(active).forEach((r) => L.marker(coords(r.area, r.id, 'r'), { icon: icon('r'), zIndexOffset: 500 }).bindTooltip(`🚨 ${r.hospital} · ${r.blood} · ${r.units}u`).addTo(mapLayer));
    setTimeout(() => map.invalidateSize(), 60);
  }

  /* =====================================================================
     Dialogs: matches, share
     ===================================================================== */
  function openMatches(id) {
    const r = state.requests.find((x) => x.id === id); if (!r) return;
    const ms = C.matchDonors(r, state.donors);
    const rows = ms.map((m) => { const done = r.responses.includes(m.donor.id);
      return `<div class="match">${bloodBadge(m.donor.blood, true)}<div class="grow"><b>${esc(m.donor.name)}</b><small>📍 ${esc(m.donor.area)} · 📞 ${esc(m.donor.phone)}</small></div>
      ${m.sameArea ? '<span class="pill ok">Same area</span>' : ''}${m.exact ? '<span class="pill info">Exact</span>' : ''}
      <button class="small ok" data-act="respond" data-id="${r.id}" data-donor="${m.donor.id}" ${done || !active(r) ? 'disabled' : ''}>${done ? '✔ Responded' : 'Mark responded'}</button></div>`; }).join('');
    openModal(`<h2 id="modalTitle">Donors for ${esc(r.hospital)}</h2>
      <p class="muted">${r.units} unit${r.units > 1 ? 's' : ''} of <b>${esc(r.blood)}</b> needed · accepts ${C.compatibleDonorGroups(r.blood).join(', ')} · ${r.responses.length} responded</p>
      <div class="matchlist">${rows || empty('😕', 'No available, eligible donors match yet. Register more volunteers or widen the search.')}</div>
      <p class="muted" style="margin-top:14px">Demo only: “Mark responded” simulates a donor accepting. A blood bank must confirm compatibility and eligibility.</p>`);
  }

  const shareText = (r) => `🚨 BLOOD NEEDED (${r.urgency.toUpperCase()}) — DEMO\n\nBlood group: ${r.blood}\nUnits: ${r.units}\nHospital: ${r.hospital}, ${r.area}\nNeeded by: ${fmtDT(r.deadline)}\nVerify with: ${r.verification}\n${r.note ? `Note: ${r.note}\n` : ''}\nIf you are healthy and eligible, please respond. Eligibility is decided by the blood bank/clinician.\n— RedRelay LifeLine (prototype, fictional data)`;
  function openShare(id) {
    const r = state.requests.find((x) => x.id === id); if (!r) return;
    const t = shareText(r);
    openModal(`<h2 id="modalTitle">Share this request</h2><p class="muted">Copy the message or send it to a group.</p><textarea class="share" id="shareText" readonly>${esc(t)}</textarea>
      <div class="row" style="margin-top:14px"><button class="primary" id="copyShare" type="button">📋 Copy message</button><a class="small" style="padding:9px 14px;border-radius:9px;background:var(--ok-bg);color:var(--ok);font-weight:700;text-decoration:none" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t)}">WhatsApp</a>${navigator.share ? '<button class="small" id="nativeShare" type="button">Share…</button>' : ''}</div>`);
    $('#copyShare').onclick = async () => { try { await navigator.clipboard.writeText(t); } catch { $('#shareText').select(); document.execCommand('copy'); } toast('Message copied'); };
    const ns = $('#nativeShare'); if (ns) ns.onclick = () => navigator.share({ text: t }).catch(() => {});
  }

  /* =====================================================================
     Forms
     ===================================================================== */
  function fieldErr(input, msg) {
    const out = input.closest('label') && $('.err', input.closest('label'));
    input.classList.toggle('bad', !!msg); input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (out) out.textContent = msg || '';
  }
  function validate(form, rules) {
    let first = null, ok = true;
    for (const [name, fn] of Object.entries(rules)) {
      const input = form.elements[name]; const msg = fn(input.value.trim(), input);
      fieldErr(input, msg); if (msg) { ok = false; first = first || input; }
    }
    if (first) first.focus();
    return ok;
  }
  const clearErrs = (form) => $$('.bad', form).forEach((i) => fieldErr(i, ''));
  const req = (label) => (v) => (v ? '' : `${label} is required.`);

  function fillGroupSelects() {
    $$('select[name=blood]').forEach((s) => { s.innerHTML = '<option value="">Select</option>' + C.GROUPS.map((g) => `<option>${g}</option>`).join(''); });
    ['requestBlood', 'donorBlood'].forEach((id) => { $('#' + id).insertAdjacentHTML('beforeend', C.GROUPS.map((g) => `<option>${g}</option>`).join('')); });
  }

  function onDonorSubmit(e) {
    e.preventDefault(); const f = e.target;
    const ok = validate(f, {
      name: (v) => (v.length < 2 ? 'Enter the donor’s full name.' : ''), blood: req('Blood group'), area: req('Locality'),
      phone: (v) => (C.validPhone(v) ? '' : 'Enter a valid 10-digit phone number.'),
      lastDonation: (v) => (v && v > C.todayISO() ? 'Date cannot be in the future.' : '')
    });
    if (!ok) return;
    const d = { name: f.name.value.trim(), blood: f.blood.value, area: f.area.value.trim(), phone: f.phone.value, lastDonation: f.lastDonation.value || null, available: f.available.value === 'true' };
    run(async () => { await backend.addDonor(d); f.reset(); clearErrs(f); $('#donorFormPanel').hidden = true; await refresh(); }, `${d.name} registered as a donor`);
  }

  function onSosSubmit(e) {
    e.preventDefault(); const f = e.target;
    const ok = validate(f, {
      patient: req('Patient name'), hospital: req('Hospital'), area: req('Locality'), blood: req('Blood group'),
      units: (v) => (Number.isInteger(+v) && +v >= 1 && +v <= 20 ? '' : 'Units must be 1 to 20.'),
      deadline: (v) => (!v ? 'Choose when blood is needed.' : ''), verification: req('A verification contact')
    });
    if (!ok) return;
    const data = { patient: f.patient.value.trim(), hospital: f.hospital.value.trim(), area: f.area.value.trim(), blood: f.blood.value, units: +f.units.value, urgency: f.urgency.value, deadline: f.deadline.value, verification: f.verification.value.trim(), note: f.note.value.trim() };
    run(async () => {
      const { id } = await backend.addRequest(data);
      await backend.setStatus(id, 'Broadcasted');
      f.reset(); clearErrs(f); setDefaultDeadline(); await refresh();
      const r = state.requests.find((x) => x.id === id), n = C.matchDonors(r, state.donors).length;
      openModal(`<h2 id="modalTitle">🚨 SOS broadcast</h2><p>Request for <b>${r.units} unit${r.units > 1 ? 's' : ''} of ${esc(r.blood)}</b> at <b>${esc(r.hospital)}</b> is live.</p>
        <div class="metrics mini" style="margin-top:12px"><div class="metric ok"><strong>${n}</strong><span>matching donors</span></div><div class="metric"><strong>${r.responses.length}</strong><span>responses so far</span></div></div>
        <div class="row" style="margin-top:14px"><button class="primary" data-act="matches" data-id="${r.id}">👥 View matching donors</button><button class="small" data-act="share" data-id="${r.id}">📤 Share message</button><button class="small" data-view="requests">Go to feed</button></div>`);
    }, 'SOS created and broadcast');
  }

  function setDefaultDeadline() {
    const d = new Date(Date.now() + 6 * 3600000), p = (n) => String(n).padStart(2, '0');
    $('#sosForm [name=deadline]').value = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function updatePreview() {
    const f = $('#sosForm'), box = $('#sosPreview'); if (!f) return;
    const blood = f.blood.value, area = f.area.value.trim();
    if (!blood) { box.innerHTML = '<p class="muted">Choose a blood group to see which donors can help.</p>'; return; }
    const ms = C.matchDonors({ blood, area }, state.donors), near = ms.filter((m) => m.sameArea).length;
    box.innerHTML = `<p class="muted">${esc(blood)} can receive from</p><div class="pillrow" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 12px">${C.compatibleDonorGroups(blood).map((g) => `<span class="pill ${g === blood ? 'ok' : 'info'}">${g}</span>`).join('')}</div>
      <div class="metrics mini" style="margin:0 0 10px"><div class="metric ok"><strong>${ms.length}</strong><span>ready donors</span></div><div class="metric info"><strong>${near}</strong><span>in ${esc(area || 'same area')}</span></div></div>
      <div class="matchlist">${ms.slice(0, 5).map((m) => `<div class="match">${bloodBadge(m.donor.blood, true)}<div class="grow"><b>${esc(m.donor.name)}</b><small>📍 ${esc(m.donor.area)}</small></div>${m.sameArea ? '<span class="pill ok">Nearby</span>' : ''}</div>`).join('') || empty('😕', 'No ready donors yet for this group.')}</div>`;
  }

  function onDonationSubmit(e) {
    e.preventDefault(); const f = e.target;
    const ok = validate(f, { donor: req('Choose a donor'), date: (v) => (!v ? 'Choose the donation date.' : v > C.todayISO() ? 'Date cannot be in the future.' : '') });
    if (!ok) return;
    const id = +f.donor.value, date = f.date.value, d = donorById(id);
    run(async () => { await backend.donate(id, date); f.date.value = ''; await refresh(); }, `Donation recorded for ${d ? d.name : 'donor'}. Next eligible ${fmtDate(C.eligibility(date).nextDate)}`);
  }

  /* =====================================================================
     Events
     ===================================================================== */
  document.addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (v) { closeModal(); show(v.dataset.view); if (v.hasAttribute('data-open-form')) openDonorForm(); return; }
    const fch = e.target.closest('[data-finder]');
    if (fch) { finderGroup = finderGroup === fch.dataset.finder ? '' : fch.dataset.finder; renderFinder(); return; }
    const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT' || b.type === 'checkbox') return;
    const id = +b.dataset.id;
    switch (b.dataset.act) {
      case 'matches': openMatches(id); break;
      case 'share': openShare(id); break;
      case 'status': run(async () => { await backend.setStatus(id, b.dataset.s); await refresh(); }, `Status updated to ${b.dataset.s}`); break;
      case 'respond': run(async () => { await backend.respond(id, +b.dataset.donor); await refresh(); openMatches(id); }, 'Response recorded'); break;
      case 'donate': show('tracker'); $('#donationDonor').value = String(id); $('#donationForm [name=date]').value = C.todayISO(); $('#donationForm [name=date]').focus({ preventScroll: true }); break;
      case 'remove': { const d = donorById(id); confirmBox('Remove donor?', `${d ? d.name : 'This donor'} and their responses and donation history will be deleted.`, 'Remove').then((ok) => ok && run(async () => { await backend.removeDonor(id); await refresh(); }, 'Donor removed')); break; }
    }
  });
  document.addEventListener('change', (e) => {
    const t = e.target, act = t.dataset && t.dataset.act;
    if (act === 'toggle') run(async () => { await backend.setAvailable(+t.dataset.id, t.checked); await refresh(); }, t.checked ? 'Marked available' : 'Marked unavailable');
    if (act === 'adminStatus') run(async () => { await backend.setStatus(+t.dataset.id, t.value); await refresh(); }, `Status set to ${t.value}`);
  });

  function openDonorForm() { const p = $('#donorFormPanel'); p.hidden = false; $('#donorForm [name=lastDonation]').max = C.todayISO(); setTimeout(() => { p.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('#donorForm [name=name]').focus({ preventScroll: true }); }, 50); }

  function wire() {
    $('#closeModal').onclick = closeModal;
    $('#modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) closeModal(); });
    $('#showDonorForm').onclick = openDonorForm;
    $('#closeDonorForm').onclick = () => { $('#donorFormPanel').hidden = true; };
    $('#donorForm').addEventListener('submit', onDonorSubmit);
    $('#sosForm').addEventListener('submit', onSosSubmit);
    $('#donationForm').addEventListener('submit', onDonationSubmit);
    ['input', 'change'].forEach((ev) => $('#sosForm').addEventListener(ev, updatePreview));
    ['requestSearch', 'requestBlood', 'requestUrgency', 'requestStatus', 'requestSort'].forEach((id) => $('#' + id).addEventListener('input', renderRequests));
    ['donorSearch', 'donorBlood', 'donorFilter'].forEach((id) => $('#' + id).addEventListener('input', renderDonors));
    $$('form').forEach((f) => f.addEventListener('input', (e) => { if (e.target.classList.contains('bad')) fieldErr(e.target, ''); }));
    $('#fillDemo').onclick = () => {
      const f = $('#sosForm'); Object.entries({ patient: 'Demo Patient E', hospital: 'City Care Hospital', area: 'Uppal', blood: 'A+', units: 2, verification: 'Ward desk 040-5550199', note: 'Fictional sample request.' }).forEach(([k, v]) => { f[k].value = v; });
      f.urgency.value = 'High'; clearErrs(f); updatePreview(); toast('Sample data filled in');
    };
    $('#exportDonors').onclick = () => download('redrelay-donors.csv', toCSV([['ID', 'Name', 'Blood', 'Locality', 'Phone (masked)', 'Available', 'Last donation']].concat(state.donors.map((d) => [d.id, d.name, d.blood, d.area, d.phone, d.available ? 'yes' : 'no', d.lastDonation || '']))));
    $('#exportRequests').onclick = () => download('redrelay-requests.csv', toCSV([['ID', 'Patient', 'Hospital', 'Locality', 'Blood', 'Units', 'Urgency', 'Deadline', 'Status', 'Responses']].concat(state.requests.map((r) => [r.id, r.patient, r.hospital, r.area, r.blood, r.units, r.urgency, r.deadline || '', r.status, r.responses.length]))));
    $('#resetDemo').onclick = () => confirmBox('Reset demo data?', 'All donors, requests and donations will be replaced with the fictional sample data.', 'Reset').then((ok) => ok && run(async () => { await backend.reset(); finderGroup = ''; await refresh(); }, 'Demo data reset'));
    $('#themeBtn').onclick = () => { const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = next; safe.set('rr-theme', next); };
    window.addEventListener('hashchange', () => show(location.hash.slice(1), { focus: false }));
    setInterval(() => $$('.countdown[data-deadline]').forEach((el) => { const c = countdown(el.dataset.deadline); el.textContent = '⏱ ' + c.text; el.className = 'countdown ' + c.cls; }), 30000);
  }

  /* =====================================================================
     Start
     ===================================================================== */
  async function init() {
    document.documentElement.dataset.theme = safe.get('rr-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    fillGroupSelects(); setDefaultDeadline(); wire();
    backend = await detectBackend();
    try { await refresh(); } catch (e) { toast('Could not load data: ' + e.message, 'err'); }
    show(location.hash.slice(1) || 'dashboard', { focus: false });
  }
  init();
})();
