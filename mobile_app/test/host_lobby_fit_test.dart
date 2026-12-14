import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/lobby_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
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
          final card = find.ancestor(
            of: name,
            matching: find.byType(SingleChildScrollView),
          );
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
        final card = find.ancestor(
          of: pill,
          matching: find.byType(SingleChildScrollView),
        );
        expect(
          tester.getRect(pill).bottom,
          lessThanOrEqualTo(tester.getRect(card).bottom),
        );
      });
    }
  }
}
