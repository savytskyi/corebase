import 'package:corebase/utils/analytics.dart';
import 'package:flutter/services.dart';
import 'package:flutter_email_sender/flutter_email_sender.dart';

/// Opens the mail app with a draft. Returns what went wrong, if anything.
Future<String?> composeEmail({
  required String recipient,
  required String subject,
  required String body,
}) async {
  try {
    await FlutterEmailSender.send(Email(body: body, subject: subject, recipients: [recipient]));
    return null;
  } on PlatformException catch (e, stack) {
    Analytics.logCrash(e, stack);
    return e.code == 'not_available'
        ? 'Could not find any working email applications (or email accounts) on the current device.'
        : e.message ?? 'Could not open the email application.';
  }
}
