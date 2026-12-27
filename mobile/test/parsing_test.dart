import 'package:corebase/models/booking.dart';
import 'package:corebase/models/business.dart';
import 'package:corebase/models/message_room.dart';
import 'package:corebase/models/service.dart';
import 'package:corebase/models/user.dart';
import 'package:corebase/models/venue.dart';
import 'package:corebase/utils/color.dart';
import 'package:corebase/utils/email_address.dart';
import 'package:corebase/utils/initials.dart';
import 'package:corebase/utils/json.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('venue addresses skip missing lines and punctuation', () {
    final venue = Venue(address1: '12 Elm St', address2: ' ', city: 'Seattle', country: 'US');
    expect(venue.fullAddress(), '12 Elm St\nSeattle\nUS');
    expect(venue.shortAddress(), '12 Elm St\nSeattle, US');
    expect(Venue().shortAddress(), isEmpty);
  });

  test('records the API trimmed or left empty still parse', () {
    expect(Booking().fromJson({'id': 1}).startAt, null);
    expect(Business().fromJson({'id': 1}).id, 1);
    expect(MessageRoom().fromJson({'id': 1}).id, 1);
    expect(Service().fromJson({'id': 1}).durationInMinutes, 0);
    expect(User().fromJson({'id': 1}).fullName, null);
    expect(Venue().fromJson({'id': 1}).timezoneName, anything);
  });

  test('numbers arrive as ints, doubles or strings', () {
    expect(jsonInt('12'), 12);
    expect(jsonInt(12.0), 12);
    expect(jsonInt(null), 0);
    expect(jsonIntOrNull('abc'), null);
    expect(jsonDouble(52), 52.0);
    expect(jsonDouble('4.5'), 4.5);
    expect(jsonDate('not a date'), null);
  });

  test('records without attributes are skipped', () {
    final record = {
      'attributes': {'id': 1},
      'relationships': {
        'users': {
          'data': [
            {'id': 2},
            {
              'attributes': {'id': 3}
            }
          ]
        }
      },
    };
    expect(jsonRecords([record, null, {'id': 4}]), [record]);
    expect(jsonRecords(null), isEmpty);
    expect(jsonRelated(record, 'users'), hasLength(1));
    expect(jsonRelated(record, 'messages'), null);
  });

  test('initials survive missing, single and oddly spaced names', () {
    expect(initialsOf('Jane Doe'), 'JD');
    expect(initialsOf('  Jane   Doe Smith '), 'JD');
    expect(initialsOf('Jane'), '##');
    expect(initialsOf(null), '##');
  });

  test('a brand colour that is not a colour is ignored', () {
    expect(HexColor.tryParse('#FF0000'), const Color(0xFFFF0000));
    expect(HexColor.tryParse('00FF00'), const Color(0xFF00FF00));
    for (final bad in ['', 'red', null]) {
      expect(HexColor.tryParse(bad), null);
    }
  });

  test('email addresses', () {
    for (final good in ['a@b.co', 'jane.doe+x@mail.example.com']) {
      expect(isValidEmail(good), true, reason: good);
    }
    for (final bad in ['', 'jane', 'jane@', 'jane@host', 'ja ne@b.co', 'a@b..co']) {
      expect(isValidEmail(bad), false, reason: bad);
    }
  });
}
