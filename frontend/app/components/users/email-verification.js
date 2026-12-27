import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import needsCurrentPassword from 'frontend/utils/current-password';
import isValidEmail from 'frontend/utils/validators';

// Lets a signed-in user prove that the email address in the form is theirs.
export default class EmailVerificationComponent extends Component {
  @service api;
  @service features;

  @tracked errorMessage;
  @tracked isLoading = false;
  @tracked sentTo = null;
  @tracked verificationCode = '';

  // Asked for once the server wants it.
  @tracked askPassword = false;
  @tracked currentPassword = '';
  @tracked verifiedEmail = this.args.user.isEmailVerified
    ? this.args.user.email
    : null;

  get isVerified() {
    const { email } = this.args.user;
    return Boolean(email) && email === this.verifiedEmail;
  }

  get codeSent() {
    return this.sentTo !== null && this.sentTo === this.args.user.email;
  }

  @action
  async sendCode() {
    const { user } = this.args;
    if (!isValidEmail(user.email)) {
      this.errorMessage = 'Please provide a valid email first';
      return;
    }
    const email = user.email;
    await this.request(async () => {
      await this.api.post('/users/email-login', {
        email,
        business_id: this.args.business?.id,
        current_password: this.currentPassword || undefined,
      });
      this.sentTo = email;
    });
  }

  @action
  async verify() {
    const email = this.sentTo;
    await this.request(async () => {
      await this.api.post('/users/email-confirmation', {
        email,
        one_time_password: this.verificationCode.trim(),
      });
      this.verifiedEmail = email;
      this.args.user.isEmailVerified = true;
      this.sentTo = null;
    });
  }

  async request(work) {
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await work();
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      this.askPassword ||= needsCurrentPassword(error);
    } finally {
      this.isLoading = false;
    }
  }

  @action
  updateCurrentPassword(event) {
    this.currentPassword = event.target.value;
  }

  @action
  updateVerificationCode(event) {
    this.verificationCode = event.target.value;
  }
}
