const VALID_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

function validateIntegerParam(paramName) {
  return (req, res, next) => {
    const rawVal = req.params[paramName];
    const parsed = parseInt(rawVal, 10);
    if (isNaN(parsed) || parsed <= 0 || String(parsed) !== String(rawVal)) {
      return res.status(400).json({
        error: `Invalid route parameter '${paramName}'. Must be a positive integer.`
      });
    }
    req[paramName] = parsed;
    next();
  };
}

function validateBoardCreate(req, res, next) {
  const { name, data } = req.body;

  if (!name || typeof name !== 'string' || name.trim() === '') {
    return res.status(400).json({ error: "Field 'name' is required and must be a non-empty string." });
  }

  if (data !== undefined) {
    if (typeof data === 'string') {
      try {
        JSON.parse(data);
      } catch (err) {
        return res.status(400).json({ error: "Field 'data' must be a valid JSON string if provided as string." });
      }
    } else if (typeof data !== 'object' || data === null) {
      return res.status(400).json({ error: "Field 'data' must be a valid JSON string or object." });
    }
  }

  next();
}

function validateBoardUpdate(req, res, next) {
  const { name, data } = req.body;

  if (name === undefined && data === undefined) {
    return res.status(400).json({ error: "At least one field ('name' or 'data') must be provided for update." });
  }

  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim() === '') {
      return res.status(400).json({ error: "Field 'name' must be a non-empty string." });
    }
  }

  if (data !== undefined) {
    if (typeof data === 'string') {
      try {
        JSON.parse(data);
      } catch (err) {
        return res.status(400).json({ error: "Field 'data' must be a valid JSON string if provided as string." });
      }
    } else if (typeof data !== 'object' || data === null) {
      return res.status(400).json({ error: "Field 'data' must be a valid JSON string or object." });
    }
  }

  next();
}

function validateTaskCreate(req, res, next) {
  const { title, status, priority } = req.body;

  if (!title || typeof title !== 'string' || title.trim() === '') {
    return res.status(400).json({ error: "Field 'title' is required and must be a non-empty string." });
  }

  if (status !== undefined && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({
      error: `Invalid status '${status}'. Must be one of: ${VALID_STATUSES.join(', ')}.`
    });
  }

  if (priority !== undefined && !VALID_PRIORITIES.includes(priority)) {
    return res.status(400).json({
      error: `Invalid priority '${priority}'. Must be one of: ${VALID_PRIORITIES.join(', ')}.`
    });
  }

  next();
}

function validateTaskUpdate(req, res, next) {
  const { title, status, priority } = req.body;

  if (title === undefined && status === undefined && priority === undefined) {
    return res.status(400).json({
      error: "At least one field ('title', 'status', 'priority') must be provided for update."
    });
  }

  if (title !== undefined && (typeof title !== 'string' || title.trim() === '')) {
    return res.status(400).json({ error: "Field 'title' must be a non-empty string." });
  }

  if (status !== undefined && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({
      error: `Invalid status '${status}'. Must be one of: ${VALID_STATUSES.join(', ')}.`
    });
  }

  if (priority !== undefined && !VALID_PRIORITIES.includes(priority)) {
    return res.status(400).json({
      error: `Invalid priority '${priority}'. Must be one of: ${VALID_PRIORITIES.join(', ')}.`
    });
  }

  next();
}

module.exports = {
  validateIntegerParam,
  validateBoardCreate,
  validateBoardUpdate,
  validateTaskCreate,
  validateTaskUpdate
};
