import 'dart:convert';

import 'package:corebase/utils/analytics.dart';
import 'package:corebase/utils/app_config.dart';
import 'package:corebase/utils/app_text_styles.dart';
import 'package:corebase/utils/features.dart';
import 'package:corebase/utils/screen_actions.dart';
import 'package:corebase/widgets/banner.dart';
import 'package:corebase/widgets/custom_back_button.dart';
import 'package:corebase/widgets/list_status.dart';
import 'package:flutter/material.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';

/// The check (Cloudflare Turnstile) that the server wants before it sends a text
/// message. It only exists as a web page, which the server has at `security-check`.
/// The screen returns the token of the check, or null when the user goes back.
class SecurityCheckScreen extends StatefulWidget {
  const SecurityCheckScreen({super.key});

  /// Asks the user to pass the check, if the server wants one, and hands the token to
  /// [send]. A token works once: every message takes a new check. Returns null when the
  /// user went back instead.
  static Future<R?> before<R>(
      BuildContext context, Future<R?> Function(String? token) send) async {
    await Features.ensureLoaded();
    if (!Features.securityCheck) return send(null);
    if (!context.mounted) return null;
    final token = await Navigator.push<String>(
        context, MaterialPageRoute(builder: (_) => const SecurityCheckScreen()));
    return token == null ? null : send(token);
  }

  @override
  State<SecurityCheckScreen> createState() => _SecurityCheckScreenState();
}

class _SecurityCheckScreenState extends State<SecurityCheckScreen> with ScreenActions {
  static final _page = Uri.parse('${AppConfig.apiBaseUrl}security-check');
  static const _turnstileHost = 'challenges.cloudflare.com';

  late final WebViewController _controller;
  var _status = LoadStatus.loading;
  bool _isDone = false;

  @override
  void initState() {
    super.initState();
    _controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..addJavaScriptChannel('SecurityCheck', onMessageReceived: _onMessage)
      ..setNavigationDelegate(NavigationDelegate(
        onNavigationRequest: _onNavigation,
        onPageFinished: (_) => _set(LoadStatus.done),
        onHttpError: (error) {
          if (error.request?.uri == _page) _fail();
        },
        onWebResourceError: (error) {
          if (error.isForMainFrame ?? false) _fail();
        },
      ));
    _allowTurnstileCookies();
  }

  @override
  void onReady() {
    Analytics.track('Security Check Screen: build');
    _load();
  }

  /// Cloudflare asks for this. Android refuses them otherwise.
  void _allowTurnstileCookies() {
    final controller = _controller.platform;
    final cookies = WebViewCookieManager().platform;
    if (controller is AndroidWebViewController && cookies is AndroidWebViewCookieManager) {
      cookies.setAcceptThirdPartyCookies(controller, true);
    }
  }

  void _load() {
    setState(() => _status = LoadStatus.loading);
    _controller.loadRequest(_page);
  }

  // A page that failed also finishes.
  void _set(LoadStatus status) {
    if (mounted && _status == LoadStatus.loading) setState(() => _status = status);
  }

  void _fail() {
    if (mounted) setState(() => _status = LoadStatus.failed);
  }

  /// The check stays on its page; it is no browser.
  NavigationDecision _onNavigation(NavigationRequest request) {
    final uri = Uri.tryParse(request.url);
    final isAllowed = uri == _page ||
        (!request.isMainFrame && (uri?.scheme == 'about' || uri?.host == _turnstileHost));
    return isAllowed ? NavigationDecision.navigate : NavigationDecision.prevent;
  }

  void _onMessage(JavaScriptMessage message) {
    if (!mounted || _isDone) return;
    Object? token;
    try {
      final json = jsonDecode(message.message);
      if (json is Map) token = json['token'];
    } on FormatException {
      // Counts as a failure.
    }
    if (token is String && token.isNotEmpty) {
      _isDone = true;
      Navigator.pop(context, token);
    } else {
      Analytics.log('Security check failed: ${message.message}');
      _fail();
    }
  }

  @override
  Widget build(BuildContext context) {
    return wrapWithBanner(
      Scaffold(
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const BackHeader(title: 'Security check'),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 25),
              child: Text('Please complete this check, and we will send you the code.',
                  style: AppTextStyles.subtitle),
            ),
            if (_status != LoadStatus.done)
              ListStatus(status: _status, emptyText: '', onRetry: _load),
            Expanded(
              child: Offstage(
                offstage: _status == LoadStatus.failed,
                child: WebViewWidget(controller: _controller),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
