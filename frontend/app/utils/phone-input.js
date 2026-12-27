import ENV from 'frontend/config/environment';

async function visitorCountry(token) {
  try {
    const response = await fetch(
      `https://ipinfo.io/json?token=${encodeURIComponent(token)}`,
      { headers: { Accept: 'application/json' } },
    );
    const { country } = await response.json();
    return country || 'us';
  } catch (error) {
    console.error(error);
    return 'us';
  }
}

// Turns an input into one with a country picker (vendor/intl_tel_input). The
// visitor's country is looked up only where an ipinfo token is configured.
export default function createPhoneInput(input) {
  const token = ENV.APP.ipinfo_token;
  return window.intlTelInput(input, {
    hiddenInput: 'full_phone',
    utilsScript: '/assets/js/intl_tel_input_utils.js',
    initialCountry: token ? 'auto' : 'us',
    geoIpLookup: (callback) => visitorCountry(token).then(callback),
  });
}
