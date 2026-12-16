import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sahsah_mobile/core/api/problems.dart';
import 'package:sahsah_mobile/core/api/wire.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/data/shop.dart';
import 'package:sahsah_mobile/features/home/promo_banner.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart'
    show openMoreFromHome, openShopFromHome, pumpApp, settle, tapText;
import 'support/fake_api.dart';

const landscape = Size(892, 412);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  group('shop rules', () {
    test('prices are read from the server, discounts included', () {
      final pricing = ShopPricing.fromJson({
        'bundleQuantities': [7, 1],
        'bundles': [
          {'quantity': 7, 'priceMinor': 54050},
          {'quantity': 1},
        ],
        'quotes': [
          {'quantity': 1, 'totalMinor': 12000},
          {'quantity': 7, 'totalMinor': 54050},
        ],
      });
      expect(pricing.bundles, [7, 1]);
      expect(pricing.totals[1], 120);
      expect(pricing.totals[7], 540.5);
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

    // Prices come from the server; no bundle is called "most popular"
    // because the server doesn't mark one.
    expect(find.text('١٠٠ ج.م'), findsWidgets);
    expect(find.text('الأكثر طلبًا'), findsNothing);
    // In-app purchase only: the phone's store, no website payment or gifts.
    // Buying isn't open yet, and the button says so.
    expect(find.text('الشراء قريبًا'), findsOneWidget);
    expect(find.textContaining('فوري'), findsNothing);
    expect(find.textContaining('اهدي'), findsNothing);

    // Picking a bundle changes the order.
    await tapText(tester, 'لعبة');
    expect(find.text('لعبة واحدة'), findsOneWidget);
    await tapText(tester, 'الشراء قريبًا');
    expect(find.text('الشراء جاي قريب'), findsOneWidget);
    expect(find.textContaining('Google Play جاي'), findsOneWidget);
  });

  testWidgets('shop: no made-up prices when the server is out of reach', (
    tester,
  ) async {
    var down = true;
    await pumpApp(
      tester,
      size: landscape,
      api: fakeApi(
        handler: (request) async =>
            down && request.url.path == '/api/v1/shop/pricing'
            ? http.Response('', 503)
            : null,
      ),
    );
    await openShopFromHome(tester);

    expect(find.text('الأسعار ما اتحمّلتش'), findsOneWidget);
    expect(find.textContaining('ج.م'), findsNothing);

    down = false;
    await tapText(tester, 'جرّب تاني');
    expect(find.byKey(const ValueKey('pack-5')), findsOneWidget);
    expect(find.text('٥٠٠ ج.م'), findsWidgets);
  });

  testWidgets('account: sign-in checks name and phone', (tester) async {
    await pumpApp(tester, size: landscape);
    await tapText(tester, 'حسابي');

    expect(find.text('إنت بتلعب كضيف'), findsOneWidget);
    expect(find.text('مفيش لعبة شغالة. أول لعبة هتظهر هنا.'), findsOneWidget);

    // Logging in asks for the number alone.
    expect(find.byKey(const ValueKey('account-name')), findsNothing);
    await tapText(tester, 'ابعت الكود على واتساب');
    await settle(tester);
    expect(
      find.textContaining('رقم موبايل مصري مش صح').hitTestable(),
      findsOneWidget,
    );

    await tapText(tester, 'حساب جديد');
    expect(find.textContaining('رقم موبايل مصري مش صح'), findsNothing);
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
    await tapText(tester, 'المزيد');
    await tapText(tester, 'تواصل معنا');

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
    // The phone is optional, but a wrong one is caught before sending.
    await tester.enterText(find.byKey(const ValueKey('contact-phone')), '0123');
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(tester);
    await tapText(tester, 'ابعت');
    await settle(tester);
    expect(
      find
          .text('رقم موبايل مصري مش صح. مثال: \u20660120 000 0000\u2069')
          .hitTestable(),
      findsOneWidget,
    );
    expect(sent, isEmpty);
    await tester.enterText(
      find.byKey(const ValueKey('contact-phone')),
      '٠١٠ ١٢٣٤ ٥٦٧٨',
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
      'phone': '+201012345678',
      'reason': 'technical',
      'message': 'اللعبة وقفت مني',
    });
    await tapText(tester, 'تمام');
    // Sent: the message is cleared for the next one.
    expect(find.text('اللعبة وقفت مني'), findsNothing);

    // Without a phone, the message goes without one.
    await tester.enterText(find.byKey(const ValueKey('contact-phone')), '');
    await tester.enterText(
      find.byKey(const ValueKey('contact-message')),
      'الصوت مش شغال',
    );
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(tester);
    await tapText(tester, 'ابعت');
    await settle(tester);
    expect(sent.last.$2.containsKey('phone'), isFalse);
    await tapText(tester, 'تمام');

    // Feedback needs a rating or a comment, not an email.
    await tapText(tester, 'شاركنا تجربتك');
    expect(find.text('إيه رأيك في صح صح؟'), findsOneWidget);
  });

  http.Response ok(Object body) => http.Response(
    jsonEncode(body),
    200,
    headers: {'content-type': 'application/json; charset=utf-8'},
  );

  testWidgets('staff announcements lead the home slides and the ticker', (
    tester,
  ) async {
    final api = fakeApi(
      handler: (request) async => request.url.path == '/api/v1/announcements'
          ? ok({
              'items': [
                {
                  'id': 'a1',
                  'title': 'باقة رمضان نزلت',
                  'body': 'أسئلة عن المسلسلات والفوازير',
                  'linkLabel': 'شوف التفاصيل',
                  'linkUrl': 'https://sa7sa7.cc/ramadan',
                  'startsAt': '2026-12-01T00:00:00.000Z',
                },
              ],
            })
          : null,
    );
    await pumpApp(tester, size: landscape, api: api);

    // The first slide, with its tag and the link's words on its button.
    expect(find.text('إعلان'), findsOneWidget);
    expect(find.text('أسئلة عن المسلسلات والفوازير'), findsOneWidget);
    expect(find.bySemanticsLabel('شوف التفاصيل'), findsOneWidget);
    // And the news strip says it first.
    expect(find.textContaining('باقة رمضان نزلت'), findsWidgets);
  });

  testWidgets('staff posters lead the home slides, but none that sells '
      'tokens on the website', (tester) async {
    Map<String, Object?> poster(String id, Map<String, Object?> extra) => {
      'id': id,
      'title': 'بوستر $id',
      'body': 'نص $id',
      'imageUrl': 'https://pics.test/$id.jpg',
      ...extra,
    };
    final api = fakeApi(
      handler: (request) async => request.url.path == '/api/v1/promo-posters'
          ? ok({
              'items': [
                for (final (id, link) in [
                  ('sale', 'https://sa7sa7.cc/tokens'),
                  ('sale2', '/tokens?code=X'),
                ])
                  poster(id, {'linkLabel': 'توكينز', 'linkUrl': link}),
                poster('old', {'endsAt': '2020-01-01T00:00:00.000Z'}),
                poster('follow', {
                  'tag': 'تابعونا',
                  'linkLabel': 'افتح',
                  'linkUrl': 'https://instagram.com/sa7sa7',
                }),
              ],
            })
          : null,
    );
    await pumpApp(tester, size: landscape, api: api);

    final slides = tester
        .widget<PromoCarousel>(find.byType(PromoCarousel))
        .promos;
    // The server's own, as on the website: none of the app's slides.
    expect(slides.map((p) => p.id), ['poster-follow']);
    expect(find.text('نص follow'), findsOneWidget);
    expect(find.text('تابعونا'), findsOneWidget);
    expect(find.bySemanticsLabel('افتح'), findsOneWidget);

    // Big enough to read: it fills the stage's height, whole 4:5.
    final stage = tester.getSize(find.byType(PromoCarousel));
    final picture = tester.getSize(find.bySemanticsLabel('كبّر الصورة'));
    expect(picture.height, closeTo(stage.height - 24, 1));
    expect((picture.width - 8) / (picture.height - 8), closeTo(4 / 5, 0.01));

    // Its picture opens full screen.
    await tester.tap(find.bySemanticsLabel('كبّر الصورة'));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('photo-close')));
    await settle(tester);
    expect(find.text('نص follow'), findsOneWidget);
  });

  testWidgets('nothing says play is free until the server says so', (
    tester,
  ) async {
    final api = fakeApi(
      handler: (request) async => request.url.path == '/api/v1/site'
          ? throw http.ClientException('off')
          : null,
    );
    await pumpApp(tester, size: landscape, api: api);
    expect(
      tester
          .widget<PromoCarousel>(find.byType(PromoCarousel))
          .promos
          .map((p) => p.id),
      isNot(contains('free-play')),
    );
    expect(find.textContaining('ببلاش'), findsNothing);
    expect(find.bySemanticsLabel(RegExp('مجاني')), findsNothing);
  });

  testWidgets('More opens the published FAQ, and says when a page is not', (
    tester,
  ) async {
    final asked = <String>[];
    final api = fakeApi(
      handler: (request) async {
        final path = request.url.path;
        if (!path.startsWith('/api/v1/pages/')) return null;
        asked.add(
          '${path.split('/').last}:${request.url.queryParameters['language']}',
        );
        return path.endsWith('/faq')
            ? ok({
                'slug': 'faq',
                'title': 'أسئلة بتتكرر',
                'items': [
                  {
                    'question': 'اللعب مجاني؟',
                    'answer': 'أيوه، لحد ما المتجر يفتح.',
                  },
                ],
                'updatedAt': '2026-12-02T10:00:00.000Z',
              })
            : null; // The fake answers 404, as for an unpublished page.
      },
    );
    await pumpApp(tester, size: landscape, api: api);
    await openMoreFromHome(tester);

    await tapText(tester, 'أسئلة بتتكرر');
    await settle(tester);
    expect(find.text('اللعب مجاني؟'), findsOneWidget);
    expect(find.text('أيوه، لحد ما المتجر يفتح.'), findsOneWidget);
    expect(asked, ['faq:ar']);

    // Back returns to More, where the page was opened from.
    await tester.tap(find.byKey(const ValueKey('hud-back')));
    await settle(tester);
    await tapText(tester, 'سياسة الخصوصية');
    await settle(tester);
    expect(find.text('الصفحة دي لسه مش جاهزة'), findsOneWidget);
    expect(asked.last, 'privacy:ar');
  });

  testWidgets('page text shows headings and lists as the website does', (
    tester,
  ) async {
    final api = fakeApi(
      handler: (request) async {
        if (!request.url.path.endsWith('/pages/privacy')) return null;
        return ok({
          'slug': 'privacy',
          'title': 'سياسة الخصوصية',
          'body':
              'بنشرح إيه اللي بنجمعه.\n\n## البيانات اللي بنجمعها\n'
              '- رقم موبايلك\n- اسمك\nوبس كده.',
          'updatedAt': '2026-12-02T10:00:00.000Z',
        });
      },
    );
    await pumpApp(tester, size: landscape, api: api);
    await openMoreFromHome(tester);
    await tapText(tester, 'سياسة الخصوصية');
    await settle(tester);

    expect(find.text('بنشرح إيه اللي بنجمعه.'), findsOneWidget);
    expect(find.text('البيانات اللي بنجمعها'), findsOneWidget);
    expect(
      tester.getSemantics(find.text('البيانات اللي بنجمعها')),
      matchesSemantics(label: 'البيانات اللي بنجمعها', isHeader: true),
    );
    expect(find.text('رقم موبايلك'), findsOneWidget);
    expect(find.text('اسمك'), findsOneWidget);
    expect(find.text('وبس كده.'), findsOneWidget);
    expect(find.textContaining('## '), findsNothing);
    expect(find.textContaining('- '), findsNothing);
  });
}
