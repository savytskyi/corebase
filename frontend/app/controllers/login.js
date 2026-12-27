import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import isValidEmail from 'frontend/utils/validators';

export default class LoginController extends Controller {
  @service session;

  @tracked isRecovering = false;
  @tracked errorMessage;
  @tracked identification = '';
  @tracked password = '';

  reset() {
    this.isRecovering = false;
    this.errorMessage = null;
    this.password = '';
  }

  @action
  toggleRecovery() {
    this.isRecovering = !this.isRecovering;
    this.errorMessage = null;
    this.password = '';
  }

  // The session service leaves for the start page once this succeeds.
  @action
  async authenticate() {
    if (!isValidEmail(this.identification)) {
      alert('Please provide a valid email first');
      return;
    }
    this.errorMessage = null;
    try {
      await this.session.authenticate(
        'authenticator:oauth2',
        this.identification,
        this.password,
      );
    } catch (error) {
      console.error(error);
      this.errorMessage = 'Error: ' + errorMessage(error);
    }
  }

  @action
  updateIdentification(event) {
    this.identification = event.target.value;
  }

  @action
  updatePassword(event) {
    this.password = event.target.value;
  }
}
