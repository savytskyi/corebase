import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import validateAccount from 'frontend/utils/validate-account';

export default class SignupIndexController extends Controller {
  @service api;
  @service features;

  @tracked errorMessage;
  @tracked email;
  @tracked password;
  @tracked fullName;
  @tracked phone = {};
  @tracked isPhoneValid = true;
  @tracked isLoading = false;
  @tracked dataSent = false;

  reset() {
    this.errorMessage = null;
    this.email = '';
    this.password = '';
    this.fullName = '';
    this.phone = {};
    this.isPhoneValid = true;
    this.dataSent = false;
  }

  @action
  onPhoneValidation(isValid) {
    this.isPhoneValid = isValid;
  }

  @action
  async signup() {
    const { email, password, fullName, isPhoneValid } = this;
    const { phoneNumber } = this.phone;
    const validationError = validateAccount({
      email,
      password,
      phoneNumber,
      isPhoneValid,
      fullName,
    });
    if (validationError) {
      alert(validationError);
      return;
    }
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await this.api.post('/users/signup', {
        data: {
          attributes: {
            phone_number: phoneNumber,
            email,
            password,
            full_name: fullName,
          },
        },
      });
      this.dataSent = true;
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
    } finally {
      this.isLoading = false;
    }
  }

  @action
  updateFullName(event) {
    this.fullName = event.target.value;
  }

  @action
  updaterEmail(event) {
    this.email = event.target.value;
  }

  @action
  updatePassword(event) {
    this.password = event.target.value;
  }
}
