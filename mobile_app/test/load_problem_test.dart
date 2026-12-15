import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart'
    show openMoreFromHome, openShopFromHome, pumpApp, tapText;
import 'support/fake_api.dart';

/// Whatever couldn't load says so the same way: a heading that names what
/// failed, why, and a full-size "try again".
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  /// The heading [title] and the 48 dp button [action] are both on screen.
  void expectProblem(WidgetTester tester, String title, String action) {
    final heading = find.bySemanticsLabel(title);
    expect(heading, findsOneWidget, reason: title);
    expect(
      tester.getSemantics(heading).flagsCollection.isHeader,
      isTrue,
      reason: '$title is a heading',
    );
    final button = find.ancestor(
      of: find.text(action),
      matching: find.byWidgetPredicate(
        (w) => w is Semantics && (w.properties.button ?? false),
      ),
    );
    final size = tester.getSize(button.first);
    expect(size.height, greaterThanOrEqualTo(48), reason: action);
    expect(size.width, greaterThanOrEqualTo(48), reason: action);
  }

  for (final size in [const Size(892, 412), const Size(640, 360)]) {
    testWidgets('categories that could not load: $size', (tester) async {
      final semantics = tester.ensureSemantics();
      await pumpApp(
        tester,
        size: size,
        api: fakeApi(handler: (_) async => throw http.ClientException('off')),
      );
      await tester.tap(find.bySemanticsLabel(RegExp('الفئات')).first);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 600));
      expectProblem(tester, 'الفئات ما اتحمّلتش', 'جرّب تاني');
      expect(
        find.text('مفيش اتصال بالسيرفر. اتأكد من النت وجرّب تاني.'),
        findsOneWidget,
      );
      semantics.dispose();
    });

    testWidgets('shop prices that could not load: $size', (tester) async {
      final semantics = tester.ensureSemantics();
      await pumpApp(
        tester,
        size: size,
        api: fakeApi(
          handler: (request) async => request.url.path == '/api/v1/shop/pricing'
              ? http.Response('', 503)
              : null,
        ),
      );
      await openShopFromHome(tester);
      expectProblem(tester, 'الأسعار ما اتحمّلتش', 'جرّب تاني');
      expect(tester.takeException(), isNull);
      semantics.dispose();
    });

    testWidgets('a text page that could not load: $size', (tester) async {
      final semantics = tester.ensureSemantics();
      await pumpApp(
        tester,
        size: size,
        api: fakeApi(
          handler: (request) async =>
              request.url.path.startsWith('/api/v1/pages/')
              ? http.Response('', 503)
              : null,
        ),
      );
      await openMoreFromHome(tester);
      await tapText(tester, 'سياسة الخصوصية');
      expectProblem(tester, 'الصفحة ما فتحتش', 'جرّب تاني');
      semantics.dispose();
    });
  }
}
