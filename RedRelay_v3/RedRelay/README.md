# RedRelay LifeLine v3

A community blood-coordination demo: raise an emergency SOS, see which donors can help, record responses, and follow each request from first call to fulfilled.

> **Prototype only.** Not a clinical or emergency service. Use fictional data. Compatibility and the 90-day donation reminder are educational conveniences; a licensed blood bank or clinician must decide real eligibility.

## What's new in v3
The previous package linked to a `script.js` that did not exist, so the UI did nothing. v3 ships a complete, working front-end.

**Front-end**
- Dashboard with animated metrics, a **quick donor finder**, most-urgent requests, a **demand vs. ready-donors chart**, and a Leaflet map of requests and donors
- **Emergency feed**: search, blood/urgency/status filters, sorting, live deadline countdowns, response progress bars and a 5-step status tracker
- **Find donors** dialog: ranks compatible, available and eligible donors (same area and exact group first) and lets you record a response
- **Share** dialog: ready-to-send message with Copy, WhatsApp and native share
- **Create SOS** with inline validation, urgency selector and a **live match preview**
- **Donors**: register, search, filters (ready / available / resting), availability switch, remove, Bronze/Silver/Gold donation badges
- **Tracker**: record donations, timeline, and a "who's ready next" board using the 90-day interval
- **Admin**: totals, change any request's status, **CSV export** (formula-injection safe), reset demo data
- Dark mode, responsive layout, keyboard-friendly dialogs, hash routes (`#requests`), toasts, reduced-motion support
- **Two modes, chosen automatically**: *Live API* when the Express server is running, otherwise *Local demo* (browser storage), so `public/index.html` also works if you just double-click it

**Back-end**
- Fixed: phone regex used `\\D`, so non-digits were never stripped and masking/validation was wrong
- Fixed: `express.static(__dirname)` exposed `server.js` and the SQLite file. Only `public/` is served now
- Fixed: duplicate-response and closed-request handling, JSON parse errors now return 400
- New endpoints: `DELETE /api/donors/:id`, `POST /api/donors/:id/donations`, `GET /api/donations`, `GET /api/requests/:id/matches`, `GET /api/stats`, `POST /api/demo/reset` (disabled when `NODE_ENV=production`)
- Responses are included on each request; a response moves a request to *Donors Responded*
- Business logic lives in `server/services.js` (route handlers are thin); shared rules in `public/compat.js`; demo data in `public/seed.js` (auto-seeded on first run)

## Run
```
npm install
npm start          # http://localhost:3000
npm test           # 12 tests
```
Node 18+. Open `public/index.html` directly for Local mode with no server.

## API
| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | |
| GET / POST | `/api/donors` | filters `blood`, `area`; POST `{name, blood, area, phone, lastDonation?, available?}` |
| PATCH | `/api/donors/:id/availability` | `{available: bool}` |
| POST | `/api/donors/:id/donations` | `{date: "YYYY-MM-DD"}` |
| DELETE | `/api/donors/:id` | also removes responses/donations |
| GET | `/api/donations` | |
| GET / POST | `/api/requests` | filters `blood`, `status`, `urgency`; POST `{patient, hospital, area, blood, units, urgency, verification, deadline?, note?}` |
| PATCH | `/api/requests/:id/status` | `Open, Broadcasted, Donors Responded, Fulfilled, Closed` |
| GET | `/api/requests/:id/matches` | compatible, available, eligible donors |
| POST | `/api/requests/:id/responses` | `{donorId}` |
| GET | `/api/stats` | |
| POST | `/api/demo/reset` | re-seeds fictional data |

## Layout
```
server.js              Express app
server/db/             SQLite connection + schema
server/services.js     validation + business rules
server/routes/         thin HTTP handlers
public/                index.html, style.css, script.js, compat.js, seed.js
tests/                 compatibility + service tests (node:test)
```

## Limitations
No authentication, role authorization, SMS gateway, hospital verification or production privacy controls. Only the last 4 digits of a phone number are stored. Do not use real patient or donor data.
