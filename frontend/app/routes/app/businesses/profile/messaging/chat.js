import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class MessagingChatRouter extends BusinessRoute {
  trackingName = 'notifications/index model()';
  currentPage = 'Messages';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    let { room_id } = this.paramsFor('app.businesses.profile.messaging.chat');

    return hash({
      user: this.user,
      business: this.business,
      messageRoom: this.store.findRecord('messageRoom', room_id),
    });
  }
}
