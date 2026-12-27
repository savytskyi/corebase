import ENV from 'frontend/config/environment';

// The real API that backend/tests/integration/run.js starts, and its control server.
// Undefined in the usual test run, which needs no API.
export const control = ENV.APP.integration_control;

async function ask(method, path) {
  const response = await window.fetch(`${control}${path}`, { method });
  if (!response.ok) {
    throw new Error(`${method} ${path}: ${await response.text()}`);
  }
  return response.json();
}

// Empties the database and creates two businesses. Resolves with their ids.
export const resetApi = () => ask('POST', '/reset');
export const declineCards = () => ask('POST', '/decline-cards');
// The bank asks the customer to approve each payment, which approvePayments does.
export const askBank = () => ask('POST', '/ask-bank');
export const approvePayments = () => ask('POST', '/approve-payments');
// Adds a_colleague, who does the same as a_employee.
export const hire = () => ask('POST', '/hire');
// As if none of the optional services were configured.
export const disableServices = () => ask('POST', '/disable-services');
// As if emails were set up, but no text messages.
export const disableSms = () => ask('POST', '/disable-sms');
export const refundInDashboard = () => ask('POST', '/refund-in-dashboard');
export const raisePrices = () => ask('POST', '/raise-prices');
export const refuseCash = () => ask('POST', '/refuse-cash');
// As if the time to pay was over for every booking.
export const expireBookings = () => ask('POST', '/expire-bookings');
export const sendStripeEvents = () => ask('POST', '/stripe-events');
// As if everybody had signed in yesterday.
export const expireSessions = () => ask('POST', '/expire-sessions');
export const ageSessions = () => ask('POST', '/age-sessions');
export const sentPushes = () => ask('GET', '/push');

export async function mailTo(address) {
  const messages = await ask('GET', '/mail');
  return messages.filter(({ to }) => to === address);
}

// What `pattern` finds in the latest message, such as the path of a link.
export async function findInMail(address, pattern) {
  const message = (await mailTo(address)).pop();
  const [found] = message?.text?.match(pattern) ?? [];
  if (!found) {
    throw new Error(`No ${pattern} in the mail to ${address}`);
  }
  return found;
}
