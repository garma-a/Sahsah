import assert from "node:assert/strict";
import { test } from "node:test";
import { reconnectableSeat, selectRoomRole } from "../src/lib/room-role.ts";

const roomId = "room";
const owner = { roomId, accountId: "owner", ownedRoomId: roomId };
const anonymousSeat = { code: "123456", membershipId: "guest", displayName: "Guest", secret: "guest-proof" };
const control = { controlSecret: "host-proof", generation: "1" };

test("the owner claims the room instead of using a saved anonymous seat", () => {
  assert.deepEqual(selectRoomRole({ ...owner, seat: anonymousSeat }), { kind: "claim" });
});

test("the owner with saved control opens the host view", () => {
  assert.deepEqual(selectRoomRole({ ...owner, seat: anonymousSeat, hostRoom: control }), { kind: "host", control });
});

test("a signed-in non-owner can reconnect to their saved seat", () => {
  const player = { roomId, accountId: "player", ownedRoomId: "other-room", hostRoom: control };
  const accountSeat = { code: "123456", membershipId: "player", displayName: "Player", accountId: "player" };
  for (const seat of [anonymousSeat, accountSeat]) {
    assert.deepEqual(selectRoomRole({ ...player, seat }), { kind: "guest", seat });
  }
  assert.deepEqual(selectRoomRole({ ...player, hostRoom: undefined, seat: { ...accountSeat, accountId: "other-account" } }), { kind: "join" });
});

test("a signed-out browser restores an anonymous seat or goes to join", () => {
  assert.deepEqual(selectRoomRole({ roomId, seat: anonymousSeat }), { kind: "guest", seat: anonymousSeat });
  assert.deepEqual(selectRoomRole({ roomId }), { kind: "join" });
  assert.deepEqual(selectRoomRole({ roomId, seat: { ...anonymousSeat, accountId: "player", secret: undefined } }), { kind: "join" });
});

test("a saved seat can be reopened by choice only when it still holds its own proof", () => {
  const accountSeat = { code: "123456", membershipId: "player", displayName: "Player", accountId: "player" };
  assert.equal(reconnectableSeat(anonymousSeat), anonymousSeat);
  assert.equal(reconnectableSeat(anonymousSeat, "owner"), anonymousSeat);
  assert.equal(reconnectableSeat({ ...anonymousSeat, secret: undefined }), undefined);
  assert.equal(reconnectableSeat(accountSeat), undefined);
  assert.equal(reconnectableSeat(accountSeat, "other"), undefined);
  assert.equal(reconnectableSeat(accountSeat, "player"), accountSeat);
  assert.equal(reconnectableSeat(undefined, "player"), undefined);
});

test("a saved control proof the lookup does not confirm still opens as host so the server can say why", () => {
  for (const ownedRoomId of [undefined, "other-room"]) {
    assert.deepEqual(selectRoomRole({ roomId, accountId: "owner", ownedRoomId, hostRoom: control }), { kind: "host", control });
  }
  assert.deepEqual(selectRoomRole({ roomId, ownedRoomId: undefined, hostRoom: control }), { kind: "join" });
});
