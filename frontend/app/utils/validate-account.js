import isValidEmail from './validators';

// The server has the last word: it also refuses common passwords.
export const MIN_PASSWORD_LENGTH = 8;

// What is wrong with the details of a new account, or null.
export default function validateAccount({
  email,
  password,
  phoneNumber,
  isPhoneValid,
  fullName,
}) {
  if (!isValidEmail(email)) {
    return 'Please provide a valid email';
  }
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return `Please enter a more secure password: at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (!phoneNumber || phoneNumber.length < 5 || !isPhoneValid) {
    return 'Please provide a valid phone number';
  }
  if (!fullName || fullName.length < 5) {
    return 'Please provide a valid name';
  }
  return null;
}
