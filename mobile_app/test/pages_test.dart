import 'support/fake_api.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/api/problems.dart';
import 'package:http/http.dart' as http;
import 'dart:convert';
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

  testWidgets('contact: checks the form, then sends it to the inbox', (
    tester,
  ) async {
    final sent = <(String?, Map<String, dynamic>)>[];
    final api = fakeApi(
      handler: (request) async {
        if (request.url.path != '/api/v1/contact') return null;
        sent.add((
          request.headers['idempotency-key'],
          jsonDecode(request.body) as Map<String, dynamic>,
        ));
        // The first try finds the server down; the retry gets through.
        return sent.length == 1
            ? http.Response(
                jsonEncode({'code': 'SERVICE_UNAVAILABLE', 'status': 503}),
                503,
                headers: {'content-type': 'application/problem+json'},
              )
            : http.Response(
                jsonEncode({
                  'id': 'msg-1',
                  'receivedAt': '2026-12-04T10:00:00.000Z',
                }),
                200,
                headers: {'content-type': 'application/json'},
              );
      },
    );
    await pumpApp(tester, size: landscape, api: api);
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
    expect(sent, isEmpty);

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
    await settle(tester);
    // The server's answer shows on the form; nothing pretends it went.
    expect(find.text('وصلتنا رسالتك'), findsNothing);
    expect(
      find.text(problemMessage(LangController(), 'SERVICE_UNAVAILABLE', 503)),
      findsOneWidget,
    );

    await tapText(tester, 'ابعت');
    await settle(tester);
    expect(find.text('وصلتنا رسالتك'), findsOneWidget);
    expect(sent, hasLength(2));
    // The retry is the same message: the same key, so never stored twice.
    expect(sent[1].$1, isNotNull);
    expect(sent[1].$1, sent[0].$1);
    expect(sent[1].$2, {
      'kind': 'support',
      'email': 'mona@example.com',
      'reason': 'technical',
      'message': 'اللعبة وقفت مني',
    });
    await tapText(tester, 'تمام');
    // Sent: the message is cleared for the next one.
    expect(find.text('اللعبة وقفت مني'), findsNothing);

    // Feedback needs a rating or a comment, not an email.
    await tapText(tester, 'شاركنا تجربتك');
    expect(find.text('إيه رأيك في صح صح؟'), findsOneWidget);
  });
}
