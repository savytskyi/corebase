import Service from '@ember/service';
import Rollbar from 'rollbar';
import ENV from 'frontend/config/environment';

// Addresses of pages and requests, without the email addresses, one-time codes and
// searches in some of them.
const withoutPersonalData = (text) =>
  text
    .replace(
      /(\/signup\/code|\/invite|\/email-verification)\/[^\s"']+/g,
      '$1/...',
    )
    .replace(/(\/[^\s"'?]*)\?[^\s"']+/g, '$1?...');

function clean(report) {
  for (const [key, value] of Object.entries(report)) {
    if (typeof value === 'string') {
      report[key] = withoutPersonalData(value);
    } else if (value && typeof value === 'object') {
      clean(value);
    }
  }
}

// Error reporting to the operator's own Rollbar project. Off without an access token.
export default class RollbarService extends Service {
  notifier = new Rollbar({ ...ENV.rollbar, transform: clean });

  get enabled() {
    return ENV.rollbar.enabled;
  }

  // The person who is signed in.
  identify({ id }) {
    this.notifier.configure({ payload: { person: { id } } });
  }

  info(...args) {
    return this.notifier.info(...args);
  }

  error(...args) {
    return this.notifier.error(...args);
  }
}
