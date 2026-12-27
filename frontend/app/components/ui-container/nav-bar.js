import Component from '@glimmer/component';
import { service } from '@ember/service';

export default class UIContainerNavBarComponent extends Component {
  @service currentBusiness;

  get businessAppLinkModel() {
    return [this.args.app_mode, this.args.business.id];
  }

  get customerAppLinkModel() {
    return [this.args.business.urlHandle];
  }
}
