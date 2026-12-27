import Component from '@glimmer/component';

export default class MessageBubbleComponent extends Component {
  get isMe() {
    return String(this.args.msg.userId) === String(this.args.user.id);
  }
}
