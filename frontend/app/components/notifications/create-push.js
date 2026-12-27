import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';

export default class CreatePushComponent extends Component {
  @service features;
  @service store;

  @tracked title;
  @tracked message;
  @tracked emailSubject;
  @tracked emailBody;
  @tracked errorMessage;

  get canSend() {
    return this.features.push || this.features.email;
  }

  get missing() {
    const { email, push } = this.features;
    if (push && !this.title) {
      return 'Please specify the push notification title';
    }
    if (push && !this.message) {
      return 'Please specify the push notification message';
    }
    if (email && !this.emailSubject) {
      return 'Please specify the email subject title';
    }
    if (email && !this.emailBody) {
      return 'Please specify the email message';
    }
    return null;
  }

  @action
  async send() {
    this.errorMessage = this.missing;
    if (this.errorMessage) {
      return;
    }
    const { email, push } = this.features;
    const notification = this.store.createRecord('notification', {
      businessId: this.args.business.id,
      types: JSON.stringify(
        ['push', 'email'].filter((channel) => this.features[channel]),
      ),
      pushTitle: push ? this.title : null,
      pushMessage: push ? this.message : null,
      emailSubject: email ? this.emailSubject : null,
      emailBody: email ? this.emailBody : null,
      isPush: push,
      isEmail: email,
      isSms: false,
      userIds: JSON.stringify(this.args.users),
    });
    try {
      await notification.save();
    } catch (error) {
      console.error(error);
      notification.unloadRecord();
      this.errorMessage = errorMessage(error);
      return;
    }
    this.args.onSend(notification);
  }
}
