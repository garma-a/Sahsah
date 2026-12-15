import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/ui/game_button.dart';
import 'package:sahsah_mobile/core/ui/play_button.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart' show pumpApp;
import 'support/fake_api.dart';
import 'tap_targets_test.dart' show loadAppFonts;

/// A button's words keep clear of its outline: never touching it, never cut.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  void expectRoom(WidgetTester tester, Finder button, String text) {
    final face = tester.getRect(button);
    final words = tester.getRect(
      find.descendant(of: button, matching: find.text(text)),
    );
    expect(words.left - face.left, greaterThanOrEqualTo(12), reason: text);
    expect(face.right - words.right, greaterThanOrEqualTo(12), reason: text);
  }

  for (final lang in Lang.values) {
    for (final scale in [1.0, 1.5]) {
      testWidgets('"try again" on categories: ${lang.name}, text x$scale', (
        tester,
      ) async {
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await tester.runAsync(loadAppFonts);
        await pumpApp(
          tester,
          lang: lang,
          size: const Size(640, 360),
          api: fakeApi(handler: (_) async => throw http.ClientException('off')),
        );
        await tester.tap(
          find
              .bySemanticsLabel(RegExp(lang == Lang.ar ? 'الفئات' : 'Fe2at'))
              .first,
        );
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 600));
        final text = lang == Lang.ar ? 'جرّب تاني' : 'Garrab tany';
        expectRoom(
          tester,
          find.ancestor(of: find.text(text), matching: find.byType(PlayButton)),
          text,
        );
      });

      for (final size in [const Size(640, 360), const Size(892, 412)]) {
        testWidgets('the shop button: $size, ${lang.name}, text x$scale', (
          tester,
        ) async {
          tester.platformDispatcher.textScaleFactorTestValue = scale;
          addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
          await tester.runAsync(loadAppFonts);
          await pumpApp(tester, lang: lang, size: size);
          await tester.tap(
            find
                .bySemanticsLabel(
                  RegExp(
                    lang == Lang.ar ? r'المتجر$' : r'(?:el matgar|El Matgar)$',
                  ),
                )
                .first,
          );
          await tester.pump();
          await tester.pump(const Duration(milliseconds: 600));
          final button = find.byKey(const ValueKey('shop-pay'));
          expect(tester.widget(button), isA<GameButton>());
          final text = tester
              .widgetList<Text>(
                find.descendant(of: button, matching: find.byType(Text)),
              )
              .single
              .data!;
          expectRoom(tester, button, text);
        });
      }
    }
  }
}
