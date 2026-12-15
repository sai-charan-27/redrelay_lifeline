// Runs a service call and maps ApiError -> HTTP status; anything else goes to the error handler.
function send(res, fn, okStatus = 200) {
  try { res.status(okStatus).json(fn()); }
  catch (e) {
    if (e && e.status) return res.status(e.status).json({ error: e.message });
    throw e;
  }
}
module.exports = { send };
