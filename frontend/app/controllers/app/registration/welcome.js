import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class WelcomeController extends Controller {
  @service router;

  @action
  continue() {
    this.router.transitionTo('app.registration.business-details');
  }
}
