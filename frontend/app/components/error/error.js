import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class ErrorComponent extends Component {
  @service session;

  @action
  logout() {
    return this.session.logout();
  }
}
