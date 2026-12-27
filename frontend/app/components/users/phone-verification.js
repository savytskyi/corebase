import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import needsCurrentPassword from 'frontend/utils/current-password';
import { isTurnstileEnabled } from 'frontend/utils/turnstile';

// Lets a signed-in user prove that a phone number is theirs.
export default class PhoneVerificationComponent extends Component {
  @service api;
  @service features;

  @tracked errorMessage;
  @tracked phoneNumber = this.args.user?.phoneNumber;
  @tracked isPhoneValid = true;
  @tracked verificationCode = '';
  @tracked isLoading = false;
  @tracked codeSent = false;

  // Asked for once the server wants it.
  @tracked askPassword = false;
  @tracked currentPassword = '';

  @tracked securityToken = null;
  @tracked securityAttempt = 0;

  get isPhoneVerified() {
    const { user } = this.args;
    return Boolean(
      user?.isPhoneVerified && user.phoneNumber === this.phoneNumber,
    );
  }

  get businessUrlHandle() {
    return this.args.business?.urlHandle;
  }

  @action
  async sendVerificationCode() {
    if (!this.phoneNumber || !this.isPhoneValid) {
      alert('Please provide a valid phone number first');
      return;
    }
    if (isTurnstileEnabled() && !this.securityToken) {
      this.errorMessage = 'Please complete the security check first';
      return;
    }
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await this.api.post('/users/phone-login-auth', {
        phone_number: this.phoneNumber,
        business_url_handle: this.businessUrlHandle,
        turnstile_token: this.securityToken,
        current_password: this.currentPassword || undefined,
      });
      this.codeSent = true;
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      this.askPassword ||= needsCurrentPassword(error);
      this.securityToken = null;
      this.securityAttempt++;
    } finally {
      this.isLoading = false;
    }
  }

  @action
  async verify() {
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await this.api.post('/users/phone-verification-auth', {
        phone_number: this.phoneNumber,
        business_url_handle: this.businessUrlHandle,
        business_id: this.args.business?.id,
        verification_code: this.verificationCode,
        request_new_code: false,
        current_password: this.currentPassword || undefined,
      });
      this.codeSent = false;
      if (this.args.user) {
        this.args.user.phoneNumber = this.phoneNumber;
        this.args.user.isPhoneVerified = true;
      }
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

  @action
  onPhoneValidation(isValid, validationError, phoneNumber) {
    this.isPhoneValid = isValid;
    this.errorMessage = validationError;
    const { user } = this.args;
    if (user && user.phoneNumber !== phoneNumber) {
      user.phoneNumber = phoneNumber;
      user.isPhoneVerified = false;
    }
    this.phoneNumber = phoneNumber;
  }

  @action
  onSecurityToken(token) {
    this.securityToken = token;
  }

  @action
  onSecurityError(message) {
    this.errorMessage = message;
  }
}
