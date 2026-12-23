function errorHandler(err, req, res, next) {
  // If headers are already sent, delegate to default Express handler
  if (res.headersSent) {
    return next(err);
  }

  // Malformed JSON body error from express.json()
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' });
  }

  // Known custom status code
  if (err.statusCode) {
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.details && { details: err.details })
    });
  }

  // Prisma error handling
  if (err.code === 'P2002') {
    return res.status(409).json({ error: 'A record with this unique value already exists.' });
  }

  if (err.code === 'P2025') {
    return res.status(404).json({ error: 'Record not found.' });
  }

  if (err.code === 'P2003') {
    return res.status(400).json({ error: 'Foreign key constraint violated.' });
  }

  console.error('Unhandled Server Error:', err);
  return res.status(500).json({
    error: 'Internal Server Error'
  });
}

module.exports = errorHandler;
