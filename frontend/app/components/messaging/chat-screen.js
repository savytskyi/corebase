import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import poll from 'frontend/utils/poll';
import errorMessage from 'frontend/utils/error-message';

export default class ChatScreenComponent extends Component {
  @service store;

  @tracked message = '';
  @tracked messages = [];
  @tracked isSending = false;
  @tracked hasOlder = false;
  @tracked initialStatus = 'loading';

  roomGeneration = 0;
  draftRevision = 0;
  loadingGeneration = null;
  newestFetchedId = null;
  oldestFetchedId = null;

  container = null;

  constructor(owner, args) {
    super(owner, args);
    poll(this, () => this.downloadMessages());
  }

  get recipient() {
    return this.args.messageRoom.otherUser(this.args.me.id);
  }

  get recipientUrl() {
    if (this.args.isCustomerSide) {
      return 'customer.customer-home.employees.details.profile';
    }
    const { isCustomer, isEmployee, isManager, isAdmin } = this.recipient;
    let page = 'users';
    if (!isCustomer) {
      if (isEmployee) {
        page = 'employees';
      } else if (isManager) {
        page = 'managers';
      } else if (isAdmin) {
        page = 'admins';
      }
    }
    return `app.businesses.profile.${page}.details.profile`;
  }

  get placeholderCustom() {
    return this.recipient
      ? `Type a message to ${this.recipient.fullName}`
      : 'Type a message';
  }

  @action
  setContainer(element) {
    this.container = element;
  }

  // The component stays when another chat is opened from the list.
  @action
  async onRoomChange() {
    this.roomGeneration++;
    this.message = '';
    this.isSending = false;
    this.messages = [];
    this.initialStatus = 'loading';
    this.hasOlder = false;
    this.newestFetchedId = this.oldestFetchedId = null;
    try {
      await this.downloadMessages();
    } catch (error) {
      console.error(error);
    }
  }

  @action
  onDraftInput() {
    this.draftRevision++;
  }

  @action
  async retryMessages() {
    try {
      await this.downloadMessages();
    } catch (error) {
      console.error(error);
    }
  }

  @action
  async loadOlder() {
    try {
      await this.downloadMessages({ older: true });
    } catch (error) {
      console.error(error);
    }
  }

  @action
  async sendMessage() {
    if (!this.message || this.isSending) {
      return;
    }
    const { messageRoom, business, me } = this.args;
    const generation = this.roomGeneration;
    const revision = this.draftRevision;
    const draft = this.message;
    const isCurrent = () =>
      !this.isDestroying &&
      generation === this.roomGeneration &&
      this.args.messageRoom === messageRoom;
    const now = new Date();
    const message = this.store.createRecord('message', {
      roomId: messageRoom.id,
      businessId: business.id,
      userId: me.id,
      status: 0,
      messageBody: draft,
      user: me,
      createdAt: now,
      updatedAt: now,
    });
    this.isSending = true;
    try {
      await message.save();
      if (!isCurrent()) return;
      message.status = 2;
      message.user = me;
      if (this.draftRevision === revision && this.message === draft) {
        this.message = '';
      }
      this.show(messageRoom, [message]);
    } catch (error) {
      console.error(error);
      message.unloadRecord();
      if (isCurrent()) alert(errorMessage(error));
    } finally {
      if (isCurrent()) this.isSending = false;
    }
  }

  async downloadMessages({ older = false } = {}) {
    const generation = this.roomGeneration;
    if (this.loadingGeneration === generation || (older && !this.hasOlder)) {
      return;
    }
    const { messageRoom, business } = this.args;
    const initial = this.newestFetchedId === null;
    if (initial) this.initialStatus = 'loading';
    this.loadingGeneration = generation;
    try {
      const received = await this.store.query('message', {
        room_id: messageRoom.id,
        business_id: business.id,
        page_size: 50,
        ...(older
          ? { before_id: this.oldestFetchedId }
          : initial
          ? {}
          : { after_id: this.newestFetchedId }),
      });
      if (
        this.isDestroying ||
        this.roomGeneration !== generation ||
        this.args.messageRoom !== messageRoom
      ) {
        return;
      }

      const messages = received.slice();
      if (initial || older) {
        this.hasOlder = Boolean(received.meta?.has_more);
      }
      if (older || this.oldestFetchedId === null) {
        this.oldestFetchedId = messages.at(0)?.id ?? this.oldestFetchedId;
      }
      if (!older) {
        // A message returned by POST cannot advance past unseen messages.
        this.newestFetchedId = messages.at(-1)?.id ?? this.newestFetchedId ?? 0;
      }
      if (initial) this.initialStatus = 'loaded';
      if (messages.length || initial) {
        this.show(
          messageRoom,
          messages,
          older ? 'preserve' : initial ? 'auto' : 'smooth',
        );
      }
    } catch (error) {
      if (
        initial &&
        !this.isDestroying &&
        this.roomGeneration === generation &&
        this.args.messageRoom === messageRoom
      ) {
        this.initialStatus = 'failed';
      }
      throw error;
    } finally {
      if (this.loadingGeneration === generation) {
        this.loadingGeneration = null;
      }
    }
  }

  show(room, received, behavior = 'smooth') {
    const byId = new Map(
      [...this.messages, ...received.slice()]
        .filter((message) => Number(message.roomId) === Number(room.id))
        .map((message) => [message.id, message]),
    );
    const fromBottom = this.container
      ? this.container.scrollHeight - this.container.scrollTop
      : 0;
    this.messages = [...byId.values()].sort((a, b) => a.id - b.id);
    // Keeps the preview in the list of chats up to date.
    room.messages = this.messages;
    requestAnimationFrame(() => {
      if (
        this.args.messageRoom !== room ||
        !this.container ||
        this.isDestroying
      ) {
        return;
      }
      const top = this.container.scrollHeight;
      this.container.scroll({
        top: behavior === 'preserve' ? top - fromBottom : top,
        behavior: behavior === 'preserve' ? 'auto' : behavior,
      });
    });
  }
}
