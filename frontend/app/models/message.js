import Model, { attr, belongsTo } from '@ember-data/model';

export default class MessageModel extends Model {
  @attr('number') userId;
  @attr('number') businessId;
  @attr('number') roomId;
  @attr('number') status;
  @attr('string') messageBody;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  @belongsTo('user', { async: true, inverse: 'messages' }) user;
  @belongsTo('messageRoom', { async: false, inverse: 'messages' }) messageRoom;

  shortBody(symbols) {
    if (this.messageBody === null || this.messageBody === undefined) {
      return '';
    }
    let d = this.messageBody;
    if (d.length > symbols) d = d.substring(0, symbols) + '...';
    return d;
  }
}
