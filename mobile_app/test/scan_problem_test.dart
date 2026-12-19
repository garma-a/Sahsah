import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/audio/sound.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/join/scan_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_flow_test.dart' show settle;
import 'sound_test.dart' show FakeSound;
import 'support/fake_server.dart';

// Seen on the emulator: with the camera refused, the reason ran past the
// scan square and the dimming around it hid half of it.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('without a camera, the reason is not dimmed by the square', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(892, 412) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    final server = FakeServer();
    await tester.pumpWidget(
      SahsahApp(
        api: server.api,
        lang: LangController(Lang.ar),
        game: server.guest(),
        sound: SoundController(backend: FakeSound()),
      ),
    );
    await settle(tester);
    tester
        .state<NavigatorState>(find.byType(Navigator).first)
        .push(MaterialPageRoute<void>(builder: (_) => const ScanScreen()));
    await settle(tester);
    final square = find.byWidgetPredicate(
      (w) =>
          w is CustomPaint &&
          w.painter.runtimeType.toString() == '_WindowPainter',
    );
    const hint = 'وجّه الكاميرا على الكود اللي على شاشة المضيف';
    expect(square, findsOneWidget);
    expect(find.text(hint), findsOneWidget);

    // The phone says no to the camera.
    final camera = tester
        .widget<MobileScanner>(find.byType(MobileScanner))
        .controller!;
    camera.value = camera.value.copyWith(
      isInitialized: true,
      error: const MobileScannerException(
        errorCode: MobileScannerErrorCode.permissionDenied,
      ),
    );
    await settle(tester);
    expect(
      find.textContaining('اسمح بيها من إعدادات الموبايل'),
      findsOneWidget,
    );
    expect(square, findsNothing);
    expect(find.text(hint), findsNothing);
  });
}
