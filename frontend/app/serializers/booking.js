import JSONAPISerializer from '@ember-data/serializer/json-api';
import { EmbeddedRecordsMixin } from '@ember-data/serializer/rest';
import { underscore } from '@ember/string';

export default class BookingSerializer extends JSONAPISerializer.extend(
  EmbeddedRecordsMixin,
) {
  keyForAttribute(attr) {
    return underscore(attr);
  }

  isEmbeddedRecordsMixinCompatible = true;
  attrs = {
    bookingItems: {
      serialize: 'records',
      deserialize: false,
    },
  };
}
