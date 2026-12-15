const C = require('../public/compat');
const seed = require('../public/seed');

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (m) => new ApiError(400, m);
const missing = (m) => new ApiError(404, m);
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

function createServices(db) {
  const donorById = (id) => db.prepare('SELECT * FROM donors WHERE id=?').get(id);
  const requestById = (id) => db.prepare('SELECT * FROM requests WHERE id=?').get(id);
  const id = (v, what) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw bad(`Invalid ${what} id`); return n; };

  function withResponses(rows) {
    if (!rows.length) return rows;
    const all = db.prepare('SELECT request_id, donor_id FROM responses ORDER BY id').all();
    const map = new Map();
    for (const r of all) { if (!map.has(r.request_id)) map.set(r.request_id, []); map.get(r.request_id).push(r.donor_id); }
    return rows.map((r) => ({ ...r, responses: map.get(r.id) || [] }));
  }

  /* ---------- donors ---------- */
  function listDonors({ blood, area } = {}) {
    let sql = 'SELECT * FROM donors WHERE 1=1'; const args = [];
    if (blood) { sql += ' AND blood=?'; args.push(blood); }
    if (area) { sql += ' AND area LIKE ?'; args.push('%' + area + '%'); }
    return db.prepare(sql + ' ORDER BY created_at DESC, id DESC').all(...args);
  }

  function createDonor(body = {}) {
    const name = clean(body.name, 80), area = clean(body.area, 80);
    if (name.length < 2) throw bad('Please enter the donor name.');
    if (!C.GROUPS.includes(body.blood)) throw bad('Choose a valid blood group.');
    if (!area) throw bad('Please enter a locality.');
    if (!C.validPhone(body.phone)) throw bad('Provide a valid 10-digit phone number.');
    let last = null;
    if (body.lastDonation) {
      const d = C.parseDate(body.lastDonation);
      if (!d) throw bad('Last donation must be a date (YYYY-MM-DD).');
      if (C.toISODate(d) > C.todayISO()) throw bad('Last donation cannot be in the future.');
      last = C.toISODate(d);
    }
    const available = body.available === false ? 0 : 1;
    const info = db.prepare('INSERT INTO donors(name,blood,area,phone_masked,available,last_donation) VALUES(?,?,?,?,?,?)')
      .run(name, body.blood, area, C.maskPhone(body.phone), available, last);
    return donorById(info.lastInsertRowid);
  }

  function setAvailability(donorId, available) {
    if (typeof available !== 'boolean') throw bad('available must be boolean');
    const info = db.prepare('UPDATE donors SET available=? WHERE id=?').run(available ? 1 : 0, id(donorId, 'donor'));
    if (!info.changes) throw missing('Donor not found');
    return { updated: true };
  }

  function deleteDonor(donorId) {
    const n = id(donorId, 'donor');
    db.prepare('DELETE FROM responses WHERE donor_id=?').run(n);
    db.prepare('DELETE FROM donations WHERE donor_id=?').run(n);
    const info = db.prepare('DELETE FROM donors WHERE id=?').run(n);
    if (!info.changes) throw missing('Donor not found');
    return { deleted: true };
  }

  function recordDonation(donorId, date) {
    const n = id(donorId, 'donor');
    if (!donorById(n)) throw missing('Donor not found');
    const d = C.parseDate(date);
    if (!d) throw bad('Donation date must be a valid date (YYYY-MM-DD).');
    const iso = C.toISODate(d);
    if (iso > C.todayISO()) throw bad('Donation date cannot be in the future.');
    const info = db.prepare('INSERT INTO donations(donor_id,donated_on) VALUES(?,?)').run(n, iso);
    db.prepare('UPDATE donors SET last_donation=? WHERE id=? AND (last_donation IS NULL OR last_donation<?)').run(iso, n, iso);
    return { id: info.lastInsertRowid, donor_id: n, donated_on: iso };
  }

  const listDonations = () => db.prepare('SELECT * FROM donations ORDER BY donated_on DESC, id DESC').all();

  /* ---------- requests ---------- */
  function listRequests({ blood, status, urgency } = {}) {
    let sql = 'SELECT * FROM requests WHERE 1=1'; const args = [];
    if (blood) { sql += ' AND blood=?'; args.push(blood); }
    if (status) { sql += ' AND status=?'; args.push(status); }
    if (urgency) { sql += ' AND urgency=?'; args.push(urgency); }
    return withResponses(db.prepare(sql + ' ORDER BY created_at DESC, id DESC LIMIT 250').all(...args));
  }

  function createRequest(x = {}) {
    const patient = clean(x.patient, 80), hospital = clean(x.hospital, 120), area = clean(x.area, 80), verification = clean(x.verification, 160);
    const units = Number(x.units);
    if (!patient || !hospital || !area) throw bad('Patient, hospital and locality are required.');
    if (!C.GROUPS.includes(x.blood)) throw bad('Choose a valid blood group.');
    if (!Number.isInteger(units) || units < 1 || units > 20) throw bad('Units must be between 1 and 20.');
    if (!C.URGENCY.includes(x.urgency)) throw bad('Choose an urgency level.');
    if (!verification) throw bad('A verification contact is required.');
    if (x.deadline && isNaN(new Date(x.deadline))) throw bad('Deadline is not a valid date/time.');
    const info = db.prepare('INSERT INTO requests(patient,hospital,area,blood,units,urgency,deadline,verification,note,status) VALUES(?,?,?,?,?,?,?,?,?,?)')
      .run(patient, hospital, area, x.blood, units, x.urgency, x.deadline || null, verification, clean(x.note, 500), 'Open');
    return withResponses([requestById(info.lastInsertRowid)])[0];
  }

  function setStatus(requestId, status) {
    if (!C.STATUSES.includes(status)) throw bad('Invalid status');
    const info = db.prepare('UPDATE requests SET status=? WHERE id=?').run(status, id(requestId, 'request'));
    if (!info.changes) throw missing('Request not found');
    return { updated: true };
  }

  function addResponse(requestId, donorId) {
    const r = id(requestId, 'request'), d = id(donorId, 'donor');
    const req = requestById(r); if (!req) throw missing('Request not found');
    if (!donorById(d)) throw missing('Donor not found');
    if (['Fulfilled', 'Closed'].includes(req.status)) throw bad('This request is already closed.');
    try {
      const info = db.prepare('INSERT INTO responses(request_id,donor_id) VALUES(?,?)').run(r, d);
      const next = C.nextStatusOnResponse(req.status);
      if (next !== req.status) db.prepare('UPDATE requests SET status=? WHERE id=?').run(next, r);
      return { recorded: true, id: info.lastInsertRowid, status: next };
    } catch (e) {
      if (/UNIQUE/i.test(e.message)) throw bad('This donor has already responded.');
      throw e;
    }
  }

  function matchesFor(requestId) {
    const req = requestById(id(requestId, 'request'));
    if (!req) throw missing('Request not found');
    const donors = db.prepare('SELECT * FROM donors').all()
      .map((d) => ({ ...d, available: !!d.available, lastDonation: d.last_donation }));
    return C.matchDonors({ blood: req.blood, area: req.area }, donors).map((m) => ({
      id: m.donor.id, name: m.donor.name, blood: m.donor.blood, area: m.donor.area,
      phone_masked: m.donor.phone_masked, sameArea: m.sameArea, exact: m.exact
    }));
  }

  /* ---------- stats / demo ---------- */
  function stats() {
    const one = (sql, ...a) => db.prepare(sql).get(...a).n;
    const demand = db.prepare("SELECT blood, SUM(units) AS units FROM requests WHERE status IN ('Open','Broadcasted','Donors Responded') GROUP BY blood").all();
    const supply = db.prepare('SELECT blood, COUNT(*) AS donors FROM donors WHERE available=1 GROUP BY blood').all();
    return {
      donors: one('SELECT COUNT(*) n FROM donors'), availableDonors: one('SELECT COUNT(*) n FROM donors WHERE available=1'),
      openRequests: one("SELECT COUNT(*) n FROM requests WHERE status IN ('Open','Broadcasted','Donors Responded')"),
      criticalRequests: one("SELECT COUNT(*) n FROM requests WHERE urgency='Critical' AND status IN ('Open','Broadcasted','Donors Responded')"),
      fulfilledRequests: one("SELECT COUNT(*) n FROM requests WHERE status='Fulfilled'"),
      responses: one('SELECT COUNT(*) n FROM responses'), donations: one('SELECT COUNT(*) n FROM donations'),
      demand, supply
    };
  }

  function reset() {
    db.exec('DELETE FROM responses; DELETE FROM donations; DELETE FROM requests; DELETE FROM donors; DELETE FROM sqlite_sequence;');
    const ids = seed.donors.map((d) => createDonor({ ...d }).id);
    seed.donations.forEach((x) => recordDonation(ids[x.donor], x.date));
    for (const r of seed.requests) {
      const created = createRequest(r);
      r.responders.forEach((i) => addResponse(created.id, ids[i]));
      setStatus(created.id, r.status);
    }
    return stats();
  }

  const isEmpty = () => db.prepare('SELECT COUNT(*) n FROM donors').get().n === 0 && db.prepare('SELECT COUNT(*) n FROM requests').get().n === 0;

  return { listDonors, createDonor, setAvailability, deleteDonor, recordDonation, listDonations,
    listRequests, createRequest, setStatus, addResponse, matchesFor, stats, reset, isEmpty };
}

module.exports = { createServices, ApiError };
