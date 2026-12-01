import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/data/shop.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart' show openShopFromHome, pumpApp, settle, tapText;

const landscape = Size(892, 412);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('shop rules', () {
    test('packs cost 100 EGP a game; gifts are 20% off', () {
      expect(packPrice(1), 100);
      expect(packPrice(2), 200);
      expect(packPrice(5), 500);
      expect(packPrice(1, gift: true), 80);
      expect(packPrice(5, gift: true), 400);
      expect(packListPrice(5), 500);
    });

    test('Egyptian mobile numbers with or without 0 and +20', () {
      for (final ok in [
        '01012345678',
        '010 1234 5678',
        '+201512345678',
        '1112345678',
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

  testWidgets('shop: packs, gift phone check and the coming-soon notice', (
    tester,
  ) async {
    await pumpApp(tester, size: landscape);
    await openShopFromHome(tester);

    expect(find.text('الأكثر طلبًا'), findsOneWidget);
    expect(find.text('ادفع ٢٠٠ ج.م'), findsOneWidget);

    // The gift page: a bad number is caught before anything else.
    await tester.ensureVisible(find.byKey(const ValueKey('to-gift')));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('to-gift')));
    await settle(tester);
    expect(find.text('اهدي صاحبك لعبة'), findsOneWidget);
    await tapText(tester, 'اهدي');
    await settle(tester);
    expect(find.textContaining('اكتب رقم موبايل مصري صح'), findsOneWidget);

    await tester.enterText(
      find.byKey(const ValueKey('gift-phone')),
      '010 1234 5678',
    );
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(tester);
    await tapText(tester, 'اهدي');
    await settle(tester);
    expect(find.text('الشراء جاي قريب'), findsOneWidget);
  });

  testWidgets('account: sign-in checks name and phone', (tester) async {
    await pumpApp(tester, size: landscape);
    await tapText(tester, 'حسابي');

    expect(find.text('إنت بتلعب كضيف'), findsOneWidget);
    expect(find.text('مفيش لعبة شغالة. أول لعبة هتظهر هنا.'), findsOneWidget);

    await tapText(tester, 'ابعت الكود على واتساب');
    expect(find.text('اكتب اسمك.'), findsOneWidget);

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
    expect(find.text('اكتب إيميل صحيح عشان نرد عليك.'), findsOneWidget);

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
