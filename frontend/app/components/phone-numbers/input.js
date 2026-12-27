import Component from '@glimmer/component';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import createPhoneInput from 'frontend/utils/phone-input';

const VALIDATION_ERRORS = [
  'Invalid number',
  'Invalid country code',
  'Too short',
  'Too long',
  'Invalid number',
];

// A phone number with a country picker. The number goes to @object.phoneNumber
// while it is typed, and @onPhoneValidation is called when the field is left.
// Without an @object, @value is the initial number.
export default class InputPhoneNumberComponent extends Component {
  initialNumber = this.args.object
    ? this.args.object.phoneNumber
    : this.args.value;

  @tracked wasChecked = false;
  @tracked validationError = null;

  picker = null;

  @action
  setUp(input) {
    this.picker = createPhoneInput(input);
  }

  @action
  tearDown() {
    this.picker.destroy();
  }

  // Shows a number that arrives after the field, such as one copied from the
  // business, but never replaces what was typed.
  @action
  fillIn(input, [number]) {
    if (!input.value && number) {
      this.picker.setNumber(number);
    }
  }

  @action
  onInput() {
    this.validationError = null;
    if (this.args.object) {
      this.args.object.phoneNumber = this.picker.getNumber();
    }
  }

  @action
  validate({ target }) {
    if (!target.value.trim()) {
      return;
    }
    this.onInput();
    const isValid = this.picker.isValidNumber();
    if (!isValid) {
      this.validationError =
        VALIDATION_ERRORS[this.picker.getValidationError()] ??
        'Invalid phone number';
    }
    this.wasChecked = true;
    this.args.onPhoneValidation?.(
      isValid,
      this.validationError,
      this.picker.getNumber(),
    );
  }
}
