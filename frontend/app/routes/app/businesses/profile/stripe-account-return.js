import BusinessRoute from 'frontend/lib/business-route';

// Where links to the form of Stripe used to lead back to.
export default class StripeAccountReturn extends BusinessRoute {
  requiredRole = 'isOwnerOrAbove';

  beforeModel() {
    this.router.replaceWith(
      'app.businesses.profile.verification.index',
      this.businessId,
    );
  }
}
