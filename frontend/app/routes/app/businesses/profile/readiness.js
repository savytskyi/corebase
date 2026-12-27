import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class ReadinessRoute extends BusinessRoute {
  model() {
    return hash({
      business: this.business,
      user: this.user,

      venues: this.store.query('venue', { business_id: this.businessId }),
      services: this.store.query('service', { business_id: this.businessId }),
      legal_documents: this.store.query('legal_document', {
        business_id: this.businessId,
      }),
      faqs: this.store.query('faq', {
        business_id: this.businessId,
      }),
      employees: this.store.query('user', {
        business_id: this.businessId,
        is_employee: true,
      }),
      employeeSchedules: this.store.query('employeeSchedule', {
        business_id: this.businessId,
      }),
      managers: this.store.query('user', {
        business_id: this.businessId,
        is_manager: true,
      }),
      paymentMethods: this.store.query('paymentMethod', {
        business_id: this.businessId,
      }),
      payoutMethods: this.store.query('payoutMethod', {
        business_id: this.businessId,
      }),
    });
  }
}
