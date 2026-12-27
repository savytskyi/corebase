// Where a signed-in user goes when they open `targetName`: the arguments of a
// transition, 'logout', or null to stay. Pages of the app are only for staff.
export function startPage({ user, businesses, venues }, targetName) {
  const isRoot = targetName === 'app' || targetName === 'app.index';

  if (user.isRootUser) {
    const ownsBusiness = businesses.some(
      (business) => Number(business.userId) === Number(user.id),
    );
    if (!ownsBusiness) {
      return ['app.registration.welcome', 'v1'];
    }
    if (venues.length === 0) {
      return ['app.registration.venue-details', 'v1'];
    }
    return isRoot ? ['app.businesses.index', 'v1'] : null;
  }

  const isOnlyCustomer = user.isCustomer && !user.isEmployeeOrAbove;
  if (isRoot) {
    const [business] = businesses.slice();
    return isOnlyCustomer && business
      ? ['customer.customer-home.bookings.create', business.urlHandle]
      : ['app.businesses.index', 'v1'];
  }
  return isOnlyCustomer && targetName.startsWith('app.businesses')
    ? 'logout'
    : null;
}
