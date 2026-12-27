import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

export default class SignupCodeController extends Controller {
  @service router;
  @service session;

  @tracked password = '';
  @tracked errorMessage = null;
  @tracked sendingData = false;

  reset() {
    this.password = '';
    this.errorMessage = null;
  }

  @action
  updatePassword(event) {
    this.password = event.target.value;
  }

  // The address in the confirmation email has the code. The password makes sure that
  // whoever opens it is also who signed up.
  @action
  async verifyCode(event) {
    event.preventDefault();
    const { signup_code, email } = this.model;
    this.errorMessage = null;
    this.sendingData = true;
    try {
      await this.session.authenticate(
        'authenticator:oauth3',
        { identification: email, verificationCode: signup_code },
        this.password,
      );
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      return;
    } finally {
      this.sendingData = false;
    }
    this.password = '';
    this.router.transitionTo('app.businesses.index', 'v1');
  }
}
