import Service, { service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import ENV from 'frontend/config/environment';

// Which optional services this installation has, so that pages do not offer what
// can not work. Asked of the server once, by the first page that wants to know.
// Until it answers, and when it does not, everything counts as available: the
// server refuses what it can not do.
export default class FeaturesService extends Service {
  @service api;

  @tracked known = {};
  #request = null;

  load() {
    this.#request ??= this.api
      .get('/features')
      .then(({ data }) => {
        if (!this.isDestroying) {
          this.known = data ?? {};
        }
      })
      .catch(() => (this.#request = null));
    return this.#request;
  }

  has(name) {
    this.load();
    return this.known[name] !== false;
  }

  get email() {
    return this.has('email');
  }

  get sms() {
    return this.has('sms');
  }

  get push() {
    return this.has('push');
  }

  get fileUploads() {
    return this.has('file_uploads');
  }

  get cardPayments() {
    return this.has('card_payments');
  }

  // New cards and bank accounts are typed into Stripe's own fields, which need a key.
  get stripeForms() {
    return this.cardPayments && Boolean(ENV.APP.stripe_publishable_key);
  }
}
