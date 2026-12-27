import Model, { attr, hasMany } from '@ember-data/model';
import isValidEmail from 'frontend/utils/validators';
import { MIN_PASSWORD_LENGTH } from 'frontend/utils/validate-account';
import { identifyUser } from 'frontend/utils/analytics';

export default class UserModel extends Model {
  @attr('string') fullName;
  @attr('string') email;
  @attr('string') password;
  @attr('string') phoneNumber;
  @attr('string') passwordConfirmation;
  @attr('string') currentPassword;
  @attr('boolean') isEmailVerified;
  @attr('boolean') isPhoneVerified;
  @attr('boolean') isRootUser;
  @attr('boolean') isOwner;
  @attr('boolean') isAdmin;
  @attr('boolean') isManager;
  @attr('boolean') isEmployee;
  @attr('boolean') isCustomer;
  @attr('date') createdAt;
  @attr('date') updatedAt;
  @attr('number') tempBusinessId;
  @attr('string') imageUrl;
  @attr('string') employeeShortDescription;
  @attr('string') employeeLongDescription;
  @attr('string') stripeCustomerId;
  @attr('number') unreadRooms;

  // FILTER VALUES, ONLY AVAUILABLE ON NOTIFICATIOPNS PAGE

  @hasMany('image', { async: false, inverse: 'user' }) images;
  @hasMany('service', { inverse: 'employees', async: false }) services;
  @hasMany('messageRoom', { inverse: 'users', async: false }) messageRooms;
  @hasMany('message', { inverse: 'user', async: false }) messages;
  @hasMany('notification', { inverse: 'users', async: false }) notifications;
  @hasMany('notificationUser', { async: false, inverse: 'user' })
  notificationUsers;

  @hasMany('venue', { inverse: null, async: false }) venues;

  // Once saved. They would otherwise be sent again with every later change.
  forgetPasswords() {
    const attributes = {
      password: null,
      passwordConfirmation: null,
      currentPassword: null,
    };
    this.store.push({ data: { id: this.id, type: 'user', attributes } });
  }

  setAnalyticsData() {
    identifyUser(this, [
      'fullName',
      'email',
      'phoneNumber',
      'isRootUser',
      'isOwner',
      'isAdmin',
      'isManager',
      'isEmployee',
      'isCustomer',
      'stripeCustomerId',
    ]);
  }

  get isOwnerOrAbove() {
    return this.isOwner === true;
  }

  get isAdminOrAbove() {
    return this.isOwner === true || this.isAdmin === true;
  }

  get isManagerOrAbove() {
    return (
      this.isOwner === true || this.isAdmin === true || this.isManager === true
    );
  }

  get isEmployeeOrAbove() {
    return (
      this.isOwner === true ||
      this.isAdmin === true ||
      this.isManager === true ||
      this.isEmployee
    );
  }

  get isValidEmail() {
    return isValidEmail(this.email);
  }

  get initials() {
    if (this.fullName === null || this.fullName === undefined) {
      return '';
    }
    return this.fullName
      .split(' ')
      .map((n) => n[0])
      .join('');
  }

  validateAndReturnErrorIfAny(
    checkConfirmation,
    checkRole,
    isPhoneValid,
    phoneError,
  ) {
    if (
      checkConfirmation === true &&
      this.password !== this.passwordConfirmation
    ) {
      return "Passwords don't match";
    } else if (
      checkConfirmation === true &&
      this.password !== null &&
      this.password !== undefined &&
      this.password.length < MIN_PASSWORD_LENGTH
    ) {
      return 'Password is too short';
    } else if (
      checkConfirmation === true &&
      (this.password === null || this.password === undefined)
    ) {
      return 'Please provide a secure password';
    } else if (this.fullName == null || this.fullName.length < 3) {
      return 'Please provide the full name';
    } else if (
      this.phoneNumber !== null &&
      this.phoneNumber !== undefined &&
      !isPhoneValid
    ) {
      if (phoneError !== null && phoneError !== undefined) {
        return 'Please provide phone number (' + phoneError + ')';
      }
      return 'Please provide phone number';
    } else if (
      this.email === null ||
      this.email === undefined ||
      this.email.length < 3 ||
      !this.isValidEmail
    ) {
      return 'Please provide valid email address';
    }

    return null;
  }

  validateInvitation() {
    if (
      this.email === null ||
      this.email === undefined ||
      this.email.length < 3 ||
      !this.isValidEmail
    ) {
      return 'Please provide valid email address';
    }

    return null;
  }

  get searchQuery() {
    return (
      this.fullName +
      ' ' +
      this.email +
      ' ' +
      this.phoneNumber
    ).toLowerCase();
  }
}
