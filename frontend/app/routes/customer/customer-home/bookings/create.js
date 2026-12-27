import { discardDraft } from 'frontend/utils/booking-draft';
import { nextHour } from 'frontend/utils/booking-slots';
import CustomerRoute from 'frontend/lib/customer-route';
import { hash } from 'rsvp';

export default class CustomerBookingsCreateRoute extends CustomerRoute {
  trackingName = 'customer/booking/index.js beforeModel()';

  model() {
    return hash({
      business: this.business,
      user: this.user,

      booking: this.store.createRecord('booking', {
        businessId: this.business.id,
        ...nextHour(),
        customer: this.user,
        customerId: this.user?.id ?? null,
      }),
      employees: this.store.query('user', {
        business_id: this.business.id,
        is_employee: true,
        include: ['services', 'venues'],
      }),
      venues: this.store.query('venue', {
        business_id: this.business.id,
        include: ['services', 'employees'],
      }),
      services: this.store.query('service', {
        business_id: this.business.id,
        include: ['employees', 'venues'],
      }),

      paymentMethods: !this.session.isAuthenticated
        ? []
        : this.store.query('paymentMethod', {
            business_id: this.business.id,
          }),
    });
  }

  resetController(controller) {
    super.resetController(...arguments);
    const { booking } = controller.model;
    if (booking.isNew && !booking.isSaving) {
      discardDraft(booking);
    }
  }
}
