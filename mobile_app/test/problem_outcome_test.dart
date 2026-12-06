import 'package:flutter_test/flutter_test.dart';
import 'package:sahsah_mobile/core/api/problems.dart';

/// One table says what each problem code does to the room; the live socket
/// and the HTTP calls both read it.
void main() {
  test('every room code has one outcome', () {
    const table = {
      'ROOM_CLOSED': RoomOutcome.gone,
      'ROOM_EXPIRED': RoomOutcome.gone,
      'GAME_EXPIRED': RoomOutcome.gone,
      'NOT_FOUND': RoomOutcome.gone,
      'PARTICIPATION_ENDED': RoomOutcome.gone,
      'MEMBERSHIP_REVOKED': RoomOutcome.removed,
      'CONTROLLER_FENCED': RoomOutcome.controlLost,
      'FRESH_CONTROL_SECRET_REQUIRED': RoomOutcome.controlLost,
      'UNAUTHENTICATED': RoomOutcome.signInAgain,
      'INVALID_PROOF': RoomOutcome.signInAgain,
      'CREDENTIAL_EXPIRED': RoomOutcome.signInAgain,
      'FORBIDDEN': RoomOutcome.show,
      'RATE_LIMITED': RoomOutcome.show,
      'SOMETHING_NEW': RoomOutcome.show,
    };
    for (final MapEntry(key: code, value: outcome) in table.entries) {
      expect(roomOutcome(code), outcome, reason: code);
    }
  });

  test('the socket retries only what a retry can fix', () {
    expect(isTemporaryProblem('RATE_LIMITED'), isTrue);
    expect(isTemporaryProblem('FORBIDDEN'), isFalse);
    expect(isTemporaryProblem('NOT_FOUND'), isFalse);
    expect(isTemporaryProblem('UNAUTHENTICATED'), isFalse);
  });
}
