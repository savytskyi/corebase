import Model, { attr, hasMany } from '@ember-data/model';

export default class MessageRoomModel extends Model {
  @attr('number') userId;
  @attr('number') businessId;
  @attr('string') title;
  @attr('string') description;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  @hasMany('user', { async: false, inverse: 'messageRooms' }) users;
  @hasMany('message', { async: false, inverse: 'messageRoom' }) messages;

  validateAndReturnErrorIfAny() {
    if (this.businessId === null || this.businessId === undefined) {
      return 'Please select the business (company) related to a given room';
    } else if (this.userId === null || this.userId === undefined) {
      return 'Please select the user for a given room';
    } else if (this.title === null || this.title === undefined) {
      return 'Please select the title for a given room';
    }
    return null;
  }

  otherUsers(meId) {
    if (
      this.users === null ||
      this.users === undefined ||
      this.users.length === 0
    ) {
      return [];
    }
    meId = parseInt(meId);
    return this.users.filter((u) => parseInt(u.id) !== meId);
  }

  otherUser(meId) {
    return this.otherUsers(meId)[0];
  }

  get sortedMessages() {
    if (this.messages === null || this.messages === undefined) {
      return [];
    }
    return this.messages
      .slice()
      .sort((a, b) =>
        a.createdAt > b.createdAt ? 1 : b.createdAt > a.createdAt ? -1 : 0,
      );
  }

  get lastMessage() {
    return this.sortedMessages[this.sortedMessages.length - 1];
  }

  get unreads() {
    if (this.lastMessage === null || this.lastMessage === undefined) {
      return 0;
    }
    return this.lastMessage.status < 2 ? 1 : 0;
  }

  get safeLastMessageDate() {
    if (this.lastMessage === null || this.lastMessage === undefined) {
      return 0;
    }
    return this.lastMessage.createdAt;
  }

  get lastMessageDate() {
    if (this.lastMessage === null || this.lastMessage === undefined) {
      return null;
    }
    return this.lastMessage.createdAt;
  }

  safeRecipientName(meId) {
    let recipient = this.otherUser(meId);
    if (recipient === null || recipient === undefined) {
      return '';
    } else {
      return recipient.fullName;
    }
  }

  safeRecipientSearchDetails(meId) {
    let recipient = this.otherUser(meId);
    if (recipient === null || recipient === undefined) {
      return '';
    } else {
      return (
        recipient.fullName + ' ' + recipient.email + ' ' + recipient.phoneNumber
      );
    }
  }

  markLastMessageAsRead() {
    if (
      this.sortedMessages === null ||
      this.sortedMessages === undefined ||
      this.sortedMessages.length === 0
    ) {
      return;
    }
    this.sortedMessages.forEach((msg) => (msg.status = 2));
  }
}
