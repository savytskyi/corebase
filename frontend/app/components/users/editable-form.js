import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import needsCurrentPassword from 'frontend/utils/current-password';

export default class UserEditableFormComponent extends Component {
  @service features;
  @service router;

  @tracked errorMessage;
  @tracked showPasswordFields = false;
  @tracked isLoading = false;

  // Asked for once the server wants it.
  @tracked askPassword = false;
  @tracked currentPassword = '';

  get canEdit() {
    const { me, user } = this.args;
    return Boolean(me && user) && me.id === user.id;
  }

  get shouldShowPassword() {
    return this.args.createMode === true || this.showPasswordFields;
  }

  @action
  togglePasswordReset() {
    this.showPasswordFields = !this.showPasswordFields;
  }

  @action
  updateCurrentPassword(event) {
    this.currentPassword = event.target.value;
  }

  @action
  async save() {
    const { user, businessId, transitionTo } = this.args;
    const validationError =
      this.shouldShowPassword && user.password !== user.passwordConfirmation
        ? "Passwords don't match"
        : user.validateInvitation();
    if (validationError !== null) {
      alert(validationError);
      return;
    }
    if (businessId) {
      user.tempBusinessId = businessId;
    }
    if (this.askPassword) {
      user.currentPassword = this.currentPassword;
    }
    this.errorMessage = null;
    this.isLoading = true;
    try {
      await user.save();
      user.forgetPasswords();
      this.askPassword = false;
      this.currentPassword = '';
      await this.features.load();
      alert(
        this.args.createMode && !this.features.email
          ? 'Saved! This server does not send emails, so the invitation was not sent. The person who runs the server can look up its code.'
          : 'Saved!',
      );
      this.router.transitionTo(transitionTo);
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      this.askPassword ||= needsCurrentPassword(error);
      alert('Failed to create a new object. ' + this.errorMessage);
    } finally {
      this.isLoading = false;
    }
  }

  @action
  onCancel() {
    const { user, transitionToCancel } = this.args;
    if (user.isNew) {
      user.destroyRecord();
    } else {
      user.rollbackAttributes();
    }
    this.router.transitionTo(transitionToCancel);
  }
}
