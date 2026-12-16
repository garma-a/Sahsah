import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/board_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'sound_test.dart' show FakeSound;

import 'support/fake_server.dart';

Future<void> settle(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 700));
}

Future<void> tapText(WidgetTester tester, String text) async {
  final finder = find.text(text).first;
  await Scrollable.ensureVisible(tester.element(finder), alignment: 0.5);
  // A list ignores taps while it's still scrolling (a field that just took
  // focus scrolls itself into view), so let it come to rest first.
  await settle(tester);
  await tester.tap(finder);
  await settle(tester);
}

/// The turn pill, by what it reads out: on a narrow board it shows only the
/// team's name.
Finder turnIs(String team) =>
    find.bySemanticsLabel(RegExp('^الدور على $team،'));

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('set up a game, play a question and award points', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(892 * 3, 412 * 3); // landscape phone
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    // Record orientation requests sent to the platform.
    final orientations = <List<String>>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'SystemChrome.setPreferredOrientations') {
          orientations.add((call.arguments as List).cast<String>());
        }
        return null;
      },
    );
    addTearDown(
      () => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        null,
      ),
    );
    final server = FakeServer();
    final game = await server.game();
    final sounds = FakeSound();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: game,
        sound: SoundController(backend: sounds),
      ),
    );
    await settle(tester);

    // The whole app asks for landscape on start.
    expect(orientations.first, [
      'DeviceOrientation.landscapeLeft',
      'DeviceOrientation.landscapeRight',
    ]);

    // Home → setup: six of the server's categories, then name teams.
    await tapText(tester, 'العب');
    expect(find.text('اختاروا ٦ فئات'), findsOneWidget);
    // Nothing picked: the count says what to do, not "zero of six".
    expect(find.text('اختاروا ٦'), findsOneWidget);
    expect(find.text('عشوائي'), findsOneWidget);
    expect(find.textContaining('صفر'), findsNothing);
    for (final name in [
      'نوستالجيا التسعينات',
      'الكورة المصرية',
      'خمّن الكلمة من الإيموجي',
      'خمّن المكان',
      'سينما الأبيض والأسود',
      'موسيقى مصرية',
    ]) {
      await tapText(tester, name);
    }
    expect(find.text('٦/٦'), findsOneWidget);
    await tapText(tester, 'التالي');
    expect(find.text('سمّوا الفريقين'), findsOneWidget);
    await tester.enterText(find.byKey(const ValueKey('team-0')), 'النسور');
    await settle(tester);
    await tapText(tester, 'افتح الغرفة');
    // The lobby: no players joined, so the game starts at once.
    await tapText(tester, 'ابدأ اللعبة');

    // Board: a room and a game on the server, nothing played yet.
    expect(find.text('لسه ما بدأناش، ٣٦ سؤال'), findsOneWidget);
    expect(server.room!.gameId, isNotNull);
    expect(game.hasActiveGame, isTrue);
    expect(game.game!.teamNames, ['النسور', 'الجدعان']);
    expect(game.game!.categoryIds.first, 'cat-90s');
    // The first team's score card, and the turn banner on it.
    expect(
      find.descendant(
        of: find.byType(TeamScore).first,
        matching: find.text('النسور'),
      ),
      findsOneWidget,
    );
    expect(turnIs('النسور'), findsOneWidget);
    expect(game.game!.turn, 0);
    // The host can hand the pick to the other team and back.
    await tester.tap(find.byKey(const ValueKey('turn-chip')));
    await settle(tester);
    expect(game.game!.turn, 1);
    expect(turnIs('الجدعان'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('turn-chip')));
    await settle(tester);
    expect(game.game!.turn, 0);

    // Board → the "نوستالجيا التسعينات" pack → its first 600 question, a
    // picture that gets clearer in stages (template 6C).
    await tester.tap(
      find.bySemanticsLabel(RegExp('^نوستالجيا التسعينات،')).first,
    );
    await settle(tester);
    expect(find.text('اختار دي'), findsOneWidget);
    expect(turnIs('النسور'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('question-cat-90s-4')));
    await settle(tester);
    expect(game.game!.activeId, 'cat-90s-4');
    expect(server.commands, ['open_question']);
    expect(find.text('سؤال 5 في نوستالجيا التسعينات'), findsOneWidget);
    expect(find.text('إظهار الإجابة'), findsOneWidget);

    // Back (button or gesture) asks who took the points first; "keep
    // playing" stays on the question.
    await tester.tap(find.bySemanticsLabel('رجوع'));
    await settle(tester);
    expect(find.text('قبل ما ترجعوا… مين خد النقط؟'), findsOneWidget);
    // The clock waits while they decide.
    expect(server.commands.last, 'pause_timer');
    // A back press by mistake doesn't spoil the answer.
    expect(find.byKey(const ValueKey('leave-show-answer')), findsOneWidget);
    expect(find.textContaining('الإجابة: '), findsNothing);
    await tester.tap(find.byKey(const ValueKey('leave-stay')));
    await settle(tester);
    // Playing on, it goes on.
    expect(server.commands.last, 'resume_timer');
    await tester.binding.handlePopRoute();
    await settle(tester);
    expect(find.text('قبل ما ترجعوا… مين خد النقط؟'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('leave-stay')));
    await settle(tester);
    expect(game.game!.activeId, 'cat-90s-4');
    expect(game.game!.results, isEmpty);

    // The picture opens full screen to zoom in, then closes.
    await tester.tap(find.bySemanticsLabel('كبّر الصورة').first);
    await settle(tester);
    expect(find.byKey(const ValueKey('photo-close')), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('photo-close')));
    await settle(tester);

    // Clearer picture, fewer points: 600 → 400.
    await tapText(tester, 'وضّح بـ ٤٠٠ نقطة');
    expect(game.availablePoints('cat-90s-4'), 400);

    await tapText(tester, 'إظهار الإجابة');
    expect(find.text('الإجابة الصحيحة'), findsOneWidget);
    expect(find.text('إجابة 5 في نوستالجيا التسعينات'), findsOneWidget);
    // The award bar: until a team is picked, confirm says what's missing
    // and does nothing.
    expect(find.text('اختار مين كسب'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('award-confirm')));
    await settle(tester);
    expect(game.game!.results, isEmpty);
    // Then pick the team, and confirm.
    await tester.tap(find.byKey(const ValueKey('award-team-0')));
    await settle(tester);
    expect(game.game!.results, isEmpty);
    expect(find.text('اختار مين كسب'), findsNothing);
    await tester.tap(find.byKey(const ValueKey('award-confirm')));
    await settle(tester);

    // Back on the pack screen with the points, and the pick moves on.
    expect(game.game!.scores, [400, 0]);
    expect(game.game!.results['cat-90s-4']!.team, 0);
    expect(game.game!.turn, 1);
    // The start from the lobby, the question opening, the answer shown,
    // the points.
    expect(sounds.played, [Sfx.start, Sfx.open, Sfx.reveal, Sfx.correct]);
    expect(server.commands.last, 'resolve_question');
    expect(find.text('إظهار الإجابة'), findsNothing);
    expect(turnIs('الجدعان'), findsOneWidget);
    // The other team starts with nothing picked: one tap on the same
    // category picks it (it used to still be picked, so the tap closed it).
    expect(find.text('اختار دي'), findsNothing);
    await tester.tap(
      find.bySemanticsLabel(RegExp('^نوستالجيا التسعينات،')).first,
    );
    await settle(tester);
    expect(find.text('اختار دي'), findsOneWidget);

    // Leaving a question settles it: back → the second team took it.
    // (Let the award confirmation slide away first.)
    await tester.pump(const Duration(seconds: 5));
    await settle(tester);
    await tester.tap(find.byKey(const ValueKey('question-cat-90s-0')));
    await settle(tester);
    await tester.tap(find.bySemanticsLabel('رجوع'));
    await settle(tester);
    // The host may look at the answer before deciding.
    await tester.tap(find.byKey(const ValueKey('leave-show-answer')));
    await settle(tester);
    expect(find.textContaining('الإجابة: '), findsOneWidget);
    expect(game.progressOf('cat-90s-0').revealed, isTrue);
    await tester.tap(find.byKey(const ValueKey('leave-team-1')));
    await settle(tester);
    expect(game.game!.results['cat-90s-0']!.team, 1);
    expect(game.game!.scores, [400, 200]);
    expect(game.game!.turn, 0);
    expect(sounds.played.skip(4), [Sfx.open, Sfx.reveal, Sfx.correct]);
    expect(find.text('اختار دي'), findsNothing);
    await tester.tap(
      find.bySemanticsLabel(RegExp('^نوستالجيا التسعينات،')).first,
    );
    await settle(tester);
    expect(find.text('اختار دي'), findsOneWidget);
    expect(
      tester.getSize(find.byKey(const ValueKey('unpick'))),
      const Size(48, 48),
    );
    await tester.tap(find.byKey(const ValueKey('unpick')));
    await settle(tester);

    // The board's two host controls say what they do in words.
    expect(find.text('خروج'), findsOneWidget);
    expect(find.text('أنهي اللعبة'), findsOneWidget);

    // Leaving keeps the game saved, and home offers to continue it.
    await tester.tap(find.bySemanticsLabel('خروج'));
    await settle(tester);
    await tapText(tester, 'اخرج');
    expect(game.hasActiveGame, isTrue);
    expect(find.text('كمّلوا'), findsOneWidget);
    // Continuing is now the main button; starting over steps down.
    expect(find.text('العب'), findsNothing);
    expect(find.text('لعبة جديدة'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('lobby-main')));
    await settle(tester);
    expect(find.byKey(const ValueKey('turn-chip')), findsOneWidget);
  });
}
