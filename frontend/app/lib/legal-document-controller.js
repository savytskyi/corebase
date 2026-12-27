import Controller from '@ember/controller';
import { action } from '@ember/object';
import { tracked } from '@glimmer/tracking';
import { discardChanges } from 'frontend/utils/records';

// The editors of the texts kept in a business's one legal document record.
export default class LegalDocumentController extends Controller {
  @tracked isLoading = false;
  @tracked showCopiedText = false;

  // The attribute with the public address of the text, if it has one.
  publicUrlKey = null;

  get document() {
    return this.model.legal_documents?.[0];
  }

  reset() {
    discardChanges(this.document);
    this.isLoading = false;
    this.showCopiedText = false;
  }

  @action
  copyPubUrl() {
    if (!this.document) {
      return;
    }
    navigator.clipboard.writeText(this.document[this.publicUrlKey]);
    this.showCopiedText = true;
    setTimeout(() => (this.showCopiedText = false), 2000);
  }

  @action
  async save() {
    const validationError = this.document.validateAndReturnErrorIfAny();
    if (validationError !== null) {
      alert(validationError);
      return;
    }
    this.isLoading = true;
    try {
      await this.document.save();
    } catch (error) {
      console.error(error);
      alert('Something went wrong, please try again');
    } finally {
      this.isLoading = false;
    }
  }
}
