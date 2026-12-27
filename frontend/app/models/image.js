import Model, { attr, belongsTo } from '@ember-data/model';

export default class ImageModel extends Model {
  @attr('string') imageUrl;
  @attr('number') businessId;
  @attr('number') serviceId;
  @attr('number') userId;
  @attr('number') venueId;
  @attr('number') reviewId;
  @attr('number') uploaderId;
  @belongsTo('business', { async: true, inverse: 'images' }) business;
  @belongsTo('service', { async: true, inverse: 'images' }) service;
  @belongsTo('review', { async: true, inverse: 'images' }) review;
  @belongsTo('user', { async: true, inverse: 'images' }) user;
  @belongsTo('venue', { async: true, inverse: 'images' }) venue;

  validateAndReturnErrorIfAny() {
    return null;
  }
}
