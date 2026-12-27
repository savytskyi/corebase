import 'dart:async';

import 'package:corebase/app.dart';
import 'package:corebase/requests/api_service.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:corebase/widgets/search_field.dart';
import 'package:flutter/material.dart';
import 'package:flutter_progress_hud/flutter_progress_hud.dart';
import 'package:flutter_test/flutter_test.dart';

class _Screen extends StatefulWidget {
  final Future<String?> Function() request;

  const _Screen(this.request);

  @override
  State<_Screen> createState() => _ScreenState();
}

class _ScreenState extends State<_Screen> with ScreenActions, LoadsData {
  String _data = '';

  @override
  void onReady() => _load();

  Future<void> _load() => load(widget.request, (data) => _data = data);

  @override
  Widget build(BuildContext context) => Scaffold(
        body: Column(children: [
          if (_data.isEmpty)
            ListStatus(status: loadStatus, emptyText: 'Nothing here', onRetry: _load)
          else
            Text(_data),
          TextButton(
              onPressed: () => run(widget.request, failure: 'No luck', progress: 'Working'),
              child: const Text('Run')),
        ]),
      );
}

Widget _app(Future<String?> Function() request) =>
    MaterialApp(home: ProgressHUD(child: _Screen(request)));

void main() {
  testWidgets('a failed start can be retried', (tester) async {
    var starts = 0;
    final second = Completer<bool>();
    await tester.pumpWidget(CorebaseApp(onStart: () async {
      if (starts++ == 0) throw const ApiException('offline');
      return second.future;
    }));
    await tester.pump();
    expect(find.text('The app could not start.'), findsOneWidget);

    await tester.tap(find.text('Try again'));
    await tester.pump();
    expect(starts, 2);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
  });

  testWidgets('a failed load explains itself and can be retried', (tester) async {
    var requests = 0;
    await tester.pumpWidget(_app(() async {
      if (requests++ == 0) throw const ApiException('Server is down');
      return 'Loaded';
    }));
    expect(
        find.descendant(
            of: find.byType(ListStatus), matching: find.byType(CircularProgressIndicator)),
        findsOneWidget);
    await tester.pumpAndSettle();
    expect(find.text('Server is down'), findsOneWidget);

    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('Loaded'), findsOneWidget);
  });

  testWidgets('an empty result is not shown as an error', (tester) async {
    await tester.pumpWidget(_app(() async => ''));
    await tester.pumpAndSettle();
    expect(find.text('Nothing here'), findsOneWidget);
    expect(find.text('Try again'), findsNothing);
  });

  testWidgets('a reply after the screen has closed is ignored', (tester) async {
    final reply = Completer<String?>();
    await tester.pumpWidget(_app(() => reply.future));
    await tester.pumpWidget(const SizedBox());
    reply.completeError(const ApiException('late'));
    await tester.pump();
    expect(tester.takeException(), null);
  });

  testWidgets('progress is taken down when the request fails', (tester) async {
    var requests = 0;
    final action = Completer<String?>();
    await tester.pumpWidget(_app(() => requests++ == 0 ? Future.value('Loaded') : action.future));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Run'));
    await tester.pump(const Duration(milliseconds: 500));
    // The overlay blocks the screen below while it is up.
    expect(find.text('Run').hitTestable(), findsNothing);
    expect(find.text('Working').hitTestable(), findsOneWidget);

    action.complete(null);
    await tester.pumpAndSettle();
    expect(find.text('Run').hitTestable(), findsOneWidget);
    expect(find.text('No luck'), findsOneWidget);
  });

  test('search ignores case and missing fields', () {
    expect(SearchField.matches('JAN', ['Jane', null]), true);
    expect(SearchField.matches('', [null]), true);
    expect(SearchField.matches('bob', ['Jane', null]), false);
  });
}
