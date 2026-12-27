import Ember from 'ember';

// Reports the errors that Ember catches. Without error reporting, and in tests, they
// are thrown on as if this were not here.
export function initialize(appInstance) {
  const rollbar = appInstance.lookup('service:rollbar');
  const previous = Ember.onerror;

  Ember.onerror = (error) => {
    previous?.(error);
    if (rollbar.enabled) {
      rollbar.error(error);
    }
    if (!rollbar.enabled || Ember.testing) {
      throw error;
    }
  };
}

export default { initialize };
