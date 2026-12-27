import { module, test } from 'qunit';
import { startPage } from 'frontend/utils/start-page';

const owner = { id: '1', isRootUser: true, isEmployeeOrAbove: true };
const employee = { id: '2', isEmployeeOrAbove: true, isCustomer: true };
const customer = { id: '3', isCustomer: true, isEmployeeOrAbove: false };
const businesses = [{ userId: 1, urlHandle: 'fresh' }];
const venues = [{}];

module('Unit | Utility | start-page', function () {
  test('an owner finishes the registration first', function (assert) {
    assert.deepEqual(startPage({ user: owner, businesses: [], venues: [] }), [
      'app.registration.welcome',
      'v1',
    ]);
    assert.deepEqual(startPage({ user: owner, businesses, venues: [] }), [
      'app.registration.venue-details',
      'v1',
    ]);
    assert.deepEqual(startPage({ user: owner, businesses, venues }, 'app'), [
      'app.businesses.index',
      'v1',
    ]);
  });

  test('staff stay on the page they opened', function (assert) {
    const target = 'app.businesses.profile.bookings.index';

    assert.strictEqual(
      startPage({ user: owner, businesses, venues }, target),
      null,
    );
    assert.strictEqual(
      startPage({ user: employee, businesses, venues }, target),
      null,
    );
  });

  test('a customer is kept out of the staff pages', function (assert) {
    const data = { user: customer, businesses, venues };

    assert.deepEqual(startPage(data, 'app'), [
      'customer.customer-home.bookings.create',
      'fresh',
    ]);
    assert.strictEqual(startPage(data, 'app.businesses.index'), 'logout');
  });
});
