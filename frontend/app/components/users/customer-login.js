import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import { isTurnstileEnabled } from 'frontend/utils/turnstile';
import isValidEmail from 'frontend/utils/validators';

// Signs a customer in with a code sent to their phone or email address.
export default class CustomerLoginComponent extends Component {
  @service api;
  @service features;
  @service session;

  @tracked errorMessage;
  @tracked chosenWay = null;
  @tracked isLoading = false;
  @tracked codeSent = false;

  @tracked email = '';
  @tracked phoneNumber = null;
  @tracked isPhoneValid = true;
  @tracked verificationCode = '';

  @tracked securityToken = null;
  @tracked securityAttempt = 0;

  // A code can only be sent the ways this server has.
  get canChoose() {
    return (
      this.args.allowLoginsBoth && this.features.sms && this.features.email
    );
  }

  get canSignIn() {
    return this.features.sms || this.features.email;
  }

  get phoneSelected() {
    if (this.canChoose && this.chosenWay) {
      return this.chosenWay === 'phone';
    }
    return this.features.sms;
  }

  // An error message, or null when a code can be requested or checked.
  validate() {
    if (this.phoneSelected) {
      return this.phoneNumber && this.isPhoneValid
        ? null
        : 'Please provide a valid phone number first';
    }
    return isValidEmail(this.email)
      ? null
      : 'Please provide a valid email first';
  }

  @action
  async sendVerificationCode() {
    const validationError = this.validate();
    if (validationError) {
      alert(validationError);
      return;
    }
    if (this.phoneSelected && isTurnstileEnabled() && !this.securityToken) {
      this.errorMessage = 'Please complete the security check first';
      return;
    }
    const business_url_handle = this.args.businessUrlHandle;
    this.errorMessage = null;
    this.isLoading = true;
    try {
      if (this.phoneSelected) {
        await this.api.post('/users/phone-login', {
          phone_number: this.phoneNumber,
          business_url_handle,
          turnstile_token: this.securityToken,
        });
      } else {
        await this.api.post('/users/email-login', {
          email: this.email,
          business_url_handle,
        });
      }
      this.codeSent = true;
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      this.securityToken = null;
      this.securityAttempt++;
    } finally {
      this.isLoading = false;
    }
  }

  @action
  async authenticate() {
    const validationError = this.validate();
    if (validationError) {
      alert(validationError);
      return;
    }
    const authenticator = this.phoneSelected
      ? 'authenticator:oauth5'
      : 'authenticator:oauth6';
    const credentials = {
      identification: this.phoneSelected ? this.phoneNumber : this.email,
      verificationCode: this.verificationCode,
      businessId: this.args.businessId,
      businessUrlHandle: this.args.businessUrlHandle,
    };
    this.errorMessage = null;
    try {
      if (this.args.disableSessionRedirect) {
        await this.session.authenticateInPlace(authenticator, credentials);
      } else {
        await this.session.authenticate(authenticator, credentials);
      }
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      return;
    }
    this.args.onLogin();
  }

  @action
  updateEmail(event) {
    this.email = event.target.value;
  }

  @action
  updateVerificationCode(event) {
    this.verificationCode = event.target.value;
  }

  @action
  selectPhoneLogin() {
    this.chosenWay = 'phone';
  }

  @action
  selectEmailLogin() {
    this.chosenWay = 'email';
  }

  @action
  onPhoneValidation(isValid, validationError, phoneNumber) {
    this.isPhoneValid = isValid;
    this.errorMessage = validationError;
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
