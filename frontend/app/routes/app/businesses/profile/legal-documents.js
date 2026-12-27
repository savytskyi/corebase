import BusinessRoute from 'frontend/lib/business-route';
import { hash } from 'rsvp';

export default class LegalDocumentsRoute extends BusinessRoute {
  currentPage = 'Legal Documents';
  model() {
    return hash({
      legal_documents: this.store.query('legal_document', {
        business_id: this.businessId,
      }),
      faqs: this.store.query('faq', {
        business_id: this.businessId,
      }),

      business: this.business,
      user: this.user,
    });
  }
}
