import { service } from '@ember/service';
import SessionService from 'ember-simple-auth/services/session';

export default class AppSessionService extends SessionService {
  @service api;
  @service router;

  staysOnPage = false;

  expiration = null;
  authenticating = 0;

  get authorization() {
    const token = this.data.authenticated?.access_token;
    return this.isAuthenticated && token ? `Bearer ${token}` : undefined;
  }

  async authenticate(...args) {
    this.authenticating++;
    try {
      await this.expiration;
      return await super.authenticate(...args);
    } finally {
      this.authenticating--;
    }
  }

  // A response belongs to the token sent with that request, even after a new login.
  handleUnauthorized(status, authorization) {
    if (
      status !== 401 ||
      !authorization ||
      authorization !== this.authorization ||
      this.authenticating
    ) {
      return;
    }
    if (!this.expiration) {
      this.expiration = this.invalidate()
        .catch((error) => console.error(error))
        .finally(() => (this.expiration = null));
    }
    return this.expiration;
  }

  // Signs in without leaving the page, such as in the middle of a booking.
  async authenticateInPlace(...args) {
    this.staysOnPage = true;
    try {
      await this.authenticate(...args);
    } finally {
      this.staysOnPage = false;
    }
  }

  handleAuthentication(...args) {
    if (!this.staysOnPage) {
      super.handleAuthentication(...args);
    }
  }

  // Also signs out locally when the server can not be told to drop the token.
  async logout() {
    const authorization = this.authorization;
    if (authorization) {
      try {
        await this.api.post('/users/logout');
      } catch (error) {
        console.error(error);
      }
      await this.handleUnauthorized(401, authorization);
    }
    if (!this.isAuthenticated) this.router.transitionTo('login', 'v1');
  }
}
