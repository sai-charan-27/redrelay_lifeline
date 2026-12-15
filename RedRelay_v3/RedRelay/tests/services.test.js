const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { initSchema } = require('../server/db/schema');
const { createServices } = require('../server/services');

function fresh() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  initSchema(db);
  return createServices(db);
}
const throwsStatus = (fn, status) => assert.throws(fn, (e) => e.status === status);
const donor = (o = {}) => ({ name: 'Test Donor', blood: 'O+', area: 'Uppal', phone: '9876543210', ...o });
const request = (o = {}) => ({ patient: 'P', hospital: 'H', area: 'Uppal', blood: 'A+', units: 2, urgency: 'High', verification: 'x', ...o });

test('createDonor validates input and masks the phone number', () => {
  const s = fresh();
  const d = s.createDonor(donor({ phone: '+91 98765-43210' }));
  assert.equal(d.phone_masked, '******3210');
  assert.equal(d.available, 1);
  throwsStatus(() => s.createDonor(donor({ name: '' })), 400);
  throwsStatus(() => s.createDonor(donor({ blood: 'Z+' })), 400);
  throwsStatus(() => s.createDonor(donor({ phone: '123' })), 400);
  throwsStatus(() => s.createDonor(donor({ lastDonation: '2999-01-01' })), 400);
  throwsStatus(() => s.createDonor(donor({ lastDonation: 'nope' })), 400);
});

test('availability toggle, filters and 404s', () => {
  const s = fresh();
  const a = s.createDonor(donor()); s.createDonor(donor({ blood: 'A+', area: 'Kukatpally' }));
  assert.equal(s.listDonors({ blood: 'A+' }).length, 1);
  assert.equal(s.listDonors({ area: 'kuk' }).length, 1);
  s.setAvailability(a.id, false);
  assert.equal(s.listDonors().find((d) => d.id === a.id).available, 0);
  throwsStatus(() => s.setAvailability(a.id, 'yes'), 400);
  throwsStatus(() => s.setAvailability(999, true), 404);
  throwsStatus(() => s.setAvailability('abc', true), 400);
});

test('createRequest validation', () => {
  const s = fresh();
  assert.equal(s.createRequest(request()).status, 'Open');
  assert.deepEqual(s.createRequest(request()).responses, []);
  throwsStatus(() => s.createRequest(request({ units: 0 })), 400);
  throwsStatus(() => s.createRequest(request({ units: 21 })), 400);
  throwsStatus(() => s.createRequest(request({ units: 1.5 })), 400);
  throwsStatus(() => s.createRequest(request({ urgency: 'Whenever' })), 400);
  throwsStatus(() => s.createRequest(request({ verification: ' ' })), 400);
  throwsStatus(() => s.createRequest(request({ deadline: 'garbage' })), 400);
});

test('responses: advance status, reject duplicates, unknown ids and closed requests', () => {
  const s = fresh();
  const d = s.createDonor(donor()); const r = s.createRequest(request());
  assert.equal(s.addResponse(r.id, d.id).status, 'Donors Responded');
  assert.deepEqual(s.listRequests()[0].responses, [d.id]);
  throwsStatus(() => s.addResponse(r.id, d.id), 400);
  throwsStatus(() => s.addResponse(999, d.id), 404);
  throwsStatus(() => s.addResponse(r.id, 999), 404);
  s.setStatus(r.id, 'Closed');
  const d2 = s.createDonor(donor());
  throwsStatus(() => s.addResponse(r.id, d2.id), 400);
  throwsStatus(() => s.setStatus(r.id, 'Nope'), 400);
});

test('recordDonation updates last donation (never backwards) and rejects bad dates', () => {
  const s = fresh();
  const d = s.createDonor(donor());
  s.recordDonation(d.id, '2026-01-10');
  s.recordDonation(d.id, '2025-06-01');
  assert.equal(s.listDonors()[0].last_donation, '2026-01-10');
  assert.equal(s.listDonations().length, 2);
  throwsStatus(() => s.recordDonation(d.id, '2999-01-01'), 400);
  throwsStatus(() => s.recordDonation(d.id, 'x'), 400);
  throwsStatus(() => s.recordDonation(999, '2026-01-01'), 404);
});

test('matchesFor only returns compatible, available, eligible donors', () => {
  const s = fresh();
  s.createDonor(donor({ blood: 'O-' }));
  s.createDonor(donor({ blood: 'B+' }));
  s.createDonor(donor({ blood: 'A+', available: false }));
  const recent = s.createDonor(donor({ blood: 'A+', name: 'Recent' }));
  s.recordDonation(recent.id, new Date().toISOString().slice(0, 10));
  const r = s.createRequest(request({ blood: 'A+' }));
  assert.deepEqual(s.matchesFor(r.id).map((m) => m.blood), ['O-']);
  throwsStatus(() => s.matchesFor(999), 404);
});

test('deleteDonor also removes responses and donations', () => {
  const s = fresh();
  const d = s.createDonor(donor()); const r = s.createRequest(request());
  s.addResponse(r.id, d.id); s.recordDonation(d.id, '2026-01-01');
  s.deleteDonor(d.id);
  assert.equal(s.listDonors().length, 0);
  assert.deepEqual(s.listRequests()[0].responses, []);
  assert.equal(s.listDonations().length, 0);
  throwsStatus(() => s.deleteDonor(d.id), 404);
});

test('reset seeds demo data and stats add up', () => {
  const s = fresh();
  assert.ok(s.isEmpty());
  const st = s.reset();
  assert.equal(st.donors, 12); assert.equal(st.openRequests, 3); assert.equal(st.criticalRequests, 1);
  assert.equal(st.fulfilledRequests, 1); assert.equal(st.responses, 4); assert.equal(st.donations, 6);
  assert.ok(!s.isEmpty());
  assert.equal(s.reset().donors, 12); // idempotent
});
