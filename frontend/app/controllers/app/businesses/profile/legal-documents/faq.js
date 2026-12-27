import Controller from '@ember/controller';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import { discardChanges } from 'frontend/utils/records';

export default class LegalDocumentsFaqController extends Controller {
  @service store;

  @tracked newFaqs = [];
  @tracked newFaqQuestion;
  @tracked newFaqAnswer;
  @tracked isLoading = false;

  get allFaqs() {
    return [...(this.model.faqs?.slice() ?? []), ...this.newFaqs];
  }

  reset() {
    this.allFaqs.forEach(discardChanges);
    this.newFaqs = [];
    this.newFaqQuestion = '';
    this.newFaqAnswer = '';
    this.isLoading = false;
  }

  @action
  async create() {
    const { model } = this;
    const faq = this.store.createRecord('faq', {
      answer: this.newFaqAnswer,
      question: this.newFaqQuestion,
      businessId: model.business.id,
    });
    const validationError = faq.validateAndReturnErrorIfAny();
    if (validationError !== null) {
      faq.unloadRecord();
      alert(validationError);
      return;
    }
    this.isLoading = true;
    try {
      await faq.save();
      if (model === this.model) {
        this.newFaqs = [...this.newFaqs, faq];
        this.newFaqAnswer = '';
        this.newFaqQuestion = '';
      }
    } catch (error) {
      console.error(error);
      faq.unloadRecord();
      alert(
        'Failed to save the FAQ. Please check all the input data and try again',
      );
    } finally {
      this.isLoading = false;
    }
  }
}
