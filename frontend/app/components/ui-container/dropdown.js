import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';

export default class UIContainerDropdownComponent extends Component {
  @service session;

  get businessAppLinkModel() {
    return [this.args.app_mode, this.args.business.id];
  }

  @action
  logout() {
    return this.session.logout();
  }
}
