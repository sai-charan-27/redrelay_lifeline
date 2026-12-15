const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
const db = require('./server/db/database');
const { createServices } = require('./server/services');

const svc = createServices(db);
if (svc.isEmpty()) svc.reset(); // first run: fill with fictional demo data

const app = express();
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '32kb' }));

app.use('/api/donors', require('./server/routes/donors')(svc));
app.use('/api/requests', require('./server/routes/requests')(svc));
app.get('/api/donations', (req, res) => res.json(svc.listDonations()));
app.get('/api/stats', (req, res) => res.json(svc.stats()));
app.post('/api/demo/reset', (req, res) => {
  if (process.env.NODE_ENV === 'production') return res.status(403).json({ error: 'Disabled in production' });
  res.json(svc.reset());
});
app.get('/api/health', (req, res) => res.json({ ok: true, service: 'RedRelay API', database: 'SQLite' }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Route not found' }));

// Only the public/ folder is served — never the database or server source.
app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  console.error(err.message);
  res.status(500).json({ error: 'Internal server error' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`RedRelay running at http://localhost:${port}`));
