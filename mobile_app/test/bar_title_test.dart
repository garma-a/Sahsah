import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/setup_screen.dart';
import 'package:sahsah_mobile/features/shell/app_route.dart';
import 'package:sahsah_mobile/features/shell/hud.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// The white top bar shows its whole title on the smallest phones: it
/// shrinks before it's cut, and the bar leaves the camera its room once.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  const camera = 50.0;

  for (final lang in Lang.values) {
    for (final text in [1.0, 1.5]) {
      testWidgets('bar titles are whole: ${lang.name}, text x$text', (
        tester,
      ) async {
        tester.view.physicalSize = const Size(640, 360) * 2;
        tester.view.devicePixelRatio = 2;
        tester.view.padding = const FakeViewPadding(left: camera * 2);
        tester.platformDispatcher.textScaleFactorTestValue = text;
        addTearDown(tester.view.reset);
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await tester.runAsync(loadAppFonts);
        final server = FakeServer();
        final words = LangController(lang);
        await tester.pumpWidget(
          SahsahApp(
            api: server.api,
            lang: words,
            game: await server.game(),
            sound: SoundController(backend: FakeSound()),
          ),
        );
        await settle(tester);

        void expectWhole(Type bar, String title) {
          final found = find.descendant(
            of: find.byType(bar),
            matching: find.text(title),
          );
          final paragraph = tester.renderObject<RenderParagraph>(found);
          expect(paragraph.didExceedMaxLines, isFalse, reason: title);
          final drawn = tester.getRect(found).height / paragraph.size.height;
          final size = paragraph.textScaler.scale(22) * drawn;
          // The app's smallest text is 12.
          expect(size, greaterThanOrEqualTo(12), reason: title);
        }

        final shell = tester.widget<ShellNav>(find.byType(ShellNav).first);
        for (final route in AppRoute.values) {
          if (route == AppRoute.home || route == AppRoute.play) continue;
          shell.go(route);
          await settle(tester);
          expectWhole(GameHud, routeTitle(words, route));
        }
        shell.go(AppRoute.home);
        await settle(tester);
        tester
            .state<NavigatorState>(find.byType(Navigator).first)
            .push(MaterialPageRoute<void>(builder: (_) => const SetupScreen()));
        await settle(tester);
        expectWhole(PillBar, words.t('اختاروا ٦ فئات', 'Ekhtaro 6 fe2at'));
        expect(tester.getRect(find.byType(PillBar)).left, camera + 16);
      });
    }
  }
}
