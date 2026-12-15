const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../public/compat');

test('compatibility matrix is complete and self-consistent', () => {
  assert.equal(Object.keys(C.DONORS_FOR).length, 8);
  for (const [recipient, donors] of Object.entries(C.DONORS_FOR)) {
    assert.ok(donors.includes(recipient), `${recipient} can receive own group`);
    donors.forEach((d) => assert.ok(C.GROUPS.includes(d)));
  }
  assert.deepEqual(C.compatibleDonorGroups('O-'), ['O-']);
  assert.equal(C.compatibleDonorGroups('AB+').length, 8);
  assert.ok(C.canDonate('O-', 'AB+'));
  assert.ok(!C.canDonate('A+', 'O+'));
  assert.deepEqual(C.recipientsFor('O-').length, 8);
  assert.deepEqual(C.recipientsFor('AB+'), ['AB+']);
});

test('phone helpers (regression: old regex used \\\\D and never stripped non-digits)', () => {
  assert.equal(C.maskPhone('+91 98765-43210'), '******3210');
  assert.ok(C.validPhone('98765 43210'));
  assert.ok(!C.validPhone('12345'));
  assert.ok(!C.validPhone('abcdefghijkl'));
});

test('90-day eligibility', () => {
  const now = new Date(2026, 11, 6);
  assert.equal(C.eligibility(null, now).eligible, true);
  const e = C.eligibility('2026-10-01', now); // 66 days
  assert.equal(e.eligible, false); assert.equal(e.daysSince, 66); assert.equal(e.daysLeft, 24); assert.equal(e.nextDate, '2026-12-30');
  assert.equal(C.eligibility('2026-09-07', now).eligible, true); // exactly 90 days
  assert.equal(C.eligibility('2026-09-08', now).daysLeft, 1);
});

test('matchDonors filters by compatibility, availability, eligibility and ranks local exact matches first', () => {
  const now = new Date(2026, 11, 6);
  const donors = [
    { id: 1, name: 'B', blood: 'O+', area: 'Uppal', available: true, lastDonation: null },
    { id: 2, name: 'A', blood: 'A+', area: 'Uppal', available: true, lastDonation: '2026-01-01' },
    { id: 3, name: 'C', blood: 'A-', area: 'Other', available: true, lastDonation: null },
    { id: 4, name: 'D', blood: 'A+', area: 'Uppal', available: false, lastDonation: null },
    { id: 5, name: 'E', blood: 'A+', area: 'Uppal', available: true, lastDonation: '2026-12-01' },
    { id: 6, name: 'F', blood: 'B+', area: 'Uppal', available: true, lastDonation: null }
  ];
  const m = C.matchDonors({ blood: 'A+', area: 'uppal' }, donors, now).map((x) => x.donor.id);
  assert.deepEqual(m, [2, 1, 3]);
});
