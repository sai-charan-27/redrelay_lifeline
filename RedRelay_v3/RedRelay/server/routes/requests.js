const router = require('express').Router();
const { send } = require('./send');
module.exports = (svc) => {
  router.get('/', (req, res) => send(res, () => svc.listRequests(req.query)));
  router.post('/', (req, res) => send(res, () => svc.createRequest(req.body || {}), 201));
  router.patch('/:id/status', (req, res) => send(res, () => svc.setStatus(req.params.id, (req.body || {}).status)));
  router.get('/:id/matches', (req, res) => send(res, () => svc.matchesFor(req.params.id)));
  router.post('/:id/responses', (req, res) => send(res, () => svc.addResponse(req.params.id, (req.body || {}).donorId), 201));
  return router;
};
