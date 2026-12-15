const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const { initSchema } = require('./schema');

const dir = process.env.REDRELAY_DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(dir, { recursive: true });
const db = new Database(path.join(dir, 'redrelay.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
initSchema(db);
module.exports = db;
