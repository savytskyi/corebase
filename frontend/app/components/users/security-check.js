import Component from '@glimmer/component';
import { action } from '@ember/object';
import {
  isTurnstileEnabled,
  renderTurnstile,
  resetTurnstile,
} from 'frontend/utils/turnstile';

// The Turnstile widget shown before a code is sent to a phone, where a site key
// is configured. A token is good for one request: raise @attempt for a new one.
export default class SecurityCheckComponent extends Component {
  isEnabled = isTurnstileEnabled();
  widgetId = null;

  @action
  async render(element) {
    try {
      this.widgetId = await renderTurnstile(element, {
        onToken: this.args.onToken,
        onError: () =>
          this.args.onError('Security check failed. Please try again.'),
      });
    } catch (error) {
      console.error(error);
      this.args.onError('Unable to load security check. Please try again.');
    }
  }

  @action
  retry(element) {
    if (this.widgetId === null) {
      return this.render(element);
    }
    resetTurnstile(this.widgetId);
  }
}
