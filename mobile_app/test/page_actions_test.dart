import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/features/shared/form_widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart' show openShopFromHome, pumpApp, settle, tapText;

/// Each page's main action is in plain sight and says only what's true.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('shop: a short buy button, and the store card in the future', (
    tester,
  ) async {
    await pumpApp(tester, size: const Size(892, 412));
    await openShopFromHome(tester);
    expect(find.text('الشراء قريبًا'), findsOneWidget);
    // Buying isn't open: nothing "is added right away" yet.
    expect(find.textContaining('بتتضاف'), findsNothing);
    expect(find.textContaining('هتدفع بحسابك على Google Play'), findsOneWidget);
  });

  testWidgets('contact: "send" is whole on screen without scrolling', (
    tester,
  ) async {
    await pumpApp(tester, size: const Size(892, 412));
    await tapText(tester, 'المزيد');
    await tapText(tester, 'تواصل معنا');
    final send = find.byKey(const ValueKey('contact-send'));
    final panel = find.ancestor(of: send, matching: find.byType(DesignPanel));
    expect(
      tester.getRect(send).bottom,
      lessThanOrEqualTo(tester.getRect(panel.first).bottom - 4),
    );
  });

  testWidgets('contact on a small phone: the topics leave room for the form', (
    tester,
  ) async {
    await pumpApp(tester, size: const Size(640, 360));
    await tapText(tester, 'المزيد');
    await tapText(tester, 'تواصل معنا');
    expect(find.text('نوع المشكلة').hitTestable(), findsOneWidget);
  });

  testWidgets('account on a small phone: the sign-in form comes first', (
    tester,
  ) async {
    await pumpApp(tester, size: const Size(640, 360));
    await tapText(tester, 'حسابي');
    // No empty "continue" card pushing the form down.
    expect(find.text('مفيش لعبة شغالة. أول لعبة هتظهر هنا.'), findsNothing);
    // The form starts on screen, not under the fold.
    expect(
      find.byKey(const ValueKey('account-phone')).hitTestable(),
      findsOneWidget,
    );
  });
}
