import Component from '@glimmer/component';
import { service } from '@ember/service';
import { action } from '@ember/object';
import { guidFor } from '@ember/object/internals';
import { tracked } from '@glimmer/tracking';
import apiUrl from 'frontend/utils/api-url';
import errorMessage from 'frontend/utils/error-message';

// Uploads an image and keeps its address in @obj, or with @multiple in a new
// image record of @imageParent.
export default class FileUploadComponent extends Component {
  @service features;
  @service session;
  @service store;

  inputId = `file-${guidFor(this)}`;

  @tracked errorMessage;
  @tracked uploading = false;

  // New owners are left alone: they are saved, with the image, by their form.
  async attach(url) {
    const { obj, multiple, imageParent, imageIdKey, imageKey, business } =
      this.args;
    if (!multiple) {
      obj.imageUrl = url;
      if (!obj.isNew) {
        await obj.save();
      }
      return;
    }
    const image = this.store.createRecord('image', {
      imageUrl: url,
      businessId: business?.id ?? null,
      [imageIdKey]: imageParent.id,
      [imageKey]: imageParent,
    });
    if (!imageParent.isNew) {
      await image.save();
    }
  }

  @action
  async upload(file) {
    this.errorMessage = null;
    this.uploading = true;
    try {
      const { access_token } = this.session.data.authenticated;
      const response = await file.upload(apiUrl('/images/upload'), {
        headers: { Authorization: `Bearer ${access_token}` },
      });
      const { url } = await response.json();
      if (!url) {
        throw new Error('Failed to upload; No URL present');
      }
      await this.attach(url);
    } catch (error) {
      console.error(error);
      this.errorMessage = errorMessage(error);
    } finally {
      this.uploading = false;
    }
  }
}
