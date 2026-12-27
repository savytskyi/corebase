import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { newestFirst, removeAfterConfirmation } from 'frontend/utils/records';

export default class NotificationsListComponent extends Component {
  @service currentBusiness;

  get sortedNotifications() {
    return newestFirst(this.args.notifications);
  }

  @action
  removeRecord(notification) {
    return removeAfterConfirmation(notification, 'Notification');
  }
}
