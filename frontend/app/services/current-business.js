import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';

// The business whose pages are open, and the signed-in user's roles in it.
//
// The roles are a copy on purpose. The user record is shared by the whole store,
// and some responses (such as one's own profile) carry the roles of every
// business merged together, so the record can not answer "what am I here?".
export default class CurrentBusinessService extends Service {
  @tracked id = null;
  @tracked roles = {};

  enter(id) {
    if (this.id !== id) {
      this.roles = {};
    }
    this.id = id;
  }

  setRoles(user) {
    const { isOwner, isAdmin, isManager, isEmployee } = user ?? {};
    this.roles = { isOwner, isAdmin, isManager, isEmployee };
  }

  leave() {
    this.id = null;
    this.roles = {};
  }

  get isOwnerOrAbove() {
    return this.roles.isOwner === true;
  }

  get isAdminOrAbove() {
    return this.isOwnerOrAbove || this.roles.isAdmin === true;
  }

  get isManagerOrAbove() {
    return this.isAdminOrAbove || this.roles.isManager === true;
  }

  get isEmployeeOrAbove() {
    return this.isManagerOrAbove || this.roles.isEmployee === true;
  }
}
