import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/data/shop.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart' show openShopFromHome, pumpApp, settle, tapText;

const landscape = Size(892, 412);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('shop rules', () {
    test('bundles cost 100 EGP a game, as on the website', () {
      expect(packPrice(1), 100);
      expect(packPrice(2), 200);
      expect(packPrice(5), 500);
    });

    test('Egyptian mobile numbers with or without 0 and +20', () {
      for (final ok in [
        '01012345678',
        '010 1234 5678',
        '+201512345678',
        '1112345678',
        '٠١٢٠ ١٢٣ ٤٥٦٧',
      ]) {
        expect(isEgyptianMobile(ok), isTrue, reason: ok);
      }
      for (final bad in ['', '0101234567', '01312345678', '123', 'abc']) {
        expect(isEgyptianMobile(bad), isFalse, reason: bad);
      }
    });

    test('email shape', () {
      expect(isEmail('a@b.co'), isTrue);
      expect(isEmail(' a@b.co '), isTrue);
      expect(isEmail('a@b'), isFalse);
      expect(isEmail('ab.co'), isFalse);
    });
  });

  testWidgets('shop: bundles through the store, and the coming-soon notice', (
    tester,
  ) async {
    await pumpApp(tester, size: landscape);
    await openShopFromHome(tester);

    expect(find.text('الأكثر طلبًا'), findsOneWidget);
    // In-app purchase only: the phone's store, no website payment or gifts.
    expect(find.text('اشتري من Google Play'), findsOneWidget);
    expect(find.textContaining('فوري'), findsNothing);
    expect(find.textContaining('اهدي'), findsNothing);

    // Picking a bundle changes the order.
    await tapText(tester, 'لعبة');
    expect(find.text('لعبة واحدة'), findsOneWidget);
    await tapText(tester, 'اشتري من Google Play');
    expect(find.text('الشراء جاي قريب'), findsOneWidget);
    expect(find.textContaining('Google Play جاي'), findsOneWidget);
  });

  testWidgets('account: sign-in checks name and phone', (tester) async {
    await pumpApp(tester, size: landscape);
    await tapText(tester, 'حسابي');

    expect(find.text('إنت بتلعب كضيف'), findsOneWidget);
    expect(find.text('مفيش لعبة شغالة. أول لعبة هتظهر هنا.'), findsOneWidget);

    await tapText(tester, 'ابعت الكود على واتساب');
    // The error and the field it's about scroll into view, even from
    // under the panel's fold.
    await settle(tester);
    expect(find.text('اكتب اسمك.').hitTestable(), findsOneWidget);
    expect(
      find.byKey(const ValueKey('account-name')).hitTestable(),
      findsOneWidget,
    );

    await tester.enterText(find.byKey(const ValueKey('account-name')), 'منى');
    await tester.enterText(
      find.byKey(const ValueKey('account-phone')),
      '01212345678',
    );
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(tester);
    await tapText(tester, 'ابعت الكود على واتساب');
    expect(find.text('تسجيل الدخول جاي قريب'), findsOneWidget);
  });

  testWidgets('contact: tabs and validation before the notice', (tester) async {
    await pumpApp(tester, size: landscape);
    await tapText(tester, 'كلّمنا');

    expect(find.text('نوع المشكلة'), findsOneWidget);
    await tapText(tester, 'ابعت');
    await settle(tester);
    expect(
      find.text('اكتب إيميل صحيح عشان نرد عليك.').hitTestable(),
      findsOneWidget,
    );
    expect(
      find.byKey(const ValueKey('contact-email')).hitTestable(),
      findsOneWidget,
    );

    await tester.enterText(
      find.byKey(const ValueKey('contact-email')),
      'mona@example.com',
    );
    await tester.enterText(
      find.byKey(const ValueKey('contact-message')),
      'اللعبة وقفت مني',
    );
    // A focused field keeps itself on screen; let go of it first.
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(tester);
    await tapText(tester, 'ابعت');
    expect(find.text('الإرسال جاي قريب'), findsOneWidget);
    await tapText(tester, 'تمام');

    // Feedback needs a rating or a comment, not an email.
    await tapText(tester, 'شاركنا تجربتك');
    expect(find.text('إيه رأيك في صح صح؟'), findsOneWidget);
  });
}
