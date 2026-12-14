import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/api/game_wire.dart';
import 'package:sahsah_mobile/core/api/problems.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/session/host_session.dart';
import 'package:sahsah_mobile/core/ui/play_button.dart';
import 'package:sahsah_mobile/features/game/board_screen.dart';
import 'package:sahsah_mobile/features/game/game_controller.dart';
import 'package:sahsah_mobile/features/game/guest_room_screen.dart';
import 'package:sahsah_mobile/features/game/lobby_screen.dart';
import 'package:sahsah_mobile/features/game/ui/game_ui.dart';
import 'package:sahsah_mobile/features/shell/ticker.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'screen_reader_test.dart' show pickBoard, press;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

const _board = [
  'cat-90s',
  'cat-football',
  'cat-emoji',
  'cat-places',
  'cat-cinema',
  'cat-songs',
];

/// Hosting through the server: the passcode once, then rounds the offline
/// game didn't have (audio, clue cards, a real charades code).
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<(FakeServer, GameController)> pump(
    WidgetTester tester, {
    bool signedIn = true,
    FakeSound? sounds,
  }) async {
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    final game = await server.game(signedIn: signedIn);
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: game,
        sound: SoundController(backend: sounds ?? FakeSound()),
      ),
    );
    await settle(tester);
    return (server, game);
  }

  Future<void> toTeams(WidgetTester tester) async {
    await press(tester, RegExp(r'^العب. '));
    await pickBoard(tester);
    await press(tester, 'التالي');
  }

  testWidgets('the first game asks for the passcode once', (tester) async {
    final semantics = tester.ensureSemantics();
    final (server, game) = await pump(tester, signedIn: false);
    // The news strip runs on home only: setup already says what it says.
    expect(find.byType(NewsTicker), findsOneWidget);
    expect(game.hasPlayed, isFalse);
    await toTeams(tester);
    expect(find.byType(NewsTicker), findsNothing);
    await press(tester, 'افتح الغرفة');
    expect(find.text('قبل ما نبدأ'), findsOneWidget);

    // A wrong code says so, and nothing starts.
    await tester.enterText(
      find.byKey(const ValueKey('sign-in-passcode')),
      'غلط',
    );
    await tester.enterText(find.byKey(const ValueKey('sign-in-name')), 'سارة');
    await tester.tap(find.text('يلا'));
    await settle(tester);
    expect(
      find.text('الكود السري مش صح. اتأكد منه وجرّب تاني.'),
      findsOneWidget,
    );
    expect(server.room, isNull);

    // The right one signs this phone in and the game starts.
    await tester.enterText(
      find.byKey(const ValueKey('sign-in-passcode')),
      fakePasscode,
    );
    await tester.tap(find.text('يلا'));
    await settle(tester);
    await settle(tester);
    expect(game.session.signedIn, isTrue);
    expect(game.session.displayName, 'سارة');
    // The room's lobby, then the game.
    expect(server.room, isNotNull);
    expect(find.byKey(const ValueKey('lobby-start')), findsOneWidget);
    await press(tester, 'ابدأ اللعبة');
    expect(server.room!.gameId, isNotNull);
    expect(find.byKey(const ValueKey('turn-chip')), findsOneWidget);
    // This phone has now hosted a game, and remembers it.
    expect(game.hasPlayed, isTrue);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getBool(GameController.playedKey), isTrue);
    semantics.dispose();
  });

  testWidgets('a sign-in mode the server could not give stops here, said', (
    tester,
  ) async {
    final (server, game) = await pump(tester, signedIn: false);
    // As if the app started offline: it never learnt which sign-in to show.
    server.siteDown = true;
    game.session.site = null;
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    expect(find.text('قبل ما نبدأ'), findsNothing);
    final why = find.text(
      problemMessage(LangController(Lang.ar), 'NETWORK', 0),
    );
    expect(why, findsOneWidget);

    // Reachable again: the next try asks, then signs in as the server says.
    server.siteDown = false;
    await press(tester, 'افتح الغرفة');
    expect(game.session.site, isNotNull);
    expect(find.text('قبل ما نبدأ'), findsOneWidget);
  });

  testWidgets('a room that would not open says why until the next try', (
    tester,
  ) async {
    final (server, game) = await pump(tester);
    await toTeams(tester);
    server.offline = true;
    await press(tester, 'افتح الغرفة');
    final why = find.text(
      problemMessage(LangController(Lang.ar), 'NETWORK', 0),
    );
    expect(why, findsOneWidget);
    expect(game.hasRoom, isFalse);

    // It stays while the players look away, then clears on the next try.
    for (var s = 0; s < 10; s++) {
      await tester.pump(const Duration(seconds: 1));
    }
    expect(why, findsOneWidget);
    server.offline = false;
    await press(tester, 'افتح الغرفة');
    expect(game.hasRoom, isTrue);
    expect(why, findsNothing);
  });

  testWidgets('a question that would not open says why, then opens', (
    tester,
  ) async {
    final (server, game) = await pump(tester);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    await press(tester, 'ابدأ اللعبة');
    await press(tester, RegExp('^خمّن الكلمة من الإيموجي، باقي'));

    server.offline = true;
    await press(tester, RegExp('^سؤال ٣،'));
    final why = find.text(
      problemMessage(LangController(Lang.ar), 'NETWORK', 0),
    );
    expect(find.text('مقدرناش نفتح السؤال'), findsOneWidget);
    expect(why, findsOneWidget);
    expect(game.openProblem, isNotNull);

    server.offline = false;
    await press(tester, 'جرّب تاني');
    expect(find.text('مقدرناش نفتح السؤال'), findsNothing);
    expect(why, findsNothing);
    expect(game.openProblem, isNull);
  });

  testWidgets('a refused sign-in keeps the room and brings it back', (
    tester,
  ) async {
    final (server, game) = await pump(tester);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    expect(server.openSockets, 1);

    // The sign-in runs out on the server and the socket drops. The
    // reconnect is refused, renewing can't fix a passcode sign-in, so the
    // host is asked to sign in again, and the room is kept.
    server.expireHost();
    await tester.pump(const Duration(seconds: 1));
    await settle(tester);
    expect(
      find.text('تسجيل دخولك خلص. سجّل دخولك تاني والغرفة هترجع زي ما هي.'),
      findsOneWidget,
    );
    expect(game.hasRoom, isTrue);
    expect(server.openSockets, 0);

    // The note opens sign-in; once in, the room reloads and goes live.
    await tester.tap(find.byKey(const ValueKey('sign-in-again')));
    await settle(tester);
    await tester.enterText(
      find.byKey(const ValueKey('sign-in-passcode')),
      fakePasscode,
    );
    await tester.enterText(find.byKey(const ValueKey('sign-in-name')), 'سارة');
    await tester.tap(find.text('يلا'));
    await settle(tester);

    expect(game.hasRoom, isTrue);
    expect(server.openSockets, 1);
    expect(find.text('ابدأ اللعبة'), findsOneWidget);
  });

  testWidgets('coming back to the app reloads the room', (tester) async {
    final (server, _) = await pump(tester);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    final before = server.roomReads;

    // Away and back, through the states a phone really passes.
    for (final state in const [
      AppLifecycleState.inactive,
      AppLifecycleState.hidden,
      AppLifecycleState.paused,
      AppLifecycleState.hidden,
      AppLifecycleState.inactive,
      AppLifecycleState.resumed,
    ]) {
      tester.binding.handleAppLifecycleStateChanged(state);
    }
    await settle(tester);

    expect(server.roomReads, greaterThan(before));
  });

  testWidgets('charades shows a real code for the actor', (tester) async {
    final semantics = tester.ensureSemantics();
    final (server, game) = await pump(tester);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    // The lobby: no players joined, so the game starts at once.
    await press(tester, 'ابدأ اللعبة');
    await press(tester, RegExp('^خمّن المكان، باقي'));
    await press(tester, RegExp('^سؤال ٥،'));

    final qr = tester.widget<QrImageView>(find.byType(QrImageView));
    expect(qr.errorCorrectionLevel, QrErrorCorrectLevel.M);
    // Big enough to read from across the table on a landscape phone, with
    // a white margin all round.
    final card = tester.getSize(find.byKey(const ValueKey('card-qr')));
    final code = tester.getSize(find.byType(QrImageView));
    expect(card.width, greaterThanOrEqualTo(220));
    expect(code.width, lessThan(card.width * 0.85));

    // Ready starts a fresh minute on the server.
    await press(tester, 'جاهز');
    expect(server.commands.last, 'reset_timer');
    expect(find.byType(QrImageView), findsNothing);
    expect(find.text('مثّلوا فيلم'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('an audio round has a play button and its clue', (tester) async {
    final semantics = tester.ensureSemantics();
    await pump(tester);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    // The lobby: no players joined, so the game starts at once.
    await press(tester, 'ابدأ اللعبة');
    await press(tester, RegExp('^خمّن المكان، باقي'));
    await press(tester, RegExp('^سؤال ٢،'));

    expect(find.bySemanticsLabel('شغّل المقطع'), findsOneWidget);
    expect(find.text('ممثل مشهور'), findsOneWidget);
    expect(find.text('سؤال 2 في خمّن المكان'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('a clue round adds a card with each step', (tester) async {
    final semantics = tester.ensureSemantics();
    final (_, game) = await pump(tester);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    // The lobby: no players joined, so the game starts at once.
    await press(tester, 'ابدأ اللعبة');
    await press(tester, RegExp('^خمّن الكلمة من الإيموجي، باقي'));
    await press(tester, RegExp('^سؤال ٥،'));
    expect(find.bySemanticsLabel('كبّر الصورة'), findsOneWidget);

    await press(tester, 'وضّح بـ ٤٠٠ نقطة');
    expect(game.availablePoints('cat-emoji-4'), 400);
    // The picture stays; the clue card joins it.
    expect(find.bySemanticsLabel('كبّر الصورة'), findsNWidgets(2));
    semantics.dispose();
  });

  testWidgets('the host lobby: code, live players, start when ready', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    final (server, game) = await pump(tester);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');

    // The code to join with, as digits and as a big QR of the join link.
    expect(find.text('١٠٠٠٠٠'), findsOneWidget);
    final qr = tester.getSize(find.byKey(const ValueKey('join-qr')));
    expect(qr.width, greaterThanOrEqualTo(180));
    expect(
      find.text('لسه محدش دخل. استنوا اللاعبين أو ابدأوا.'),
      findsOneWidget,
    );
    expect(server.openSockets, 1);
    // The host plays too, on the first team, and can't be removed from it.
    expect(server.room!.hostTeam, 1);
    final rosters = tester.widgetList<TeamRoster>(find.byType(TeamRoster));
    expect(rosters.first.members.single.host, isTrue);
    expect(rosters.last.members, isEmpty);
    expect(
      find.byKey(ValueKey('remove-host-${server.room!.id}')),
      findsNothing,
    );

    // A player joins from another phone: they show up at once, and the
    // start waits for them.
    final sara = server.addPlayer('سارة', team: 2);
    await settle(tester);
    expect(find.text('سارة'), findsOneWidget);
    expect(find.text('لسه ١ من اللاعبين مش جاهزين'), findsOneWidget);
    final start = tester.widget<PlayButton>(
      find.byKey(const ValueKey('lobby-start')),
    );
    expect(start.onPressed, isNull);

    server.ready(sara);
    await settle(tester);
    expect(find.text('كله جاهز. يلا نبدأ'), findsOneWidget);
    await press(tester, 'ابدأ اللعبة');
    expect(server.room!.gameId, isNotNull);
    expect(find.byKey(const ValueKey('turn-chip')), findsOneWidget);
    expect(game.game!.teamNames, ['الفراعنة', 'الجدعان']);
    semantics.dispose();
  });

  testWidgets('a player joins by code and follows the host\'s game', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    // The host's phone opens a room.
    final host = await server.game();
    await host.openRoom(
      categoryIds: [
        'cat-90s',
        'cat-football',
        'cat-emoji',
        'cat-places',
        'cat-cinema',
        'cat-songs',
      ],
      teams: ['الفراعنة', 'الجدعان'],
    );
    final code = server.room!.code;

    // This phone is a player's.
    final player = server.guest();
    addTearDown(player.dispose);
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: player,
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);

    // A wrong code says so; the right one opens the room's teams.
    await press(tester, 'معاك كود؟ ادخل');
    await tester.enterText(find.byKey(const ValueKey('join-code')), '999999');
    await settle(tester);
    expect(find.text('الكود ده مش شغال. تأكد منه مع المضيف.'), findsOneWidget);
    await tester.enterText(find.byKey(const ValueKey('join-code')), code);
    await settle(tester);
    expect(find.text('لقينا الغرفة'), findsOneWidget);
    await tester.enterText(find.byKey(const ValueKey('join-name')), 'سارة');
    await tester.tap(find.byKey(const ValueKey('join-team-1')));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('join-go')));
    await settle(tester);
    await settle(tester);

    // The player's lobby, live.
    expect(player.isGuest, isTrue);
    expect(find.text('أهلًا سارة، اختار فريقك'), findsOneWidget);
    expect(server.room!.players.single.team, 2);
    // None ready is said in a word: a lone ٠ reads as a dot.
    expect(find.textContaining('صفر من ١ جاهزين'), findsOneWidget);
    await press(tester, 'أنا جاهز');
    expect(server.room!.players.single.ready, isTrue);

    // The host starts: the player's phone follows to the board.
    await host.startGame();
    await settle(tester);
    expect(find.text('المضيف بيختار السؤال الجاي…'), findsOneWidget);

    // The host opens a question: the player sees it, but runs nothing.
    await host.open('cat-90s-1');
    await settle(tester);
    expect(find.text('سؤال 2 في نوستالجيا التسعينات'), findsOneWidget);
    expect(find.text('المضيف بيدير السؤال من موبايله'), findsOneWidget);
    expect(find.text('إظهار الإجابة'), findsNothing);

    // The answer, then the award, as the host decides.
    await host.reveal('cat-90s-1');
    await settle(tester);
    expect(find.text('إجابة 2 في نوستالجيا التسعينات'), findsOneWidget);
    expect(find.text('المضيف هيقول مين جاوب صح'), findsOneWidget);
    await host.award('cat-90s-1', 1);
    await settle(tester);
    expect(player.game!.scores, [0, 200]);
    expect(find.text('المضيف بيختار السؤال الجاي…'), findsOneWidget);

    // Leaving gives the seat up.
    await press(tester, 'اخرج من الغرفة');
    await tester.tap(find.byKey(const ValueKey('confirm-ok')));
    await settle(tester);
    expect(player.hasRoom, isFalse);
    expect(server.room!.players, isEmpty);
    host.dispose();
    semantics.dispose();
  });

  for (final lang in Lang.values) {
    // Any overflow fails.
    testWidgets('a player\'s screens fit a small phone: ${lang.name}', (
      tester,
    ) async {
      tester.view.physicalSize = const Size(640, 360) * 2;
      tester.view.devicePixelRatio = 2;
      tester.view.padding = const FakeViewPadding(left: 100);
      tester.platformDispatcher.textScaleFactorTestValue = 1.5;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.runAsync(loadAppFonts);
      final server = FakeServer();
      final host = await server.game();
      addTearDown(host.dispose);
      await host.openRoom(categoryIds: _board, teams: ['الفراعنة', 'الجدعان']);
      final player = server.guest();
      addTearDown(player.dispose);
      await player.join(code: server.room!.code, name: 'سارة', team: 1);
      await tester.pumpWidget(
        SahsahApp(
          api: server.api,
          lang: LangController(lang),
          game: player,
          sound: SoundController(backend: FakeSound()),
        ),
      );
      await settle(tester);
      tester
          .state<NavigatorState>(find.byType(Navigator).first)
          .push(
            MaterialPageRoute<void>(builder: (_) => const GuestRoomScreen()),
          );
      await settle(tester);
      expect(find.byType(PlayerLobby), findsOneWidget);
      await player.toggleReady();
      await host.startGame();
      await settle(tester);
      expect(find.byType(ViewerBoard), findsOneWidget);
      // It's only shown: the turn and the scores aren't the player's.
      expect(find.byKey(const ValueKey('turn-chip')), findsNothing);
      expect(find.byKey(const ValueKey('fix-score')), findsNothing);

      // Out of the room: the player is told, with a way home.
      await player.leaveRoom();
      await settle(tester);
      expect(find.byType(ViewerBoard), findsNothing);
      expect(find.byType(GoldButton), findsOneWidget);
    });
  }

  testWidgets('the host removes a player, whose phone says so', (tester) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    final host = await server.game();
    addTearDown(host.dispose);
    await host.openRoom(
      categoryIds: [
        'cat-90s',
        'cat-football',
        'cat-emoji',
        'cat-places',
        'cat-cinema',
        'cat-songs',
      ],
      teams: ['الفراعنة', 'الجدعان'],
    );

    // A player's phone joins and sits in its lobby.
    final player = server.guest();
    addTearDown(player.dispose);
    await player.join(code: server.room!.code, name: 'علي', team: 0);
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: player,
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    await press(tester, RegExp('^ارجع للغرفة'));
    expect(find.text('أهلًا علي، اختار فريقك'), findsOneWidget);

    // The host takes them out: they hear it at once, and their seat is gone.
    await host.removePlayer(server.room!.players.single.id);
    await settle(tester);
    expect(server.room!.players, isEmpty);
    expect(find.text('المضيف شالك من الغرفة'), findsOneWidget);
    expect(player.hasRoom, isFalse);
    expect(player.removed, isTrue);
    semantics.dispose();
  });

  testWidgets('a new game asks before ending one on another phone', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    final (server, game) = await pump(tester);
    final other = GameController(
      api: server.api,
      session: game.session,
      connect: server.connect,
    );
    addTearDown(other.dispose);
    await other.openRoom(categoryIds: _board, teams: ['أ', 'ب']);
    await other.startGame();
    final running = server.room!;

    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    expect(find.text('عندك غرفة تانية مفتوحة'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('confirm-cancel')));
    await settle(tester);
    expect(running.closed, isFalse);
    expect(game.hasRoom, isFalse);

    await press(tester, 'افتح الغرفة');
    await tester.tap(find.byKey(const ValueKey('confirm-ok')));
    await settle(tester);
    expect(running.closed, isTrue);
    expect(find.byKey(const ValueKey('lobby-start')), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('a code changed while it is checked is checked again', (
    tester,
  ) async {
    final server = FakeServer();
    final host = await server.game();
    addTearDown(host.dispose);
    await host.openRoom(categoryIds: _board, teams: ['أ', 'ب']);
    final code = server.room!.code;
    final player = _SlowFirstCheck(server);
    addTearDown(player.dispose);
    tester.view.physicalSize = const Size(892, 412) * 2;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: player,
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    await press(tester, 'معاك كود؟ ادخل');
    final field = find.byKey(const ValueKey('join-code'));
    // A good code, changed to a wrong one before the server answers.
    await tester.enterText(field, code);
    await tester.pump();
    await tester.enterText(field, '999999');
    await tester.pump();
    expect(player.asked, [code]);
    player.answer.complete();
    await settle(tester);
    expect(player.asked, [code, '999999']);
    expect(find.text('لقينا الغرفة'), findsNothing);
    expect(find.text('الكود ده مش شغال. تأكد منه مع المضيف.'), findsOneWidget);
  });

  testWidgets('joining asks before ending the game this phone hosts', (
    tester,
  ) async {
    final semantics = tester.ensureSemantics();
    final (server, game) = await pump(tester);
    await game.openRoom(categoryIds: _board, teams: ['أ', 'ب']);
    await game.startGame();
    final mine = server.room!;
    // A friend's room, hosted by another account.
    SharedPreferences.setMockInitialValues({});
    final friend = await server.game(hostName: 'سارة');
    addTearDown(friend.dispose);
    await friend.openRoom(categoryIds: _board, teams: ['ج', 'د']);
    final theirs = server.room!;
    expect(theirs.id, isNot(mine.id));
    await settle(tester);

    await press(tester, 'بكود');
    await tester.enterText(find.byType(EditableText).first, theirs.code);
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('join-team-0')));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('join-go')));
    await settle(tester);
    expect(find.text('تقفل غرفتك؟'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('confirm-cancel')));
    await settle(tester);
    expect(mine.closed, isFalse);
    expect(game.isHost, isTrue);

    await tester.tap(find.byKey(const ValueKey('join-go')));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('confirm-ok')));
    await settle(tester);
    expect(mine.closed, isTrue);
    expect(game.isGuest, isTrue);
    semantics.dispose();
  });

  testWidgets('the host hears a player come into the lobby', (tester) async {
    final semantics = tester.ensureSemantics();
    final sounds = FakeSound();
    final (server, _) = await pump(tester, sounds: sounds);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    expect(sounds.played, isEmpty);
    server.addPlayer('علي');
    await settle(tester);
    expect(sounds.played, [Sfx.join]);
    semantics.dispose();
  });

  testWidgets('the host lobby removes a player after asking', (tester) async {
    final semantics = tester.ensureSemantics();
    final (server, game) = await pump(tester);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    final ali = server.addPlayer('علي');
    await settle(tester);
    expect(find.text('علي'), findsOneWidget);
    // A full 48px tap, the platform minimum.
    final remove = tester.getSize(find.byKey(ValueKey('remove-${ali.id}')));
    expect(remove.width, greaterThanOrEqualTo(48));
    expect(remove.height, greaterThanOrEqualTo(48));

    // Asked first; "keep him" keeps him.
    await press(tester, 'شيل علي');
    expect(find.text('تشيل علي من الغرفة؟'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('confirm-cancel')));
    await settle(tester);
    expect(server.room!.players, hasLength(1));

    await press(tester, 'شيل علي');
    await tester.tap(find.byKey(const ValueKey('confirm-ok')));
    await settle(tester);
    expect(server.room!.players.where((p) => p.id == ali.id), isEmpty);
    expect(find.text('علي'), findsNothing);
    expect(
      find.text('لسه محدش دخل. استنوا اللاعبين أو ابدأوا.'),
      findsOneWidget,
    );
    expect(game.problem, isNull);
    semantics.dispose();
  });

  testWidgets('a small phone shows who joined the host\'s team', (
    tester,
  ) async {
    final (server, _) = await pump(tester);
    tester.view.physicalSize = const Size(740 * 3, 360 * 3);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    server.addPlayer('سارة');
    await settle(tester);

    // The card has room for one name: the player's, not the host's.
    final card = tester.getRect(find.byType(TeamRoster).first);
    final name = tester.getRect(find.text('سارة'));
    expect(card.contains(name.topLeft), isTrue);
    expect(card.contains(name.bottomRight), isTrue);
  });

  testWidgets('a landscape lobby keeps a player\'s name whole', (tester) async {
    final semantics = tester.ensureSemantics();
    final (server, _) = await pump(tester);
    await toTeams(tester);
    await press(tester, 'افتح الغرفة');
    final player = server.addPlayer('لاعب تجربة');
    await settle(tester);

    // The team column is narrow: the ready label is its icon alone, and
    // still says what it means; the name isn't cut.
    final name = tester.renderObject<RenderParagraph>(find.text('لاعب تجربة'));
    expect(name.didExceedMaxLines, isFalse);
    expect(find.text('مستنيينه'), findsNothing);
    expect(find.byKey(ValueKey('status-${player.id}')), findsOneWidget);
    expect(
      find.bySemanticsLabel(RegExp('لاعب تجربة\nمستنيينه')),
      findsOneWidget,
    );
    semantics.dispose();
  });
}

/// A player's phone whose first code check waits for [answer].
class _SlowFirstCheck extends GameController {
  _SlowFirstCheck(FakeServer server)
    : super(
        api: server.api,
        session: HostSession(server.api),
        connect: server.connect,
      );

  final answer = Completer<void>();
  final asked = <String>[];

  @override
  Future<InvitationPreview> preview(String code) async {
    asked.add(code);
    if (asked.length == 1) await answer.future;
    return super.preview(code);
  }
}
