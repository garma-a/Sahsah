import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:sahsah_mobile/core/api/sahsah_api.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/session/host_session.dart';
import 'package:sahsah_mobile/core/ui/game_button.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/features/game/game_controller.dart';
import 'package:sahsah_mobile/features/game/sign_in_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart' show openMoreFromHome;

http.Response json(Object body, [int status = 200]) => http.Response.bytes(
  utf8.encode(jsonEncode(body)),
  status,
  headers: {'content-type': 'application/json'},
);

/// The API in phone mode (docs/api/sign-in.md) plus Firebase's REST
/// endpoints, recording what was asked.
class PhoneServer {
  final requests = <http.Request>[];
  bool newNumber = true;
  int refreshStatus = 200;
  int idTokens = 0;
  int balance = 0;
  String name = 'منى';
  String? avatar;

  /// `/v1/accounts/me` answers with this status instead of saving.
  int profileStatus = 200;

  /// `/v1/site` can't be reached (offline when the app started).
  bool siteDown = false;

  late final api = SahsahApi(
    baseUrl: 'http://api.test/api',
    client: MockClient((r) async {
      requests.add(r);
      if (siteDown && r.url.path == '/api/v1/site') {
        throw http.ClientException('offline');
      }
      final body = r.body.isEmpty ? null : jsonDecode(r.body);
      final account = {
        'accountId': '7',
        'displayName': name,
        'avatarKey': avatar,
        'phone': '+201012345678',
        'preferredLocale': 'ar',
        'tokenBalance': balance,
      };
      if (r.url.path == '/api/v1/accounts/me') {
        if (profileStatus != 200) {
          return json({'code': 'SERVICE_UNAVAILABLE'}, profileStatus);
        }
        name = body['displayName'] as String;
        avatar = body['avatarKey'] as String?;
        return json({'displayName': name, 'avatarKey': avatar});
      }
      return switch (r.url.path) {
        '/api/v1/site' => json({'identityMode': 'phone'}),
        '/api/v1/me' => json(account),
        '/api/v1/sign-in/codes' => json({
          'challengeId': '42',
          'expiresAt': '2030-01-01T00:05:00Z',
          'resendAfter': '2030-01-01T00:01:00Z',
          'codeLength': 6,
        }),
        '/api/v1/sign-in/verifications' =>
          body['code'] != '123456'
              ? json({'code': 'CODE_INCORRECT', 'attemptsRemaining': 4}, 422)
              : newNumber
              ? json({
                  'outcome': 'profile_required',
                  'signUpTicket': 'ticket',
                  'ticketExpiresAt': '2030-01-01T00:15:00Z',
                })
              : json({
                  'outcome': 'signed_in',
                  'customToken': 'custom',
                  'account': account,
                }),
        '/api/v1/sign-in/accounts' => json({
          'outcome': 'signed_in',
          'customToken': 'custom',
          'account': account,
        }),
        '/v1/accounts:signInWithCustomToken' => json({
          'idToken': 'id-${++idTokens}',
          'refreshToken': 'refresh',
          'expiresIn': '3600',
        }),
        '/v1/token' =>
          refreshStatus == 200
              ? json({
                  'id_token': 'id-${++idTokens}',
                  'refresh_token': 'refresh-2',
                  'expires_in': '3600',
                })
              : json({
                  'error': {'message': 'INVALID_REFRESH_TOKEN'},
                }, refreshStatus),
        _ => json({'code': 'NOT_FOUND'}, 404),
      };
    }),
  );

  http.Request last(String path) =>
      requests.lastWhere((r) => r.url.path.endsWith(path));
}

void main() {
  late PhoneServer server;
  late SharedPreferences prefs;
  var now = DateTime(2030);

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    prefs = await SharedPreferences.getInstance();
    server = PhoneServer();
    now = DateTime.now();
  });

  HostSession session() => HostSession(server.api, prefs, () => now, 'web-key');

  Future<void> signIn(HostSession s, {String code = '123456'}) async {
    await s.loadMode();
    final challenge = await s.sendCode('+201012345678');
    await s.verifyCode(
      challenge: challenge,
      code: code,
      displayName: ' منى ',
      locale: 'ar',
    );
  }

  test('the token balance comes with sign-in, then from /me', () async {
    final s = session();
    server.balance = 2;
    await signIn(s);
    expect(s.tokens, 2);

    // A game spent one: asking again shows it.
    server.balance = 1;
    await s.refreshTokens();
    expect(s.tokens, 1);
    expect(server.last('/v1/me').headers['authorization'], 'Bearer id-1');

    s.signOut();
    expect(s.tokens, isNull);
  });

  test(
    'a new number signs up with its name, then holds the ID token',
    () async {
      final s = session();
      await signIn(s);

      expect(s.phoneMode, isTrue);
      expect(s.signedIn, isTrue);
      expect(s.displayName, 'منى');
      expect(s.phone, '+201012345678');
      expect(s.auth!.bearer, 'Bearer id-1');

      final send = server.last('/sign-in/codes');
      expect(jsonDecode(send.body), {'phone': '+201012345678'});
      expect(send.headers['Idempotency-Key'], isNotEmpty);
      expect(jsonDecode(server.last('/sign-in/accounts').body), {
        'signUpTicket': 'ticket',
        'displayName': 'منى',
        'preferredLocale': 'ar',
      });
      final firebase = server.last(':signInWithCustomToken');
      expect(firebase.url.queryParameters['key'], 'web-key');
      expect(jsonDecode(firebase.body)['token'], 'custom');

      // Restored on the next launch.
      final again = session();
      expect(again.signedIn, isTrue);
      expect(again.phone, '+201012345678');
      s.dispose();
      again.dispose();
    },
  );

  test('a known number signs straight in; a wrong code is retried with '
      'the same key', () async {
    server.newNumber = false;
    final s = session();
    await s.loadMode();
    final challenge = await s.sendCode('+201012345678');
    Future<void> verify(String code) => s.verifyCode(
      challenge: challenge,
      code: code,
      displayName: 'x',
      locale: 'ar',
    );

    await expectLater(
      verify('000000'),
      throwsA(isA<ApiError>().having((e) => e.code, 'code', 'CODE_INCORRECT')),
    );
    final first = server.last('/verifications').headers['Idempotency-Key'];
    await expectLater(verify('000000'), throwsA(isA<ApiError>()));
    expect(server.last('/verifications').headers['Idempotency-Key'], first);

    // Asking for another code is a new send, not a replay.
    await s.sendCode('+201012345678');
    final sends = server.requests
        .where((r) => r.url.path.endsWith('/codes'))
        .map((r) => r.headers['Idempotency-Key'])
        .toSet();
    expect(sends, hasLength(2));

    await verify('123456');
    expect(s.signedIn, isTrue);
    expect(
      server.requests.where((r) => r.url.path.endsWith('/accounts')),
      isEmpty,
    );
    s.dispose();
  });

  test('the ID token is renewed near its hour, and a dead refresh token '
      'signs out', () async {
    final s = session();
    await signIn(s);

    await s.renewIfDue();
    expect(s.auth!.bearer, 'Bearer id-1', reason: 'not due yet');

    now = now.add(const Duration(minutes: 56));
    await s.renewIfDue();
    expect(s.auth!.bearer, 'Bearer id-2');
    expect(
      Uri.splitQueryString(server.last('/v1/token').body)['refresh_token'] ??
          jsonDecode(server.last('/v1/token').body)['refresh_token'],
      'refresh',
    );

    server.refreshStatus = 400;
    await s.renewIfDue(force: true);
    expect(s.signedIn, isFalse);
    expect(prefs.getString(HostSession.storageKey), isNull);
    s.dispose();
  });

  testWidgets('a renewal that got no answer is tried again by itself', (
    tester,
  ) async {
    final s = session();
    await signIn(s);

    // The renewal goes out and the server is busy.
    server.refreshStatus = 503;
    await s.renewIfDue(force: true);
    expect(s.signedIn, isTrue, reason: 'a busy server is not a refusal');
    expect(s.auth!.bearer, 'Bearer id-1');

    // It comes back: the next try renews without anyone asking.
    server.refreshStatus = 200;
    await tester.pump(HostSession.renewRetry + const Duration(seconds: 1));
    expect(s.auth!.bearer, 'Bearer id-2');
    s.dispose();
  });

  test('a build without the Firebase key says so before sending', () async {
    final s = HostSession(server.api, prefs, () => now, '');
    await s.loadMode();
    await expectLater(
      s.sendCode('+201012345678'),
      throwsA(
        isA<ApiError>().having((e) => e.code, 'code', 'SIGN_IN_NOT_CONFIGURED'),
      ),
    );
    expect(
      server.requests.where((r) => r.url.path.contains('sign-in')),
      isEmpty,
    );
  });

  test(
    'a preview credential is dropped when the server runs phone mode',
    () async {
      prefs.setString(
        HostSession.storageKey,
        jsonEncode({
          'credential': 'p',
          'expiresAt': '2099-01-01T00:00:00Z',
          'accountId': '1',
          'displayName': 'host',
        }),
      );
      final s = session();
      expect(s.signedIn, isTrue);
      await s.loadMode();
      expect(s.signedIn, isFalse);
    },
  );

  testWidgets('signed in, the home menu opens the account by name', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    server.balance = 100;
    final s = session();
    await tester.runAsync(() => signIn(s));
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: GameController(api: server.api, session: s, prefs: prefs),
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    // The balance says what it counts.
    expect(find.text('١٠٠ توكن'), findsOneWidget);
    final row = find.byKey(const ValueKey('home-menu-account'));
    expect(
      find.descendant(of: row, matching: find.text('منى')),
      findsOneWidget,
    );
    expect(find.text('حسابي'), findsNothing);

    // More shows the account too, not an invitation to sign in.
    await openMoreFromHome(tester);
    expect(find.text('سجّل دخولك'), findsNothing);
    expect(find.text('منى'), findsOneWidget);
  });

  test('a new name and picture are saved to the account', () async {
    final s = session();
    await signIn(s);
    expect(s.avatarKey, isNull);

    // A lost answer: the retry is the same change, under the same key.
    server.profileStatus = 503;
    await expectLater(
      s.updateProfile(displayName: 'منى علي', avatarKey: 'oud'),
      throwsA(isA<ApiError>()),
    );
    final first = server.last('/accounts/me');
    server.profileStatus = 200;
    await s.updateProfile(displayName: 'منى علي', avatarKey: 'oud');
    final saved = server.last('/accounts/me');
    expect(saved.method, 'PATCH');
    expect(saved.headers['authorization'], 'Bearer id-1');
    expect(saved.headers['idempotency-key'], first.headers['idempotency-key']);
    expect(jsonDecode(saved.body), {
      'displayName': 'منى علي',
      'avatarKey': 'oud',
    });
    expect(s.displayName, 'منى علي');
    expect(s.avatarKey, 'oud');

    // Kept for the next start.
    expect(session().displayName, 'منى علي');
  });

  test('a name and picture changed on the website show here', () async {
    final s = session();
    await signIn(s);
    server.name = 'منى من الموقع';
    server.avatar = 'cat';
    await s.refreshTokens();
    expect(s.displayName, 'منى من الموقع');
    expect(s.avatarKey, 'cat');
  });

  testWidgets('the account page renames the account and picks a picture', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final s = session();
    await tester.runAsync(() => signIn(s));
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: GameController(api: server.api, session: s, prefs: prefs),
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.byKey(const ValueKey('home-menu-account')));
    await tester.pumpAndSettle();

    // Nothing changed yet: nothing to save.
    final save = find.byKey(const ValueKey('profile-save'));
    expect(tester.widget<GameButton>(save).onTap, isNull);

    await tester.enterText(
      find.byKey(const ValueKey('profile-name')),
      'منى علي',
    );
    await tester.tap(find.bySemanticsLabel('عود'));
    await tester.pump();
    await tester.runAsync(() async {
      tester.widget<GameButton>(save).onTap!();
      await Future<void>.delayed(const Duration(milliseconds: 50));
    });
    await tester.pumpAndSettle();
    expect(server.name, 'منى علي');
    expect(server.avatar, 'oud');
    expect(find.text('اتحفظ.'), findsOneWidget);
    expect(find.text('منى علي'), findsWidgets);
  });

  testWidgets('signing out asks first: coming back needs a new code', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final s = session();
    await tester.runAsync(() => signIn(s));
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: GameController(api: server.api, session: s, prefs: prefs),
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.byKey(const ValueKey('home-menu-account')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('account-sign-out')));
    await tester.pumpAndSettle();
    // A slip keeps the account.
    expect(find.text('تخرج من الحساب؟'), findsOneWidget);
    await tester.tap(find.text('لأ'));
    await tester.pumpAndSettle();
    expect(s.signedIn, isTrue);
    await tester.tap(find.byKey(const ValueKey('account-sign-out')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('confirm-ok')));
    await tester.pumpAndSettle();
    expect(s.signedIn, isFalse);
  });

  testWidgets('signed in, the contact form starts with their number', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final s = session();
    await tester.runAsync(() => signIn(s));
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: GameController(api: server.api, session: s, prefs: prefs),
      ),
    );
    await tester.pump(const Duration(seconds: 1));
    await openMoreFromHome(tester);
    final contact = find.text('تواصل معنا');
    await tester.ensureVisible(contact);
    await tester.pumpAndSettle();
    await tester.tap(contact);
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('contact-phone')), findsOneWidget);
    expect(find.text('01012345678'), findsOneWidget);
  });

  testWidgets('a sign-in mode missed at start is asked for before the sheet', (
    tester,
  ) async {
    final s = session();
    server.siteDown = true;
    await s.loadMode();
    expect(s.site, isNull);
    bool? done;
    await tester.pumpWidget(
      LangScope(
        controller: LangController(),
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () async => done = await showSignInSheet(context, s),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    );

    // Still unreachable: no form at all, and it says why.
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(done, isFalse);
    expect(find.byKey(const ValueKey('sign-in-phone')), findsNothing);
    expect(find.byKey(const ValueKey('sign-in-passcode')), findsNothing);
    expect(find.textContaining('مفيش اتصال'), findsOneWidget);

    // Back online: the phone sign-in, never the passcode one.
    server.siteDown = false;
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(s.phoneMode, isTrue);
    expect(find.byKey(const ValueKey('sign-in-phone')), findsOneWidget);
    expect(find.byKey(const ValueKey('sign-in-passcode')), findsNothing);
  });

  testWidgets('the sheet: number, then the WhatsApp code, then signed in', (
    tester,
  ) async {
    final s = session();
    await s.loadMode();
    bool? done;
    await tester.pumpWidget(
      LangScope(
        controller: LangController(),
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () async => done = await showSignInSheet(context, s),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('حساب جديد'));
    await tester.pumpAndSettle();

    // A bad number is caught here, before any code is sent.
    await tester.enterText(find.byKey(const ValueKey('sign-in-name')), 'منى');
    await tester.enterText(find.byKey(const ValueKey('sign-in-phone')), '0101');
    await tester.tap(find.byKey(const ValueKey('sign-in-submit')));
    await tester.pump();
    expect(find.textContaining('رقم موبايل مصري مش صح'), findsOneWidget);

    await tester.enterText(
      find.byKey(const ValueKey('sign-in-phone')),
      '٠١٠ ١٢٣٤ ٥٦٧٨',
    );
    await tester.tap(find.byKey(const ValueKey('sign-in-submit')));
    await tester.pump();
    await tester.pump();
    expect(find.text('اكتب الكود'), findsOneWidget);
    expect(find.textContaining('ابعت تاني بعد'), findsOneWidget);

    await tester.enterText(
      find.byKey(const ValueKey('sign-in-code')),
      '١٢٣٤٥٦',
    );
    await tester.tap(find.byKey(const ValueKey('sign-in-submit')));
    await tester.pumpAndSettle();
    expect(done, isTrue);
    expect(s.signedIn, isTrue);
    s.dispose();
  });

  Future<HostSession> logIn(
    WidgetTester tester,
    void Function(bool) done,
  ) async {
    final s = session();
    await s.loadMode();
    await tester.pumpWidget(
      LangScope(
        controller: LangController(),
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () async => done(await showSignInSheet(context, s)),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    expect(find.byKey(const ValueKey('sign-in-name')), findsNothing);
    await tester.enterText(
      find.byKey(const ValueKey('sign-in-phone')),
      '01012345678',
    );
    await tester.tap(find.byKey(const ValueKey('sign-in-submit')));
    await tester.pump();
    await tester.pump();
    await tester.enterText(
      find.byKey(const ValueKey('sign-in-code')),
      '123456',
    );
    await tester.tap(find.byKey(const ValueKey('sign-in-submit')));
    await tester.pumpAndSettle();
    return s;
  }

  testWidgets('the code field is ready, and the last digit signs in', (
    tester,
  ) async {
    server.newNumber = false;
    final s = session();
    await s.loadMode();
    bool? done;
    await tester.pumpWidget(
      LangScope(
        controller: LangController(),
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () async => done = await showSignInSheet(context, s),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byKey(const ValueKey('sign-in-phone')),
      '01012345678',
    );
    await tester.tap(find.byKey(const ValueKey('sign-in-submit')));
    await tester.pumpAndSettle();
    // No extra tap on the field once the code arrives.
    final code = tester.widget<EditableText>(
      find.descendant(
        of: find.byKey(const ValueKey('sign-in-code')),
        matching: find.byType(EditableText),
      ),
    );
    expect(code.focusNode.hasFocus, isTrue);
    // "Send again" and "change number" are the app's buttons, 48 tall.
    for (final label in ['ابعت تاني بعد', 'غيّر الرقم']) {
      final button = find.ancestor(
        of: find.textContaining(label),
        matching: find.byType(GameButton),
      );
      expect(button, findsOneWidget, reason: label);
      expect(
        tester.getSize(button).height,
        greaterThanOrEqualTo(48),
        reason: label,
      );
    }
    // Five digits wait; the sixth checks the code with no button press.
    await tester.enterText(find.byKey(const ValueKey('sign-in-code')), '12345');
    await tester.pumpAndSettle();
    expect(done, isNull);
    await tester.enterText(
      find.byKey(const ValueKey('sign-in-code')),
      '١٢٣٤٥٦',
    );
    await tester.pumpAndSettle();
    expect(done, isTrue);
    s.dispose();
  });

  testWidgets('logging in takes the number alone', (tester) async {
    server.newNumber = false;
    bool? done;
    final s = await logIn(tester, (v) => done = v);
    expect(done, isTrue);
    expect(s.displayName, 'منى');
    expect(
      server.requests.where((r) => r.url.path.endsWith('/sign-in/accounts')),
      isEmpty,
    );
    s.dispose();
  });

  testWidgets('logging in with a number that has no account asks its name', (
    tester,
  ) async {
    bool? done;
    final s = await logIn(tester, (v) => done = v);
    // Nothing is opened before the name is in.
    expect(done, isNull);
    expect(s.signedIn, isFalse);
    expect(find.text('اسمك إيه؟'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('sign-in-submit')));
    await tester.pumpAndSettle();
    expect(find.text('اكتب اسمك.'), findsOneWidget);

    await tester.enterText(find.byKey(const ValueKey('sign-in-name')), 'سارة');
    await tester.tap(find.byKey(const ValueKey('sign-in-submit')));
    await tester.pumpAndSettle();
    expect(done, isTrue);
    expect(s.signedIn, isTrue);
    final sent = jsonDecode(server.last('/sign-in/accounts').body);
    expect(sent['displayName'], 'سارة');
    expect(sent['signUpTicket'], 'ticket');
    // One code was enough.
    expect(
      server.requests.where((r) => r.url.path.endsWith('/codes')),
      hasLength(1),
    );
    s.dispose();
  });
}
