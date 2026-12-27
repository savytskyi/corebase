import { discardDraft } from 'frontend/utils/booking-draft';
import { nextHour } from 'frontend/utils/booking-slots';
import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class BookingsCreateRoute extends BusinessRoute {
  trackingName = 'bookings/create model()';
  requiredRole = 'isEmployeeOrAbove';

  model() {
    return hash({
      business: this.business,
      user: this.user,
      booking: this.store.createRecord('booking', {
        businessId: this.businessId,
        ...nextHour(),
        paymentMethodType: 'cash',
      }),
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
  }

  resetController(controller) {
    super.resetController(...arguments);
    const { booking } = controller.model;
    if (booking.isNew && !booking.isSaving) {
      discardDraft(booking);
    }
  }
}
