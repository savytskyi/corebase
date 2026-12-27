import Model, { attr, belongsTo } from '@ember-data/model';

export default class NotificationUserModel extends Model {
  @attr('number') businessId;
  @attr('number') userId;
  @attr('number') notificationId;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  @attr('string') error;
  @attr('string') deliveryState;
  @attr('boolean') isSent;
  @attr('boolean') isReceived;
  @attr('boolean') isFailed;
  @attr('boolean') isRead;
  @belongsTo('user', { async: true, inverse: 'notificationUsers' }) user;
  @belongsTo('notification', { async: true, inverse: 'notificationUsers' })
  notification;

  validateAndReturnErrorIfAny() {
    if (this.businessId === null || this.businessId === undefined) {
      return 'Please select the business (company) related to a given notification';
    } else if (this.title === null || this.title === undefined) {
      return 'Please select the title for a given notification';
    } else if (this.serviceId === null || this.serviceId === undefined) {
      return 'Please select the message for a given notification';
    }
    return null;
  }
}
