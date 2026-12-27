import 'package:corebase/models/booking.dart';
import 'package:corebase/models/booking_item.dart';
import 'package:corebase/models/business.dart';
import 'package:corebase/models/faq.dart';
import 'package:corebase/models/image.dart';
import 'package:corebase/models/legal_document.dart';
import 'package:corebase/models/message.dart';
import 'package:corebase/models/message_room.dart';
import 'package:corebase/models/notification.dart';
import 'package:corebase/models/payment_method.dart';
import 'package:corebase/models/review.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/transaction.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:hive/hive.dart';

/// The on-device cache of API records, one Hive box per model.
class LocalStorage {
  /// Hive itself must be initialised first. Can be called again.
  static Future<void> open() async {
    // A box is read with every adapter in place, so register them all first.
    final openers = [
      _register(Booking.boxName, BookingAdapter()),
      _register(BookingItem.boxName, BookingItemAdapter()),
      _register(Business.boxName, BusinessAdapter()),
      _register(ImageObject.boxName, ImageObjectAdapter()),
      _register(Review.boxName, ReviewAdapter()),
      _register(Service.boxName, ServiceAdapter()),
      _register(User.boxName, UserAdapter()),
      _register(Venue.boxName, VenueAdapter()),
      _register(PaymentMethod.boxName, PaymentMethodAdapter()),
      _register(Transaction.boxName, TransactionAdapter()),
      _register(LegalDocument.boxName, LegalDocumentAdapter()),
      _register(Faq.boxName, FaqAdapter()),
      _register(Message.boxName, MessageAdapter()),
      _register(MessageRoom.boxName, MessageRoomAdapter()),
      _register(Notification.boxName, NotificationAdapter()),
    ];
    for (final open in openers) {
      await open();
    }
  }

  static Future<void> Function() _register<T>(String boxName, TypeAdapter<T> adapter) {
    if (!Hive.isAdapterRegistered(adapter.typeId)) Hive.registerAdapter<T>(adapter);
    return () => Hive.openBox<T>(boxName);
  }
}
