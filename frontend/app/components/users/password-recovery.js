import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

export default class UsersPasswordRecoveryComponent extends Component {
  @service api;
  @service session;

  @tracked email = this.args.email;
  @tracked code = '';
  @tracked password = '';
  @tracked codeSent = false;
  @tracked busy = false;
  @tracked error;
  recovery;

  @action
  async sendCode(event) {
    event.preventDefault();
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    try {
      await this.api.post('/users/email-login', { email: this.email });
      this.codeSent = true;
    } catch (error) {
      this.error = errorMessage(error);
    } finally {
      this.busy = false;
    }
  }

  @action
  async resetPassword(event) {
    event.preventDefault();
    if (this.busy) return;
    this.busy = true;
    this.error = null;
    try {
      this.recovery ??= await this.api.post('/users/email-confirmation', {
        email: this.email,
        one_time_password: this.code,
      });
      const { access_token: token, user } = this.recovery;
      const authorization = `Bearer ${token}`;
      await this.api.request(
        'PATCH',
        `/users/${user.id}`,
        { data: { attributes: { password: this.password } } },
        authorization,
      );
      this.recovery = null;
      await this.api
        .request('POST', '/users/logout', {}, authorization)
        .catch(() => {});
      await this.session.authenticate(
        'authenticator:oauth2',
        this.email,
        this.password,
      );
    } catch (error) {
      if (error.status === 401) this.recovery = null;
      this.error = errorMessage(error);
    } finally {
      this.busy = false;
    }
  }
}
