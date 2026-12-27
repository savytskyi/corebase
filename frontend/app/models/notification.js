import Model, { attr, hasMany } from '@ember-data/model';

export default class NotificationModel extends Model {
  @attr('number') businessId;
  @attr('string') pushTitle;
  @attr('string') pushMessage;
  @attr('string') emailSubject;
  @attr('string') emailBody;
  @attr('string') smsBody;
  @attr('string') userIds;
  @attr('boolean') isPush;
  @attr('boolean') isEmail;
  @attr('boolean') isSms;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  @attr('number') pushSuccess;
  @attr('number') pushErrors;
  @attr('number') emailSuccess;
  @attr('number') emailErrors;
  @attr('number') smsSuccess;
  @attr('number') smsErrors;
  @hasMany('user', { async: false, inverse: 'notifications' }) users;
  @hasMany('notificationUser', { async: false, inverse: 'notification' })
  notificationUsers;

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
