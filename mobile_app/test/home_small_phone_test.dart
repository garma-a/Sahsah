import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/home/promo_banner.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// Home's middle column on the narrowest phones: the banner's words used to
/// be cut and its dots ran off the stage. Any overflow fails.
void main() {
  setUpAll(loadAppFonts);
  setUp(() => SharedPreferences.setMockInitialValues({}));

  for (final (name, size, camera) in [
    ('568 wide', const Size(568, 320), 0.0),
    ('640 wide with a camera hole', const Size(640, 360), 50.0),
  ]) {
    for (final lang in Lang.values) {
      for (final text in [1.0, 1.5]) {
        testWidgets('home fits: $name, ${lang.name}, text x$text', (
          tester,
        ) async {
          tester.view.physicalSize = size * 2;
          tester.view.devicePixelRatio = 2;
          tester.view.padding = FakeViewPadding(left: camera * 2);
          tester.platformDispatcher.textScaleFactorTestValue = text;
          addTearDown(tester.view.reset);
          addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
          final server = FakeServer();
          await tester.pumpWidget(
            SahsahApp(
              api: server.api,
              lang: LangController(lang),
              game: await server.game(),
              sound: SoundController(backend: FakeSound()),
            ),
          );
          await settle(tester);
          await settle(tester);

          // The slide's title and button are whole, and big enough to read.
          final banner = find.byType(PromoBanner).first;
          final promo = tester.widget<PromoBanner>(banner).promo;
          for (final (words, least) in [
            (promo.title, 18.0),
            (promo.cta!, 9.0),
          ]) {
            final found = find.descendant(
              of: banner,
              matching: find.text(words),
            );
            final paragraph = tester.renderObject<RenderParagraph>(found);
            expect(paragraph.didExceedMaxLines, isFalse, reason: words);
            final drawn =
                tester.getRect(found).height /
                paragraph.size.height *
                tester.widget<Text>(found).style!.fontSize! *
                text;
            expect(drawn, greaterThanOrEqualTo(least), reason: words);
          }
        });
      }
    }
  }
}
