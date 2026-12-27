import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import errorMessage from 'frontend/utils/error-message';
import updateCss from 'frontend/utils/update-css';

// Recolours the screenshots of the mobile app, which are SVG documents.
function previewColor(color) {
  for (const image of document.querySelectorAll('.app-preview')) {
    const svg = image.getSVGDocument();
    svg?.getElementById('pink_stroke')?.setAttribute('stroke', color);
    svg
      ?.querySelectorAll('[id^="pink_"]:not(#pink_stroke)')
      .forEach((element) => element.setAttribute('fill', color));
  }
}

export default class BusinessEditableFormComponent extends Component {
  @service currentBusiness;

  @tracked errorMessage;
  @tracked isPhoneValid = true;
  @tracked showCopiedText = false;

  @action
  copyPubUrl() {
    navigator.clipboard.writeText(this.args.business.pubBookingUrl);
    this.showCopiedText = true;
    setTimeout(() => (this.showCopiedText = false), 2000);
  }

  @action
  onCountryChange(country) {
    this.args.business.country = country.code;
  }

  @action
  onStateChange(state) {
    this.args.business.state = state;
  }

  @action
  updateUrlHandle({ target }) {
    target.value = target.value.replace(/[^a-z0-9]/gi, '');
    this.args.business.urlHandle = target.value;
  }

  @action
  onPhoneValidation(isValid) {
    this.isPhoneValid = isValid;
  }

  @action
  onColorSelected({ hex }) {
    const color = hex.slice(0, 7); // without the alpha channel
    this.args.business.mobileAppColor_1 = color;
    updateCss(this.args.business);
    previewColor(color);
  }

  @action
  async onDone() {
    const { business, showMobileData } = this.args;
    const validationError =
      business.validateAndReturnErrorIfAny(this.isPhoneValid) ??
      (showMobileData ? business.validateSecondaryAndReturnErrorIfAny() : null);
    if (validationError) {
      alert(validationError);
      return;
    }
    this.errorMessage = null;
    try {
      await business.save();
      alert('Changes were saved');
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
      alert('Failed to update the business. ' + this.errorMessage);
    }
  }
}
