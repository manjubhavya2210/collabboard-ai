const VALID_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];
const VALID_ROLES = ['OWNER', 'EDITOR', 'VIEWER'];
const VALID_SHARE_ROLES = ['EDITOR', 'VIEWER'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

function validateRegister(req, res, next) {
  const { name, email, password } = req.body;

  if (!name || typeof name !== 'string' || name.trim() === '' || name.trim().length > 100) {
    return res.status(400).json({ error: "Field 'name' is required and must be between 1 and 100 characters." });
  }

  if (!email || typeof email !== 'string' || email.trim().length > 254 || !EMAIL_REGEX.test(email.trim())) {
    return res.status(400).json({ error: "Field 'email' is required and must be a valid email address." });
  }

  if (!password || typeof password !== 'string' || password.length < 6 || password.length > 128) {
    return res.status(400).json({ error: "Field 'password' is required and must be between 6 and 128 characters." });
  }

  next();
}

function validateLogin(req, res, next) {
  const { email, password } = req.body;

  if (!email || typeof email !== 'string' || email.trim().length > 254 || !EMAIL_REGEX.test(email.trim())) {
    return res.status(400).json({ error: "Field 'email' is required and must be a valid email address." });
  }

  if (!password || typeof password !== 'string' || password === '' || password.length > 128) {
    return res.status(400).json({ error: "Field 'password' is required." });
  }

  next();
}

function validateMemberAdd(req, res, next) {
  const { email, role } = req.body;

  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    return res.status(400).json({ error: "Field 'email' is required and must be a valid email address." });
  }

  if (role !== undefined && !VALID_SHARE_ROLES.includes(role)) {
    return res.status(400).json({
      error: `Invalid role '${role}'. Must be one of: ${VALID_SHARE_ROLES.join(', ')}.`
    });
  }

  next();
}

function validateMemberUpdate(req, res, next) {
  const { role } = req.body;

  if (!role || !VALID_SHARE_ROLES.includes(role)) {
    return res.status(400).json({
      error: `Field 'role' is required and must be one of: ${VALID_SHARE_ROLES.join(', ')}.`
    });
  }

  next();
}

function validateBoardCreate(req, res, next) {
  const { name, data } = req.body;

  if (!name || typeof name !== 'string' || name.trim() === '' || name.trim().length > 120) {
    return res.status(400).json({ error: "Field 'name' is required and must be between 1 and 120 characters." });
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
    if (typeof name !== 'string' || name.trim() === '' || name.trim().length > 120) {
      return res.status(400).json({ error: "Field 'name' must be between 1 and 120 characters." });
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

  if (!title || typeof title !== 'string' || title.trim() === '' || title.trim().length > 250) {
    return res.status(400).json({ error: "Field 'title' is required and must be between 1 and 250 characters." });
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

  if (title !== undefined && (typeof title !== 'string' || title.trim() === '' || title.trim().length > 250)) {
    return res.status(400).json({ error: "Field 'title' must be between 1 and 250 characters." });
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
  VALID_STATUSES,
  VALID_PRIORITIES,
  VALID_ROLES,
  validateIntegerParam,
  validateRegister,
  validateLogin,
  validateMemberAdd,
  validateMemberUpdate,
  validateBoardCreate,
  validateBoardUpdate,
  validateTaskCreate,
  validateTaskUpdate
};
