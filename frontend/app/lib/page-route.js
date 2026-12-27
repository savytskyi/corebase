import Route from '@ember/routing/route';
import { service } from '@ember/service';
import { track } from 'frontend/utils/analytics';
import { discardChanges } from 'frontend/utils/records';

// What every page of the app has in common: its services, a tracking event and
// the scroll position. Routes without a model hook inherit their parent's model.
export default class PageRoute extends Route {
  @service store;
  @service router;
  @service session;
  @service rollbar;

  trackingName = null;
  // The key of the record in the model that the page changes in place, if any.
  edits = null;

  activate() {
    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
  }

  // There is one controller per page, whatever record or business it shows. Those
  // with a state of their own have a `reset` that forgets it. Also called when the
  // page stays and its model changes; the controller still has the old one then.
  resetController(controller) {
    if (this.edits) {
      discardChanges(controller.model?.[this.edits]);
    }
    controller.reset?.();
  }

  trackVisit() {
    if (this.trackingName) {
      track(true, this.rollbar, 'Router', this.trackingName);
    }
  }
}
