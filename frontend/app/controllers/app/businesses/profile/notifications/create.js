import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import moment from 'moment-timezone';
import errorMessage from 'frontend/utils/error-message';
import queryAll from 'frontend/utils/query-all';

const USER_TYPES = [
  { type: 'customer', title: 'Customer', page: 'users' },
  { type: 'employee', title: 'Employee', page: 'employees' },
  { type: 'manager', title: 'Manager', page: 'managers' },
  { type: 'admin', title: 'Admin', page: 'admins' },
];

const conditions = (equal, less, more) => [
  { condition: '=', title: equal },
  { condition: '<', title: less },
  { condition: '>', title: more },
];
const AMOUNTS = conditions('Equal to', 'Less than', 'More than');
const DAYS_AGO = conditions(
  'X days ago',
  'More than X days ago',
  'Less than X days ago',
);
const DATES = conditions(
  'On selected date',
  'Before the date',
  'After the date',
);

// `key` is the name of the filter in the API.
const CUSTOMER_FILTERS = [
  {
    key: 'bookings',
    title: 'Bookings Number:',
    valueTitle: 'Number:',
    conditions: AMOUNTS,
  },
  {
    key: 'spendings',
    title: 'Spendings:',
    valueTitle: 'Total:',
    conditions: AMOUNTS,
  },
  {
    key: 'first_visit',
    title: 'First Visit:',
    valueTitle: 'Days Number:',
    conditions: DAYS_AGO,
  },
  {
    key: 'last_visit',
    title: 'Last Visit:',
    valueTitle: 'Days Number:',
    conditions: DAYS_AGO,
  },
  {
    key: 'birthdate',
    title: 'Birthday:',
    valueTitle: 'Date:',
    conditions: DATES,
    isDate: true,
  },
];

// Staff are picked from a list; customers are looked up with filters first.
export default class NotificationsCreateController extends Controller {
  @service router;
  @service store;

  userTypes = USER_TYPES;

  @tracked errorMessage;
  @tracked isLoading = false;
  @tracked selectedUserType = null;
  @tracked users = [];
  @tracked selectedUsers = [];
  // { [key]: { condition, value } }
  @tracked chosen = {};

  get filters() {
    return CUSTOMER_FILTERS.map((filter) => ({
      ...filter,
      ...this.chosen[filter.key],
    }));
  }

  get showAdditionalFilters() {
    return this.selectedUserType?.type === 'customer';
  }

  get userRoute() {
    return `app.businesses.profile.${this.selectedUserType.page}.details.profile`;
  }

  // Another visit, maybe for another business, starts with nobody chosen.
  reset() {
    this.errorMessage = null;
    this.selectedUserType = null;
    this.users = [];
    this.selectedUsers = [];
    this.chosen = {};
  }

  @action
  updateUserType(userType) {
    this.selectedUserType = userType;
    this.users = [];
    this.selectedUsers = [];
    if (userType.type !== 'customer') {
      return this.findUsers();
    }
  }

  @action
  setCondition(key, condition) {
    this.chosen = {
      ...this.chosen,
      [key]: { ...this.chosen[key], condition },
    };
  }

  @action
  setValue(key, value) {
    this.chosen = { ...this.chosen, [key]: { ...this.chosen[key], value } };
  }

  @action
  setText(key, event) {
    this.setValue(key, event.target.value);
  }

  @action
  setDate(key, day) {
    this.setValue(key, day ? moment(day).format('YYYY-MM-DD') : null);
  }

  @action
  findCustomers() {
    const filter = {};
    for (const [key, { condition, value }] of Object.entries(this.chosen)) {
      if (condition && value) {
        filter[key] = { condition: condition.condition, value };
      }
    }
    if (Object.keys(filter).length === 0) {
      alert('Please add filter parameters');
      return;
    }
    return this.findUsers({ user_filter: filter });
  }

  async findUsers(filter) {
    const userType = this.selectedUserType;
    this.errorMessage = null;
    this.isLoading = true;
    try {
      const users = await queryAll(this.store, 'user', {
        business_id: this.model.business.id,
        [`is_${userType.type}`]: true,
        ...filter,
      });
      // Another type may have been picked in the meantime.
      if (this.selectedUserType === userType) {
        this.users = users;
        // Nobody is notified who is not on the list any more.
        const shown = new Set(users.map(({ id }) => id));
        this.selectedUsers = this.selectedUsers.filter((id) => shown.has(id));
      }
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
    } finally {
      this.isLoading = false;
    }
  }

  @action
  onRowCheck(id) {
    this.selectedUsers = this.selectedUsers.includes(id)
      ? this.selectedUsers.filter((selected) => selected !== id)
      : [...this.selectedUsers, id];
  }

  @action
  onSend(notification) {
    this.router.transitionTo(
      'app.businesses.profile.notifications.details.profile',
      notification.id,
    );
  }
}
