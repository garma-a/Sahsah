import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/lobby_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'resume_test.dart' show board;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// The host's room on small phones: every word is whole and big enough to
/// read, and the first player's pill is inside its team's card.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (size, text) in [
    (const Size(640, 360), 1.0),
    (const Size(640, 360), 1.3),
    (const Size(740, 360), 1.5),
    (const Size(892, 412), 1.0),
    // The emulator's smallest screen with big text.
    (const Size(640, 296), 1.5),
    (const Size(640, 296), 2.0),
  ]) {
    for (final lang in Lang.values) {
      testWidgets('the host room is whole: ${size.width.toInt()} wide, '
          '${lang.name}, text x$text', (tester) async {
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
        await game.openRoom(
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
        server.addPlayer('عبد الرحمن', team: 2);
        tester
            .state<NavigatorState>(find.byType(Navigator).first)
            .push(
              MaterialPageRoute<void>(builder: (_) => const HostLobbyScreen()),
            );
        await settle(tester);

        final words = find.descendant(
          of: find.byType(HostLobbyScreen),
          matching: find.byType(Text),
        );
        for (final found in words.evaluate()) {
          final paragraph = tester.renderObject<RenderParagraph>(
            find.descendant(
              of: find.byWidget(found.widget),
              matching: find.byType(RichText),
            ),
          );
          final said = paragraph.text.toPlainText();
          expect(paragraph.didExceedMaxLines, isFalse, reason: said);
          expect(
            paragraph.size.width,
            greaterThanOrEqualTo(
              paragraph.getMinIntrinsicWidth(double.infinity).floorToDouble(),
            ),
            reason: 'a word is broken: $said',
          );
        }
        for (final said in [
          lang == Lang.ar
              ? 'امسحوا الـQR بالكاميرا'
              : 'Emsa7o el QR bel camera',
          lang == Lang.ar ? 'أول مرة؟ إزاي تلعبوا' : 'Awel marra? Ezay tel3abo',
          'sa7sa7.test/join/${server.room!.code}',
          'المضيف',
          'عبد الرحمن',
        ]) {
          final found = find.text(said).first;
          final paragraph = tester.renderObject<RenderParagraph>(found);
          final drawn =
              tester.getRect(found).height /
              paragraph.size.height *
              tester.widget<Text>(found).style!.fontSize! *
              text;
          expect(drawn, greaterThanOrEqualTo(10.5), reason: said);
        }
        for (final said in ['المضيف', 'عبد الرحمن']) {
          final name = find.text(said).first;
          // The nearest: the team's own list.
          final card = find
              .ancestor(of: name, matching: find.byType(SingleChildScrollView))
              .first;
          expect(
            tester.getRect(name).bottom,
            lessThanOrEqualTo(tester.getRect(card).bottom),
            reason: said,
          );
        }
        final pill = find
            .ancestor(
              of: find.text('المضيف').first,
              matching: find.byType(ConstrainedBox),
            )
            .first;
        final card = find
            .ancestor(of: pill, matching: find.byType(SingleChildScrollView))
            .first;
        expect(
          tester.getRect(pill).bottom,
          lessThanOrEqualTo(tester.getRect(card).bottom),
        );
      });
    }
  }

  for (final (size, text, names) in [
    (const Size(892, 412), 1.0, ['عبد الرحمن', 'منى']),
    (const Size(892, 412), 1.0, ['عبد الرحمن', 'منى', 'محمد علي', 'يوسف']),
    (
      const Size(892, 412),
      1.0,
      ['عبد الرحمن', 'منى', 'محمد علي', 'يوسف', 'سارة'],
    ),
    (const Size(892, 412), 1.5, ['عبد الرحمن', 'منى', 'محمد علي', 'يوسف']),
    (const Size(640, 360), 1.0, ['عبد الرحمن', 'منى']),
    // shortcut: with 150% text a small phone shows one player, the next
    // peeks in under it.  Two at once would need a smaller layout.
    (const Size(640, 360), 1.5, ['عبد الرحمن']),
    (const Size(640, 320), 1.5, ['عبد الرحمن']),
  ]) {
    testWidgets('the host sees all ${names.length} players of a team whole: '
        '$size, text x$text', (tester) async {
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
          lang: LangController(Lang.ar),
          game: game,
          sound: SoundController(backend: FakeSound()),
        ),
      );
      await settle(tester);
      await game.openRoom(categoryIds: board, teams: ['النسور', 'الجدعان']);
      tester
          .state<NavigatorState>(find.byType(Navigator).first)
          .push(
            MaterialPageRoute<void>(builder: (_) => const HostLobbyScreen()),
          );
      await settle(tester);
      for (final name in names) {
        final player = server.addPlayer(name, team: 2);
        await settle(tester);
        expect(find.byKey(ValueKey('member-${player.id}')), findsOneWidget);
      }
      for (final player in server.room!.players) {
        final pill = find.byKey(ValueKey('member-${player.id}'));
        final rect = tester.getRect(pill);
        final list = tester.getRect(
          find
              .ancestor(of: pill, matching: find.byType(SingleChildScrollView))
              .first,
        );
        expect(rect.top, greaterThanOrEqualTo(list.top - 0.5));
        expect(rect.bottom, lessThanOrEqualTo(list.bottom + 0.5));
        expect(rect.width, lessThanOrEqualTo(list.width + 0.5));
        final name = tester.getRect(find.text(player.name));
        expect(name.height, greaterThanOrEqualTo(13), reason: player.name);
        expect(rect.contains(name.topLeft), isTrue, reason: player.name);
        expect(rect.contains(name.bottomRight), isTrue, reason: player.name);
      }
    });
  }
}
