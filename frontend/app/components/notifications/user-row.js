import Component from '@glimmer/component';

export default class UserRowComponent extends Component {
  get isSelected() {
    return this.args.selectedUsers.includes(this.args.obj.id);
  }
}
