import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import validateAccount from 'frontend/utils/validate-account';
import isValidEmail from 'frontend/utils/validators';

export default class InviteController extends Controller {
  @service session;

  @tracked errorMessage;
  @tracked password;
  @tracked fullName;
  @tracked phone = {};
  @tracked isPhoneValid = true;
  @tracked isLoading = false;
  @tracked identification = null;
  @tracked isCreateAccountMode = true;

  reset() {
    this.errorMessage = null;
    this.password = '';
    this.fullName = '';
    this.phone = {};
    this.isPhoneValid = true;
    this.isCreateAccountMode = true;
  }

  @action
  toggleCreateAccount() {
    this.isCreateAccountMode = !this.isCreateAccountMode;
  }

  @action
  updateIdentification(event) {
    this.identification = event.target.value;
  }

  @action
  updatePassword(event) {
    this.password = event.target.value;
  }

  @action
  updateFullName(event) {
    this.fullName = event.target.value;
  }

  @action
  onPhoneValidation(isValid) {
    this.isPhoneValid = isValid;
  }

  @action
  async signup() {
    const { identification, password, fullName, isPhoneValid } = this;
    const { phoneNumber } = this.phone;
    const validationError = validateAccount({
      email: identification,
      password,
      phoneNumber,
      isPhoneValid,
      fullName,
    });
    if (validationError) {
      alert(validationError);
      return;
    }
    await this.enter('authenticator:oauth8', { phoneNumber, fullName });
  }

  @action
  async authenticate() {
    if (!isValidEmail(this.identification)) {
      alert('Please provide a valid email first');
      return;
    }
    await this.enter('authenticator:oauth7');
  }

  // The session service leaves for the start page once this succeeds.
  async enter(authenticator, details = {}) {
    const { invite_code, business_id } = this.model;
    const { identification, password } = this;
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await this.session.authenticate(
        authenticator,
        { identification, invite_code, business_id, ...details },
        password,
      );
    } catch (error) {
      console.error(error);
      this.errorMessage = 'Error: ' + errorMessage(error);
    } finally {
      this.isLoading = false;
    }
  }
}
