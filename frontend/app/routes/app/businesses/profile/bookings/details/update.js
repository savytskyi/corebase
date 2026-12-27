import BusinessRoute from 'frontend/lib/business-route';
import { discardDraft, draftOf } from 'frontend/utils/booking-draft';
import { hash } from 'rsvp';

const DETAILS = 'app.businesses.profile.bookings.details';

export default class BookingsProfileUpdateRoute extends BusinessRoute {
  trackingName = 'bookings/update model()';
  requiredRole = 'isEmployeeOrAbove';

  async model() {
    const { booking_id } = this.paramsFor(DETAILS);
    const { booking, ...choices } = await hash({
      // As it is now: somebody else may have changed it since it was listed.
      booking: this.store.findRecord('booking', booking_id, { reload: true }),
      employees: this.store.query('user', {
        business_id: this.businessId,
        is_employee: true,
        include: ['services', 'venues'],
      }),
      customers: this.store.query('user', {
        business_id: this.businessId,
        is_customer: true,
      }),
      venues: this.store.query('venue', {
        business_id: this.businessId,
        include: ['services', 'employees'],
      }),
      services: this.store.query('service', {
        business_id: this.businessId,
        include: ['employees', 'venues'],
      }),
    });
    return {
      ...choices,
      business: this.business,
      booking,
      draft: draftOf(this.store, booking),
    };
  }

  afterModel({ booking, draft }) {
    if (booking.cancelledAt) {
      discardDraft(draft);
      this.router.transitionTo(`${DETAILS}.profile`, booking.id);
    }
  }

  resetController(controller) {
    super.resetController(...arguments);
    discardDraft(controller.model.draft);
  }
}
