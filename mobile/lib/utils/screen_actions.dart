import 'package:corebase/utils/analytics.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:flutter/material.dart';
import 'package:flutter_progress_hud/flutter_progress_hud.dart';

/// What every screen needs around its requests: a one-off start hook, progress,
/// error messages, and never touching a screen the user has already left.
mixin ScreenActions<T extends StatefulWidget> on State<T> {
  static int _overlays = 0;

  /// Whether an overlay blocks the screen, which then can not be left either.
  static bool get isBlocked => _overlays > 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) onReady();
    });
  }

  /// Runs once, after the first frame. Route arguments are available.
  void onReady() {}

  A routeArguments<A>() => ModalRoute.of(context)!.settings.arguments as A;

  void showMessage(String message) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  void hideKeyboard() {
    final focus = FocusScope.of(context);
    if (!focus.hasPrimaryFocus) focus.unfocus();
  }

  /// Runs [request] and returns its result, or null once the failure has been
  /// reported or the screen is gone. [progress] shows a blocking overlay.
  Future<R?> run<R extends Object>(
    Future<R?> Function() request, {
    required String failure,
    String? progress,
  }) async {
    final overlay = progress == null ? null : ProgressHUD.of(context);
    if (overlay != null) {
      _overlays++;
      overlay.showWithText(progress ?? '');
    }
    try {
      final result = await request();
      if (result == null) showMessage(failure);
      return mounted ? result : null;
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
      showMessage(errorMessage(e));
      return null;
    } finally {
      if (overlay != null) {
        _overlays--;
        overlay.dismiss();
      }
    }
  }
}

/// For screens built around one request, shown with ListStatus.
mixin LoadsData<T extends StatefulWidget> on ScreenActions<T> {
  LoadStatus loadStatus = LoadStatus.loading;

  /// Runs [request] and hands its result to [onData] inside setState.
  Future<void> load<R extends Object>(
      Future<R?> Function() request, void Function(R data) onData) async {
    setState(() => loadStatus = LoadStatus.loading);
    try {
      final data = await request();
      if (!mounted) return;
      setState(() {
        if (data != null) onData(data);
        loadStatus = data == null ? LoadStatus.failed : LoadStatus.done;
      });
    } catch (e, stack) {
      Analytics.logCrash(e, stack);
      if (!mounted) return;
      setState(() => loadStatus = LoadStatus.failed);
      showMessage(errorMessage(e));
    }
  }
}

/// Dart's own exceptions prefix their text with "Exception: ".
String errorMessage(Object error) => error.toString().replaceFirst(RegExp(r'^Exception: '), '');
