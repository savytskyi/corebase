import { initializeApp } from '@firebase/app';
import {
  getAnalytics,
  logEvent,
  setUserId,
  setUserProperties,
} from '@firebase/analytics';
import mixpanel from 'mixpanel-browser';
import ENV from 'frontend/config/environment';
import loadScript from 'frontend/utils/load-script';

// Every provider is optional: unconfigured ones are never initialised or called.
let initialised = false;
let firebaseAnalytics = null;
let mixpanelEnabled = false;

function initMetaPixel(pixelId) {
  if (!window.fbq) {
    const fbq = function () {
      if (fbq.callMethod) {
        fbq.callMethod(...arguments);
      } else {
        fbq.queue.push(arguments);
      }
    };
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = '2.0';
    fbq.queue = [];
    window.fbq = window._fbq = fbq;
    loadScript('https://connect.facebook.net/en_US/fbevents.js').catch(
      () => {},
    );
  }
  window.fbq('init', pixelId);
  window.fbq('track', 'PageView');
}

function initAnalytics() {
  if (initialised) {
    return;
  }
  initialised = true;

  const { firebase_config, mixpanel_token, mixpanel_api_host, meta_pixel_id } =
    ENV.APP;

  if (firebase_config) {
    firebaseAnalytics = getAnalytics(initializeApp(firebase_config));
  }
  if (mixpanel_token) {
    const options = { debug: false };
    if (mixpanel_api_host) {
      options.api_host = mixpanel_api_host;
    }
    mixpanel.init(mixpanel_token, options);
    mixpanelEnabled = true;
  }
  if (meta_pixel_id) {
    initMetaPixel(meta_pixel_id);
  }
}

function track(sendToAnalytics, rollbar, eventMain, eventSecondary, data) {
  const event = eventMain + ': ' + eventSecondary;

  // log to crashlytics (crash logs should have as much data as possible):
  if (rollbar !== null && rollbar !== undefined) {
    rollbar.info(event, data);
  }

  if (sendToAnalytics) {
    const payload = { ...data, Route: eventSecondary };
    if (firebaseAnalytics) {
      logEvent(firebaseAnalytics, event, payload);
    }
    if (mixpanelEnabled) {
      mixpanel.track(event, payload);
    }
    if (ENV.APP.meta_pixel_id && window.fbq) {
      window.fbq('trackCustom', event, payload);
    }
  }
}

const MIXPANEL_PROFILE_KEYS = {
  email: '$email',
  phoneNumber: '$phone_number',
  fullName: '$name',
};

function identifyUser(user, keys) {
  if (firebaseAnalytics) {
    setUserId(firebaseAnalytics, user.id.toString());
  }
  if (mixpanelEnabled) {
    mixpanel.identify(user.id.toString());
  }
  keys.forEach((key) => {
    const value = user.get(key);
    // Contact details go to Mixpanel only, as .env.example says.
    if (firebaseAnalytics && key.startsWith('is')) {
      setUserProperties(firebaseAnalytics, { [key]: value });
    }
    if (mixpanelEnabled) {
      mixpanel.people.set({ [MIXPANEL_PROFILE_KEYS[key] || key]: value });
    }
  });
}

export { track, initAnalytics, identifyUser };
