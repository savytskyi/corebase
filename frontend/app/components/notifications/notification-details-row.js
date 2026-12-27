import Component from '@glimmer/component';

export default class NotificationDetailsRow extends Component {
  get deliveryStatus() {
    const recipient = this.notificationUser;
    if (recipient?.isSent) return 'Accepted by provider';
    if (recipient?.isFailed) return recipient.error || 'Failed';
    switch (recipient?.deliveryState) {
      case 'interrupted':
        return 'Interrupted before sending. You can resend to this recipient.';
      case 'uncertain':
        return 'Delivery unknown. Check before resending.';
      case 'sending':
      case 'pending':
        return 'Pending';
      default:
        return 'Delivery status unavailable';
    }
  }

  get notificationUser() {
    const { notification, obj } = this.args;
    return notification?.notificationUsers?.find(
      ({ userId }) => String(userId) === String(obj?.id),
    );
  }
}
