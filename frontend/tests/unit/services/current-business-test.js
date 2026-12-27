import { module, test } from 'qunit';
import { setupTest } from 'frontend/tests/helpers';

module('Unit | Service | current-business', function (hooks) {
  setupTest(hooks);

  test('keeps the roles in this business when the user record changes', function (assert) {
    const service = this.owner.lookup('service:current-business');
    const user = { isManager: true, isAdmin: false };
    service.enter('1');
    service.setRoles(user);

    // Such as the response to one's own profile, with the roles of all businesses.
    user.isAdmin = true;

    assert.true(service.isManagerOrAbove);
    assert.true(service.isEmployeeOrAbove);
    assert.false(service.isAdminOrAbove);
  });

  test('forgets the roles in another business', function (assert) {
    const service = this.owner.lookup('service:current-business');
    service.enter('1');
    service.setRoles({ isOwner: true });
    service.enter('1');
    assert.true(service.isOwnerOrAbove);

    service.enter('2');
    assert.false(service.isEmployeeOrAbove);
  });
});
