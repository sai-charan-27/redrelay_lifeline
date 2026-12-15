const router = require('express').Router();
const { send } = require('./send');
module.exports = (svc) => {
  router.get('/', (req, res) => send(res, () => svc.listDonors(req.query)));
  router.post('/', (req, res) => send(res, () => svc.createDonor(req.body || {}), 201));
  router.patch('/:id/availability', (req, res) => send(res, () => svc.setAvailability(req.params.id, (req.body || {}).available)));
  router.post('/:id/donations', (req, res) => send(res, () => svc.recordDonation(req.params.id, (req.body || {}).date), 201));
  router.delete('/:id', (req, res) => send(res, () => svc.deleteDonor(req.params.id)));
  return router;
};
