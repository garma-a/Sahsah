import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/board_screen.dart';
import 'package:sahsah_mobile/features/game/lobby_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'resume_test.dart' show board;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// Whose turn it is reads whole, its tag leaves the score alone, and the
/// host's score fix saves cleanly.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  const long = 'محمد عبد الرحمن علي';

  Future<FakeServer> showBoard(
    WidgetTester tester,
    Size size,
    double text,
    Lang lang,
  ) async {
    tester.view.physicalSize = size * 2;
    tester.view.devicePixelRatio = 2;
    tester.view.padding = const FakeViewPadding(left: 100);
    tester.platformDispatcher.textScaleFactorTestValue = text;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await tester.runAsync(loadAppFonts);
    final server = FakeServer();
    final game = await server.game();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(lang),
        game: game,
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    await game.openRoom(categoryIds: board, teams: [long, 'الجدعان']);
    tester
        .state<NavigatorState>(find.byType(Navigator).first)
        .push(MaterialPageRoute<void>(builder: (_) => const HostLobbyScreen()));
    await settle(tester);
    server.ready(server.addPlayer('علي'));
    await settle(tester);
    await game.startGame();
    await settle(tester);
    await settle(tester);
    return server;
  }

  for (final (size, text, lang) in [
    (const Size(892, 412), 1.0, Lang.ar),
    (const Size(740, 360), 1.5, Lang.ar),
    (const Size(640, 360), 1.5, Lang.ar),
    (const Size(640, 360), 1.5, Lang.en),
    (const Size(640, 320), 1.5, Lang.ar),
  ]) {
    testWidgets('the turn reads whole and its tag leaves the score free: '
        '$size, ${lang.name}, text x$text', (tester) async {
      await showBoard(tester, size, text, lang);

      final words = find.descendant(
        of: find.byKey(const ValueKey('turn-chip')),
        matching: find.byWidgetPredicate(
          (w) => w is RichText && w.text.toPlainText().contains(long),
        ),
      );
      final turn = tester.renderObject<RenderParagraph>(words);
      expect(turn.didExceedMaxLines, isFalse, reason: turn.text.toPlainText());
      expect(turn.text.toPlainText(), contains(long));
      // Shrunk at most to a readable size (the pill is tilted, so its
      // scale, not its box on screen).
      final scale = turn.getTransformTo(null).getMaxScaleOnAxis();
      expect(turn.size.height * scale, greaterThanOrEqualTo(12));

      final tag = tester.getRect(
        find.text(lang == Lang.ar ? 'دوركم' : 'Dorkom'),
      );
      final score = find.byWidgetPredicate(
        (w) => w is TeamScore && w.team == 0,
      );
      for (final words in tester.widgetList<Text>(
        find.descendant(of: score, matching: find.byType(Text)),
      )) {
        if (words.data == (lang == Lang.ar ? 'دوركم' : 'Dorkom')) continue;
        final rect = tester.getRect(find.byWidget(words));
        expect(
          tag.overlaps(rect.deflate(1)),
          isFalse,
          reason: '${words.data}: $tag on $rect',
        );
      }
    });
  }

  testWidgets('the host fixes a score: saved, with no error', (tester) async {
    await showBoard(tester, const Size(892, 412), 1.0, Lang.ar);
    await tester.tap(find.byKey(const ValueKey('fix-score')));
    await settle(tester);
    await tester.tap(find.bySemanticsLabel(long).last);
    await settle(tester);
    // Typed into, as a host does: the keyboard is up while it closes.
    await tester.tap(find.byKey(const ValueKey('score-field')));
    await tester.pump();
    await tester.enterText(find.byKey(const ValueKey('score-field')), '0');
    await tester.tap(find.text('+100'));
    await tester.pump();
    await tester.tap(find.text('احفظ'));
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.byKey(const ValueKey('score-field')), findsNothing);
    expect(find.bySemanticsLabel(RegExp('^$long: ١٠٠ نقطة')), findsOneWidget);
  });
}
