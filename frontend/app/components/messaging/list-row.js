import Component from '@glimmer/component';

// An existing chat (@room) or a person to start one with (@user).
export default class MessagingListRowComponent extends Component {
  get recipient() {
    const { room, user, meId } = this.args;
    return room ? room.otherUser(meId) : user;
  }

  get roomName() {
    return this.recipient?.fullName ?? this.args.room?.id;
  }

  get imageUrl() {
    return this.recipient
      ? this.recipient.imageUrl
      : this.args.business.imageUrl;
  }

  get lastMessage() {
    return this.args.room?.lastMessage?.shortBody(20) ?? '';
  }

  get unreadBadge() {
    return this.args.room?.unreads > 0;
  }
}
