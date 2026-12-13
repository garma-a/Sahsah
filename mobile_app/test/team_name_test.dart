import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/board_screen.dart';
import 'package:sahsah_mobile/features/game/lobby_screen.dart';
import 'package:sahsah_mobile/features/game/results_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';

/// Long names show whole, broken only between words: the teams' in the lobby,
/// on the winner buttons and the results, the categories' on the posters and
/// over the question.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  const teams = ['محمد عبد الرحمن علي', 'Mohamed AbdelRahman'];

  void expectWhole(WidgetTester tester, String name, int times) {
    final shown = tester
        .renderObjectList<RenderParagraph>(find.text(name))
        .toList();
    expect(shown, hasLength(times), reason: name);
    for (final text in shown) {
      expect(text.didExceedMaxLines, isFalse, reason: name);
      // Broken between words only.
      expect(
        text.size.width,
        greaterThanOrEqualTo(
          text.getMinIntrinsicWidth(double.infinity).floorToDouble(),
        ),
        reason: name,
      );
    }
  }

  for (final (name, size, text) in [
    ('phone', const Size(892, 412), 1.0),
    ('smallest phone', const Size(667, 375), 1.0),
    ('small phone at 150%', const Size(740, 360), 1.5),
  ]) {
    testWidgets('long names are never cut: $name', (tester) async {
      tester.view.physicalSize = size * 3;
      tester.view.devicePixelRatio = 3;
      tester.platformDispatcher.textScaleFactorTestValue = text;
      addTearDown(tester.view.reset);
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      final server = FakeServer();
      final game = await server.game();
      await game.openRoom(
        categoryIds: [
          'cat-90s',
          'cat-football',
          'cat-emoji',
          'cat-places',
          'cat-cinema',
          'cat-songs',
        ],
        teams: teams,
      );
      await tester.pumpWidget(
        SahsahApp(
          api: server.api,
          lang: LangController(Lang.ar),
          game: game,
          sound: SoundController(backend: FakeSound()),
        ),
      );
      await settle(tester);
      final navigator = tester.state<NavigatorState>(
        find.byType(Navigator).first,
      );
      Future<void> show(Widget page) async {
        navigator.push(MaterialPageRoute<void>(builder: (_) => page));
        await settle(tester);
      }

      await show(const HostLobbyScreen());
      expectWhole(tester, teams[0], 1);
      expectWhole(tester, teams[1], 1);
      for (final category in fakeBoardNames) {
        expectWhole(tester, category, 1);
      }
      navigator.pop();
      await settle(tester);

      await game.startGame();
      await show(const BoardScreen());
      for (final category in fakeBoardNames) {
        expectWhole(tester, category, 1);
      }
      // The turn's tag doesn't change its team's card.
      final cards = find.byType(TeamScore);
      expect(tester.getSize(cards.first), tester.getSize(cards.last));

      await tester.tap(find.text(fakeBoardNames.first));
      await settle(tester);
      await tester.tap(find.byKey(const ValueKey('question-cat-90s-0')));
      await settle(tester);
      expectWhole(tester, fakeBoardNames.first, 1);
      await game.reveal('cat-90s-0');
      await settle(tester);
      for (final (t, team) in teams.indexed) {
        final name = find.descendant(
          of: find.byKey(ValueKey('award-team-$t')),
          matching: find.text(team),
        );
        // On two lines (17 high each), not squeezed onto one.
        expect(
          tester.getSize(name).height,
          greaterThan(17 * 1.5 * text),
          reason: team,
        );
      }
      await game.award('cat-90s-0', 0);
      await settle(tester);
      navigator.popUntil((route) => route.isFirst);
      await settle(tester);
      await game.open('cat-football-0');
      await game.reveal('cat-football-0');
      await game.award('cat-football-0', 1);
      await game.setScore(1, 600);
      await game.end();
      await show(const ResultsScreen());
      // The podium's tag and the category's ribbon; the winner's title too.
      expectWhole(tester, teams[0], 2);
      expectWhole(tester, teams[1], 3);
      await tester.pump(const Duration(seconds: 3));
    });
  }
}
