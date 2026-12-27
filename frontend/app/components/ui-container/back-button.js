import Component from '@glimmer/component';

export default class BackButtonComponent extends Component {
  goBack = () => history.back();
}
