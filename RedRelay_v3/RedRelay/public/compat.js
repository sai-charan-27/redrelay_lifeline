/* RedRelay shared logic — used by the Node server, the browser UI and the tests.
   Educational/demo only: real eligibility and compatibility must be confirmed by a blood bank/clinician. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Compat = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
  const URGENCY = ['Critical', 'High', 'Normal'];
  const STATUSES = ['Open', 'Broadcasted', 'Donors Responded', 'Fulfilled', 'Closed'];
  const INTERVAL_DAYS = 90;

  // recipient -> groups that can donate to them
  const DONORS_FOR = {
    'A+': ['A+', 'A-', 'O+', 'O-'], 'A-': ['A-', 'O-'],
    'B+': ['B+', 'B-', 'O+', 'O-'], 'B-': ['B-', 'O-'],
    'AB+': ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
    'AB-': ['A-', 'B-', 'AB-', 'O-'], 'O+': ['O+', 'O-'], 'O-': ['O-']
  };

  const compatibleDonorGroups = (recipient) => (DONORS_FOR[recipient] || []).slice();
  const canDonate = (donor, recipient) => compatibleDonorGroups(recipient).includes(donor);
  const recipientsFor = (donor) => GROUPS.filter((r) => canDonate(donor, r));

  const digits = (p) => String(p == null ? '' : p).replace(/\D/g, '');
  const validPhone = (p) => digits(p).length >= 10 && digits(p).length <= 13;
  const maskPhone = (p) => '******' + digits(p).slice(-4);

  const DAY = 86400000;
  function parseDate(s) {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s));
    if (!m) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return isNaN(d) ? null : d;
  }
  const toISODate = (d) => d.toISOString().slice(0, 10);
  const todayISO = (now = new Date()) => toISODate(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));

  // eligibility based on the 90-day reminder interval (reminder only, not medical advice)
  function eligibility(lastDonation, now = new Date()) {
    const last = parseDate(lastDonation);
    if (!last) return { eligible: true, never: true, daysSince: null, daysLeft: 0, nextDate: null, progress: 1 };
    const today = parseDate(todayISO(now));
    const daysSince = Math.round((today - last) / DAY);
    const daysLeft = Math.max(0, INTERVAL_DAYS - daysSince);
    return {
      eligible: daysLeft === 0, never: false, daysSince, daysLeft,
      nextDate: toISODate(new Date(last.getTime() + INTERVAL_DAYS * DAY)),
      progress: Math.min(1, Math.max(0, daysSince / INTERVAL_DAYS))
    };
  }

  // donors that could be asked to help with a request, best matches first
  function matchDonors(request, donors, now = new Date()) {
    const ok = compatibleDonorGroups(request.blood);
    return donors
      .filter((d) => d.available && ok.includes(d.blood) && eligibility(d.lastDonation, now).eligible)
      .map((d) => {
        const sameArea = String(d.area).trim().toLowerCase() === String(request.area).trim().toLowerCase();
        const exact = d.blood === request.blood;
        return { donor: d, sameArea, exact, score: (sameArea ? 2 : 0) + (exact ? 1 : 0) };
      })
      .sort((a, b) => b.score - a.score || String(a.donor.name).localeCompare(String(b.donor.name)));
  }

  const urgencyRank = (u) => Math.max(0, URGENCY.indexOf(u));
  const nextStatusOnResponse = (s) => (s === 'Open' || s === 'Broadcasted' ? 'Donors Responded' : s);

  return {
    GROUPS, URGENCY, STATUSES, INTERVAL_DAYS, DONORS_FOR,
    compatibleDonorGroups, canDonate, recipientsFor,
    digits, validPhone, maskPhone, parseDate, toISODate, todayISO,
    eligibility, matchDonors, urgencyRank, nextStatusOnResponse
  };
});
