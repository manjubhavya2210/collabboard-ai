const NAME_REGEX = /^(?=.*[A-Za-z])[A-Za-z '-]{3,30}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PASSWORD_HAS_LETTER = /[A-Za-z]/;
const PASSWORD_HAS_NUMBER = /[0-9]/;

export function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

export function validateName(name) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  if (!trimmed) {
    return 'Name is required.';
  }
  if (!NAME_REGEX.test(trimmed)) {
    return 'Name must be 3–30 characters and contain only letters, spaces, hyphens, or apostrophes.';
  }
  return null;
}

export function validateEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized || normalized.length > 254 || !EMAIL_REGEX.test(normalized)) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export function validateRegistrationPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 64) {
    return 'Password must be between 8 and 64 characters.';
  }
  if (!PASSWORD_HAS_LETTER.test(password) || !PASSWORD_HAS_NUMBER.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

export function validateRegistrationForm({ name, email, password, confirmPassword }) {
  const nameErr = validateName(name);
  if (nameErr) return nameErr;

  const emailErr = validateEmail(email);
  if (emailErr) return emailErr;

  const passwordErr = validateRegistrationPassword(password);
  if (passwordErr) return passwordErr;

  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }

  return null;
}

export function validateLoginForm({ email, password }) {
  const emailErr = validateEmail(email);
  if (emailErr) return emailErr;

  if (typeof password !== 'string' || password === '') {
    return 'Please enter your password.';
  }

  return null;
}
