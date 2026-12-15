/* Fictional demo data only — shared by the server (first run / reset) and the browser's local mode.
   Dates are relative to "now" so the demo always looks alive. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RedRelaySeed = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const pad = (n) => String(n).padStart(2, '0');
  const day = (off) => { const d = new Date(Date.now() + off * 86400000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const when = (h) => { const d = new Date(Date.now() + h * 3600000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

  const donors = [
    ['Aarav Reddy', 'O-', 'Uppal', '9876500011', -140], ['Meera Nair', 'A+', 'Secunderabad', '9876500022', -200],
    ['Karthik Rao', 'B+', 'Kukatpally', '9876500033', -30], ['Sana Fatima', 'O+', 'Charminar', '9876500044', null],
    ['Rohit Sharma', 'AB+', 'Gachibowli', '9876500055', -95], ['Divya Teja', 'A-', 'Madhapur', '9876500066', -120],
    ['Imran Khan', 'B-', 'Mehdipatnam', '9876500077', -400], ['Lakshmi Prasad', 'O+', 'Uppal', '9876500088', -60],
    ['Vikram Singh', 'AB-', 'Ameerpet', '9876500099', -180], ['Nisha Verma', 'A+', 'Uppal', '9876500100', -10],
    ['Faisal Ahmed', 'O-', 'Banjara Hills', '9876500111', -250], ['Priya Menon', 'B+', 'LB Nagar', '9876500122', null]
  ].map(([name, blood, area, phone, off]) => ({ name, blood, area, phone, lastDonation: off === null ? null : day(off) }));

  const requests = [
    { patient: 'Demo Patient A', hospital: 'City Care Hospital', area: 'Uppal', blood: 'O-', units: 3, urgency: 'Critical', deadline: when(5), verification: 'Ward desk 040-5550101', note: 'Scheduled surgery. Fictional demo request.', status: 'Broadcasted', responders: [0] },
    { patient: 'Demo Patient B', hospital: 'Lifeline Medical Centre', area: 'Kukatpally', blood: 'B+', units: 2, urgency: 'High', deadline: when(30), verification: 'Blood bank 040-5550102', note: '', status: 'Open', responders: [] },
    { patient: 'Demo Patient C', hospital: 'Sunrise Hospital', area: 'Secunderabad', blood: 'A+', units: 2, urgency: 'Normal', deadline: when(72), verification: 'Dr. Demo 040-5550103', note: 'Routine transfusion.', status: 'Donors Responded', responders: [1, 9] },
    { patient: 'Demo Patient D', hospital: 'Green Valley Hospital', area: 'Gachibowli', blood: 'AB+', units: 2, urgency: 'High', deadline: when(-20), verification: 'Admin 040-5550104', note: '', status: 'Fulfilled', responders: [4] }
  ];

  // [donor index, days ago (negative)] — matches each donor's lastDonation
  const donations = [[0, -140], [1, -200], [2, -30], [4, -95], [7, -60], [9, -10]].map(([i, off]) => ({ donor: i, date: day(off) }));

  return { donors, requests, donations, day };
});
