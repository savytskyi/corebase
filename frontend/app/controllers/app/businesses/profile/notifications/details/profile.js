import Controller from '@ember/controller';
import { sortedByName } from 'frontend/utils/records';

export default class NotificationProfileController extends Controller {
  get sortedUsers() {
    return sortedByName(this.model.notification?.users);
  }
}
