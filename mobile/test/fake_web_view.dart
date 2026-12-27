import 'package:flutter/widgets.dart';
import 'package:webview_flutter_platform_interface/webview_flutter_platform_interface.dart';

/// A web view that shows nothing. Tests play the page: they look at what was [loaded] and
/// [post] what its script would.
class FakeWebViewPlatform extends WebViewPlatform {
  final loaded = <Uri>[];
  late JavaScriptChannelParams channel;
  late NavigationRequestCallback onNavigation;
  late HttpResponseErrorCallback onHttpError;
  late PageEventCallback onFinished;

  void post(String message) => channel.onMessageReceived(JavaScriptMessage(message: message));

  @override
  PlatformWebViewController createPlatformWebViewController(
          PlatformWebViewControllerCreationParams params) =>
      _Controller(this, params);

  @override
  PlatformNavigationDelegate createPlatformNavigationDelegate(
          PlatformNavigationDelegateCreationParams params) =>
      _Delegate(this, params);

  @override
  PlatformWebViewWidget createPlatformWebViewWidget(PlatformWebViewWidgetCreationParams params) =>
      _View(params);

  @override
  PlatformWebViewCookieManager createPlatformCookieManager(
          PlatformWebViewCookieManagerCreationParams params) =>
      _Cookies(params);
}

class _Controller extends PlatformWebViewController {
  final FakeWebViewPlatform page;
  _Controller(this.page, super.params) : super.implementation();

  @override
  Future<void> setJavaScriptMode(JavaScriptMode mode) async {}

  @override
  Future<void> addJavaScriptChannel(JavaScriptChannelParams params) async => page.channel = params;

  @override
  Future<void> setPlatformNavigationDelegate(PlatformNavigationDelegate handler) async {}

  @override
  Future<void> loadRequest(LoadRequestParams params) async {
    page.loaded.add(params.uri);
    WidgetsBinding.instance.addPostFrameCallback((_) => page.onFinished('${params.uri}'));
  }
}

class _Delegate extends PlatformNavigationDelegate {
  final FakeWebViewPlatform page;
  _Delegate(this.page, super.params) : super.implementation();

  @override
  Future<void> setOnNavigationRequest(NavigationRequestCallback callback) async =>
      page.onNavigation = callback;

  @override
  Future<void> setOnHttpError(HttpResponseErrorCallback callback) async =>
      page.onHttpError = callback;

  @override
  Future<void> setOnPageFinished(PageEventCallback callback) async => page.onFinished = callback;

  @override
  Future<void> setOnWebResourceError(WebResourceErrorCallback callback) async {}
}

class _View extends PlatformWebViewWidget {
  _View(super.params) : super.implementation();

  @override
  Widget build(BuildContext context) => const SizedBox.expand();
}

class _Cookies extends PlatformWebViewCookieManager {
  _Cookies(super.params) : super.implementation();
}
