import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lucide_icons_flutter/lucide_icons_600.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/theme/app_theme.dart';
import 'package:sahsah_mobile/features/shop/shop_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'screen_reader_test.dart' show pickBoard, press;
import 'sound_test.dart' show FakeSound;

import 'support/fake_server.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('a signed-in host leads the first team by name', (tester) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: await server.game(hostName: 'منى'),
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    await press(tester, RegExp(r'^العب. '));
    await pickBoard(tester);
    await press(tester, 'التالي');
    expect(find.widgetWithText(TextField, 'منى'), findsOneWidget);
    expect(find.widgetWithText(TextField, 'الجدعان'), findsOneWidget);
    semantics.dispose();
  });

  testWidgets('no tokens: the start is refused in the low-balance colours, '
      'and the room stays open', (tester) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final server = FakeServer()..broke = true;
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
    await press(tester, RegExp(r'^العب. '));
    await pickBoard(tester);
    await press(tester, 'التالي');
    await press(tester, 'افتح الغرفة');
    await press(tester, 'ابدأ اللعبة');

    expect(find.textContaining('كل لعبة بتحتاج توكن واحد'), findsOneWidget);
    final bar = tester.widget<SnackBar>(find.byType(SnackBar));
    expect(bar.backgroundColor, AppColors.darkRed);
    expect(find.byIcon(LucideIcons600.coins), findsWidgets);
    // Still in the lobby, ready to start once there's a token.
    expect(find.bySemanticsLabel('ابدأ اللعبة'), findsOneWidget);

    // Pressing the note opens the token shop; the room waits on home.
    await tester.tap(find.byKey(const ValueKey('low-balance-to-shop')));
    await settle(tester);
    expect(find.byType(ShopPage), findsOneWidget);
    expect(find.bySemanticsLabel('ابدأ اللعبة'), findsNothing);
    expect(game.hasRoom, isTrue);
    semantics.dispose();
  });

  testWidgets('ending a game leads with "keep playing"; the winner is '
      'crowned', (tester) async {
    final semantics = tester.ensureSemantics();
    tester.view.physicalSize = const Size(892 * 3, 412 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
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

    await press(tester, RegExp(r'^العب. '));
    await pickBoard(tester);
    await press(tester, 'التالي');
    await press(tester, 'افتح الغرفة');
    // The lobby: no players joined, so the game starts at once.
    await press(tester, 'ابدأ اللعبة');
    await press(tester, RegExp('باقي ٦ أسئلة'));
    await press(tester, RegExp('^سؤال ١،'));
    await press(tester, 'إظهار الإجابة');
    await press(tester, RegExp('^الفراعنة، معاهم'));
    await press(tester, 'أكّد');
    await tester.pump(const Duration(seconds: 5));
    await settle(tester);
    await press(tester, 'رجوع للوحة');

    // The safe choice is the inviting one, and it keeps the game going.
    await press(tester, 'أنهي اللعبة');
    expect(find.text('كمّلوا اللعب'), findsOneWidget);
    await tester.tap(find.byKey(const ValueKey('confirm-cancel')));
    await settle(tester);
    expect(game.game!.finished, isFalse);
    expect(find.text('كمّلوا اللعب'), findsNothing);

    // Ending it shows the winner's card with its crown.
    await press(tester, 'أنهي اللعبة');
    await tester.tap(find.byKey(const ValueKey('confirm-ok')));
    await settle(tester);
    expect(find.text('الفايز هو'), findsOneWidget);
    expect(find.text('الفراعنة'), findsWidgets);
    expect(find.byIcon(LucideIcons600.crown), findsOneWidget);
    // Let the confetti fall.
    await tester.pump(const Duration(seconds: 3));
    semantics.dispose();
  });
}
