// Shared by the real database module and the tests (which use an in-memory DB).
function initSchema(db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS donors(
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, blood TEXT NOT NULL,
 area TEXT NOT NULL, phone_masked TEXT NOT NULL, available INTEGER NOT NULL DEFAULT 1,
 last_donation TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS requests(
 id INTEGER PRIMARY KEY AUTOINCREMENT, patient TEXT NOT NULL, hospital TEXT NOT NULL,
 area TEXT NOT NULL, blood TEXT NOT NULL, units INTEGER NOT NULL CHECK(units BETWEEN 1 AND 20),
 urgency TEXT NOT NULL, deadline TEXT, verification TEXT NOT NULL, note TEXT,
 status TEXT NOT NULL DEFAULT 'Open', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS responses(
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
 donor_id INTEGER NOT NULL REFERENCES donors(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(request_id,donor_id));
CREATE TABLE IF NOT EXISTS donations(
 id INTEGER PRIMARY KEY AUTOINCREMENT, donor_id INTEGER NOT NULL REFERENCES donors(id),
 donated_on TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS idx_donors_blood_area ON donors(blood,area);
CREATE INDEX IF NOT EXISTS idx_requests_status_created ON requests(status,created_at);
CREATE INDEX IF NOT EXISTS idx_donations_donor ON donations(donor_id);
`);
}
module.exports = { initSchema };
