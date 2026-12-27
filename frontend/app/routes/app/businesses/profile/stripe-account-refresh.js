import BusinessRoute from 'frontend/lib/business-route';

// Stripe sends an owner here when the link to its form has expired.
export default class StripeAccountRefresh extends BusinessRoute {
  requiredRole = 'isOwnerOrAbove';

  beforeModel() {
    this.router.replaceWith(
      'app.businesses.profile.verification.index',
      this.businessId,
    );
  }
}
