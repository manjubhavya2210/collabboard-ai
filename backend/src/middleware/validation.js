
const VALID_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];
const VALID_ROLES = ['OWNER', 'EDITOR', 'VIEWER'];
const VALID_SHARE_ROLES = ['EDITOR', 'VIEWER'];

const NAME_REGEX = /^(?=.*[A-Za-z])[A-Za-z '-]{3,30}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PASSWORD_HAS_LETTER = /[A-Za-z]/;
const PASSWORD_HAS_NUMBER = /[0-9]/;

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
  const { name, email, password, confirmPassword } = req.body;

  if (typeof name !== 'string' || !NAME_REGEX.test(name.trim())) {
    return res.status(400).json({
      error: "Field 'name' must be 3-30 characters and contain only letters, spaces, hyphens, or apostrophes."
    });
  }

  if (
    typeof email !== 'string' ||
    email.trim().length > 254 ||
    !EMAIL_REGEX.test(email.trim())
  ) {
    return res.status(400).json({
      error: "Field 'email' is required and must be a valid email address."
    });
  }

  if (
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 64 ||
    !PASSWORD_HAS_LETTER.test(password) ||
    !PASSWORD_HAS_NUMBER.test(password)
  ) {
    return res.status(400).json({
      error: "Field 'password' must be 8-64 characters and include at least one letter and one number."
    });
  }

  if (
    typeof confirmPassword !== 'string' ||
    confirmPassword !== password
  ) {
    return res.status(400).json({
      error: 'Passwords do not match.'
    });
  }

  next();
}

function validateLogin(req, res, next) {
  const { email, password } = req.body;

  if (
    typeof email !== 'string' ||
    email.trim().length > 254 ||
    !EMAIL_REGEX.test(email.trim())
  ) {
    return res.status(400).json({
      error: "Field 'email' is required and must be a valid email address."
    });
  }

  if (
    typeof password !== 'string' ||
    password === '' ||
    password.length > 128
  ) {
    return res.status(400).json({
      error: "Field 'password' is required."
    });
  }

  next();
}

function validateMemberAdd(req, res, next) {
  const { email, role } = req.body;

  if (!email || typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    return res.status(400).json({
      error: "Field 'email' is required and must be a valid email address."
    });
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
    return res.status(400).json({
      error: "Field 'name' is required and must be between 1 and 120 characters."
    });
  }

  if (data !== undefined) {
    if (typeof data === 'string') {
      try {
        JSON.parse(data);
      } catch (err) {
        return res.status(400).json({
          error: "Field 'data' must be a valid JSON string if provided as string."
        });
      }
    } else if (typeof data !== 'object' || data === null) {
      return res.status(400).json({
        error: "Field 'data' must be a valid JSON string or object."
      });
    }
  }

  next();
}

function validateBoardUpdate(req, res, next) {
  const { name, data } = req.body;

  if (name === undefined && data === undefined) {
    return res.status(400).json({
      error: "At least one field ('name' or 'data') must be provided for update."
    });
  }

  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim() === '' || name.trim().length > 120) {
      return res.status(400).json({
        error: "Field 'name' must be between 1 and 120 characters."
      });
    }
  }

  if (data !== undefined) {
    if (typeof data === 'string') {
      try {
        JSON.parse(data);
      } catch (err) {
        return res.status(400).json({
          error: "Field 'data' must be a valid JSON string if provided as string."
        });
      }
    } else if (typeof data !== 'object' || data === null) {
      return res.status(400).json({
        error: "Field 'data' must be a valid JSON string or object."
      });
    }
  }

  next();
}

function isValidIsoDateInput(val) {
  if (val === null) return true;
  if (typeof val !== 'string' || !val.trim()) return false;
  const parsed = new Date(val);
  return !Number.isNaN(parsed.getTime());
}

function validateTaskCreate(req, res, next) {
  const { title, status, priority, assigneeId, dueDate } = req.body;

  if (!title || typeof title !== 'string' || title.trim() === '' || title.trim().length > 250) {
    return res.status(400).json({
      error: "Field 'title' is required and must be between 1 and 250 characters."
    });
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

  if (assigneeId !== undefined && assigneeId !== null) {
    const parsedAssignee = parseInt(assigneeId, 10);
    if (isNaN(parsedAssignee) || parsedAssignee <= 0 || String(parsedAssignee) !== String(assigneeId)) {
      return res.status(400).json({
        error: "Field 'assigneeId' must be a valid positive user ID or null."
      });
    }
    req.body.assigneeId = parsedAssignee;
  }

  if (dueDate !== undefined && !isValidIsoDateInput(dueDate)) {
    return res.status(400).json({
      error: "Field 'dueDate' must be a valid ISO date string or null."
    });
  }

  next();
}

function validateTaskUpdate(req, res, next) {
  const { title, status, priority, assigneeId, dueDate } = req.body;

  if (
    title === undefined &&
    status === undefined &&
    priority === undefined &&
    assigneeId === undefined &&
    dueDate === undefined
  ) {
    return res.status(400).json({
      error: "At least one field ('title', 'status', 'priority', 'assigneeId', 'dueDate') must be provided for update."
    });
  }

  if (
    title !== undefined &&
    (typeof title !== 'string' || title.trim() === '' || title.trim().length > 250)
  ) {
    return res.status(400).json({
      error: "Field 'title' must be between 1 and 250 characters."
    });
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

  if (assigneeId !== undefined && assigneeId !== null) {
    const parsedAssignee = parseInt(assigneeId, 10);
    if (isNaN(parsedAssignee) || parsedAssignee <= 0 || String(parsedAssignee) !== String(assigneeId)) {
      return res.status(400).json({
        error: "Field 'assigneeId' must be a valid positive user ID or null."
      });
    }
    req.body.assigneeId = parsedAssignee;
  }

  if (dueDate !== undefined && !isValidIsoDateInput(dueDate)) {
    return res.status(400).json({
      error: "Field 'dueDate' must be a valid ISO date string or null."
    });
  }

  next();
}

function validateTemplateBoardCreate(req, res, next) {
  const { templateId, name } = req.body || {};

  if (typeof templateId !== 'string' || !templateId.trim() || templateId.trim().length > 80) {
    return res.status(400).json({
      error: "Field 'templateId' is required."
    });
  }

  if (name !== undefined && (typeof name !== 'string' || name.trim() === '' || name.trim().length > 120)) {
    return res.status(400).json({
      error: "Field 'name' must be between 1 and 120 characters."
    });
  }

  next();
}

function validateProfileUpdate(req, res, next) {
  const { name, email, password, passwordHash, tokenVersion } = req.body || {};

  if (email !== undefined) {
    return res.status(400).json({
      error: 'Registered email address is read-only and cannot be changed.'
    });
  }

  if (password !== undefined || passwordHash !== undefined || tokenVersion !== undefined) {
    return res.status(400).json({
      error: 'Unsupported field in profile update. Only display name can be updated here.'
    });
  }

  if (typeof name !== 'string' || !NAME_REGEX.test(name.trim())) {
    return res.status(400).json({
      error: "Field 'name' must be 3-30 characters and contain only letters, spaces, hyphens, or apostrophes."
    });
  }

  next();
}

function validatePasswordChange(req, res, next) {
  const { currentPassword, newPassword, confirmNewPassword } = req.body || {};

  if (
    typeof currentPassword !== 'string' ||
    currentPassword === '' ||
    currentPassword.length > 128
  ) {
    return res.status(400).json({
      error: "Field 'currentPassword' is required."
    });
  }

  if (
    typeof newPassword !== 'string' ||
    newPassword.length < 8 ||
    newPassword.length > 64 ||
    !PASSWORD_HAS_LETTER.test(newPassword) ||
    !PASSWORD_HAS_NUMBER.test(newPassword)
  ) {
    return res.status(400).json({
      error: "Field 'newPassword' must be 8-64 characters and include at least one letter and one number."
    });
  }

  if (typeof confirmNewPassword !== 'string' || confirmNewPassword !== newPassword) {
    return res.status(400).json({
      error: 'New passwords do not match.'
    });
  }

  next();
}

function validateAccountDelete(req, res, next) {
  const { password, confirmation } = req.body || {};

  if (typeof password !== 'string' || password === '' || password.length > 128) {
    return res.status(400).json({
      error: "Field 'password' is required to delete your account."
    });
  }

  if (confirmation !== 'DELETE') {
    return res.status(400).json({
      error: "Confirmation must exactly match 'DELETE' to delete your account."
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
  validateTaskUpdate,
  validateTemplateBoardCreate,
  validateProfileUpdate,
  validatePasswordChange,
  validateAccountDelete
};
