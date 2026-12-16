import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/app.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/core/session/host_session.dart';
import 'package:sahsah_mobile/features/game/game_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'game_controller_test.dart' show board;
import 'home_test.dart' show settle;
import 'support/fake_server.dart';

/// A sign-in that expired while the app was closed: no token until renewed.
class _Expired extends HostSession {
  _Expired(super.api, super.prefs);

  bool renewed = false;

  @override
  String? get credential => renewed ? super.credential : null;

  @override
  Future<void> renewIfDue({bool force = false}) async => renewed = true;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('a room closed while the app was shut is dropped at start', (
    tester,
  ) async {
    final server = FakeServer();
    final before = await server.game();
    await tester.runAsync(
      () => before.openRoom(categoryIds: board, teams: ['أ', 'ب']),
    );
    expect(before.hasRoom, isTrue);
    server.room!.closed = true;
    before.dispose();

    final prefs = await SharedPreferences.getInstance();
    final game = GameController(
      api: server.api,
      session: _Expired(server.api, prefs),
      prefs: prefs,
      connect: server.connect,
    );
    expect(game.hasRoom, isTrue);
    await tester.pumpWidget(
      SahsahApp(api: server.api, game: game, lang: LangController(Lang.ar)),
    );
    await settle(tester);

    // Home offers "play", not a room that no longer exists.
    expect(game.hasRoom, isFalse);
    expect(prefs.getString(GameController.roomKey), isNull);
  });
}
