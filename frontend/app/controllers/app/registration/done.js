import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class AppRegistrationDoneController extends Controller {
  @service router;

  @action
  goToDashboard() {
    this.router.transitionTo('app.businesses');
  }
}
