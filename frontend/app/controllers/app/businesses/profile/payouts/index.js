import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import needsCurrentPassword from 'frontend/utils/current-password';

export default class PayoutsIndexController extends Controller {
  @service features;

  @tracked newPayoutMethods = [];
  @tracked loadingRemovePayout = false;

  // Asked for once the server wants it.
  @tracked askPassword = false;
  @tracked currentPassword = '';

  get allPayouts() {
    return [
      ...(this.model.payoutMethods?.slice() ?? []),
      ...this.newPayoutMethods,
    ].filter((payout) => !payout.isDeleted);
  }

  reset() {
    this.newPayoutMethods = [];
    this.loadingRemovePayout = false;
    this.askPassword = false;
    this.currentPassword = '';
  }

  @action
  onPayoutMethodAdd(payoutMethod) {
    // Saving takes a while: by now another business may be shown.
    if (Number(payoutMethod.businessId) === Number(this.model.business.id)) {
      this.newPayoutMethods = [...this.newPayoutMethods, payoutMethod];
    }
  }

  @action
  updateCurrentPassword(event) {
    this.currentPassword = event.target.value;
  }

  @action
  async removePayout(payoutMethod) {
    this.loadingRemovePayout = true;
    try {
      const { currentPassword } = this;
      await payoutMethod.destroyRecord({ adapterOptions: { currentPassword } });
      this.askPassword = false;
      this.currentPassword = '';
    } catch (error) {
      console.error(error);
      payoutMethod.rollbackAttributes();
      this.askPassword ||= needsCurrentPassword(error);
      alert('Failed to remove payout method. ' + errorMessage(error));
    } finally {
      this.loadingRemovePayout = false;
    }
  }
}
