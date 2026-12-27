import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

// Opens the chat of @room, or starts one with @user.
export default class GoToChatComponent extends Component {
  @service router;
  @service store;

  @tracked isLoading = false;

  get isMe() {
    return Boolean(this.args.user) && this.args.meId === this.args.user.id;
  }

  @action
  async open() {
    if (this.args.room) {
      this.args.room.markLastMessageAsRead();
      this.router.transitionTo(this.args.chatScreenRoute, this.args.room.id);
      return;
    }
    this.isLoading = true;
    const room = this.store.createRecord('messageRoom', {
      businessId: this.args.business.id,
      users: [this.args.user],
    });
    try {
      await room.save();
      this.args.onRoomCreate?.(room);
      this.router.transitionTo(this.args.chatScreenRoute, room.id);
    } catch (error) {
      console.error(error);
      room.unloadRecord();
      alert(errorMessage(error));
    } finally {
      this.isLoading = false;
    }
  }
}
