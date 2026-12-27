import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import poll from 'frontend/utils/poll';
import { sortedByName } from 'frontend/utils/records';

export default class UsersListComponent extends Component {
  @service store;

  @tracked searchQuery = '';
  @tracked createdRooms = [];
  @tracked downloadedRooms = [];

  constructor(owner, args) {
    super(owner, args);
    poll(this, async () => {
      const rooms = await this.store.query('messageRoom', {
        business_id: this.args.business.id,
        include: ['users'],
      });
      this.downloadedRooms = rooms.slice();
    });
  }

  get query() {
    return (this.searchQuery ?? '').toLowerCase();
  }

  get rooms() {
    const rooms = [
      ...(this.args.messageRooms?.slice() ?? []),
      ...this.createdRooms,
      ...this.downloadedRooms,
    ];
    return [...new Map(rooms.map((room) => [room.id, room])).values()];
  }

  get shownRooms() {
    const meId = this.args.me.id;
    return this.rooms
      .filter((room) =>
        room
          .safeRecipientSearchDetails(meId)
          .toLowerCase()
          .includes(this.query),
      )
      .sort(
        (a, b) =>
          b.unreads - a.unreads ||
          b.safeLastMessageDate - a.safeLastMessageDate ||
          a.safeRecipientName(meId).localeCompare(b.safeRecipientName(meId)),
      );
  }

  // The people there is no chat with yet, by role.
  get contactGroups() {
    const { me, customers, employees, managers, admins } = this.args;
    const known = new Set(
      this.rooms.map((room) => room.otherUser(me.id)?.id).concat(me.id),
    );
    const contacts = (users, role) =>
      sortedByName(
        users?.filter(
          (user) =>
            user[role] &&
            !known.has(user.id) &&
            user.searchQuery.includes(this.query),
        ),
      );
    return [
      {
        title: 'CUSTOMERS',
        users:
          me.isEmployee || me.isManager
            ? []
            : contacts(customers, 'isCustomer'),
      },
      { title: 'EMPLOYEES', users: contacts(employees, 'isEmployee') },
      { title: 'MANAGERS', users: contacts(managers, 'isManager') },
      { title: 'ADMINS', users: contacts(admins, 'isAdmin') },
    ].filter((group) => group.users.length > 0);
  }

  @action
  onRoomCreate(room) {
    this.createdRooms = [...this.createdRooms, room];
  }
}
