import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/core/i18n/lang.dart';
import 'package:sahsah_mobile/features/game/ui/game_ui.dart';
import 'package:sahsah_mobile/features/shared/form_widgets.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'home_test.dart' show pumpApp, tapText;

/// No dead ends, links that look like the app's buttons, and an empty card
/// that doesn't shout.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('a slow "opening…" offers the way home after 8 seconds', (
    tester,
  ) async {
    await tester.pumpWidget(
      LangScope(
        controller: LangController(Lang.ar),
        child: MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => const Scaffold(
                      body: Column(
                        children: [Text('بنفتح الغرفة…'), HomeAfterWait()],
                      ),
                    ),
                  ),
                ),
                child: const Text('open'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 7));
    expect(find.text('الرئيسية'), findsNothing);
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('الرئيسية'), findsOneWidget);
    await tester.tap(find.text('الرئيسية'));
    await tester.pumpAndSettle();
    expect(find.text('open'), findsOneWidget);
  });

  testWidgets('the empty "continue" card is paper, not a dark block', (
    tester,
  ) async {
    await pumpApp(tester, size: const Size(892, 412));
    await tapText(tester, 'حسابي');
    final card = find.ancestor(
      of: find.text('كمّل من مكان ما وقفت'),
      matching: find.byType(DesignPanel),
    );
    expect(tester.widget<DesignPanel>(card.first).color, Colors.white);
  });
}
