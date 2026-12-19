import { ApiError, LANGUAGE, request, setApiIdentityMode, type Auth } from "./client";
import type {
  AccountHistory,
  AccountProfile,
  AnnouncementList,
  Category,
  ContactReceipt,
  ContactRequest,
  CharadesCard,
  ControlStatus,
  CreateRoom,
  CurrentRoom,
  GameCommand,
  Id,
  Invitation,
  InvitationPreview,
  JoinAccount,
  JoinAnonymous,
  MediaLinks,
  MediaRef,
  Pack,
  Page,
  PreviewSession,
  PromoPosterList,
  Receipt,
  Selection,
  ShopCheckoutRequest,
  ShopCheckoutQuote,
  ShopOrderReceipt,
  ShopOrderStatus,
  Snapshot,
  SiteSettings,
  SignedInAccount,
  SignInCodeRequest,
  SignInCodeSent,
  SignInSuccess,
  SignInVerification,
  SignInVerificationRequest,
  SignUpRequest,
  TeamNumber,
} from "./types";

export async function listCategories(signal?: AbortSignal): Promise<Category[]> {
  const items: Category[] = [];
  let cursor: string | undefined;
  do {
    const page = await request<Page<Category>>("/categories", {
      query: { language: LANGUAGE, limit: 50, cursor },
      signal,
    });
    items.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor && items.length < 500);
  return items;
}

/** Follow scan cursors, including empty pages, until a playable pack is found. */
export async function firstPack(categoryId: Id, auth: Auth, options: { freshOnly?: boolean; roomId?: Id } = {}): Promise<Pack | undefined> {
  let cursor: string | undefined;
  do {
    const page: Page<Pack> = await request(`/categories/${categoryId}/packs`, {
      auth,
      query: { language: LANGUAGE, limit: 1, ...options, cursor },
    });
    if (page.items[0]) return page.items[0];
    cursor = page.nextCursor;
  } while (cursor);
}

export function previewSession(input: {
  passcode?: string;
  credential?: string;
  displayName?: string;
}): Promise<PreviewSession> {
  return request<PreviewSession>("/preview/sessions", { method: "POST", body: input });
}

export function updateAccountProfile(auth: Auth, operationId: string, body: Partial<AccountProfile>): Promise<AccountProfile> {
  return request("/accounts/me", { method: "PATCH", auth, operationId, body });
}

export function accountHistory(auth: Auth, cursor?: string, signal?: AbortSignal): Promise<AccountHistory> {
  return request(`/accounts/me/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, { auth, signal });
}

export function currentOwnedRoom(auth: Auth, signal?: AbortSignal): Promise<{ room?: CurrentRoom }> {
  return request("/rooms/current", { auth, signal });
}

let supportsRepeatConsent = false;

function repeatConsentHeaders(): HeadersInit | undefined {
  return supportsRepeatConsent ? { "X-Sahsah-Repeat-Consent": "1" } : undefined;
}

export function createRoom(
  auth: Auth,
  operationId: string,
  body: CreateRoom,
): Promise<Receipt> {
  return request("/rooms", { method: "POST", auth, operationId, body, headers: repeatConsentHeaders() });
}

export function getRoom(roomId: Id, auth: Auth, signal?: AbortSignal): Promise<Snapshot> {
  return request(`/rooms/${roomId}`, { auth, query: { language: LANGUAGE }, signal });
}

export function getInvitation(roomId: Id, auth: Auth, signal?: AbortSignal): Promise<Invitation> {
  return request(`/rooms/${roomId}/invitation`, { auth, signal });
}

export function previewInvitation(code: string, signal?: AbortSignal): Promise<InvitationPreview> {
  return request(`/room-invitations/${code}`, { signal });
}

/** ADR 0019: the code is the credential, so this sends no account or seat proof. */
export function charadesCard(gameId: string, board: number, question: number, token: string, signal?: AbortSignal): Promise<CharadesCard> {
  return request(`/games/${gameId}/questions/${board}/${question}/charades-card`, { query: { t: token }, signal });
}

export function joinRoom(
  code: string,
  operationId: string,
  body: JoinAnonymous | JoinAccount,
  auth?: Auth,
): Promise<Receipt> {
  return request(`/room-invitations/${code}/memberships`, { method: "POST", operationId, body, auth });
}

export function sendSignInCode(body: SignInCodeRequest, operationId: string): Promise<SignInCodeSent> {
  return request("/sign-in/codes", { method: "POST", body, operationId });
}

export function verifySignInCode(body: SignInVerificationRequest, operationId: string): Promise<SignInVerification> {
  return request("/sign-in/verifications", { method: "POST", body, operationId });
}

export function signUp(body: SignUpRequest, operationId: string): Promise<SignInSuccess> {
  return request("/sign-in/accounts", { method: "POST", body, operationId });
}

export function getMe(auth: Auth, signal?: AbortSignal): Promise<SignedInAccount> {
  return request("/me", { auth, signal });
}

export function getShopQuote(auth: Auth, body: ShopCheckoutRequest, signal?: AbortSignal): Promise<ShopCheckoutQuote> {
  return request("/shop/quote", { method: "POST", auth, body, signal });
}

/** The order body for a saved intent; a retry resends exactly what the key first carried. */
export function shopOrderRequest(intent: {
  quantity: number; promoCode: string; gift?: { phone: string }; replacesPendingOrderId?: Id;
  expectedQuote?: ShopCheckoutRequest["expectedQuote"];
}): ShopCheckoutRequest {
  return {
    quantity: intent.quantity, ...(intent.promoCode ? { promoCode: intent.promoCode } : {}),
    ...(intent.gift ? { gift: { phone: intent.gift.phone } } : {}),
    ...(intent.replacesPendingOrderId ? { replacesPendingOrderId: intent.replacesPendingOrderId } : {}),
    ...(intent.expectedQuote ? { expectedQuote: intent.expectedQuote } : {}),
  };
}

export function placeShopOrder(auth: Auth, operationId: string, body: ShopCheckoutRequest): Promise<ShopOrderReceipt> {
  return request("/shop/orders", { method: "POST", auth, operationId, body });
}

export function getShopOrder(auth: Auth, orderId: Id, signal?: AbortSignal): Promise<ShopOrderStatus> {
  return request(`/shop/orders/${orderId}`, { auth, signal });
}

// Every mutating call below takes its Idempotency-Key from the caller, which creates and keeps one key per
// intent (see use-intent-keys.ts), so a retry after a lost response recovers the same outcome.

export function setReadiness(
  roomId: Id,
  auth: Auth,
  operationId: string,
  input: { expectedMembershipVersion: string; expectedReadyGeneration: number; ready: boolean },
): Promise<Receipt> {
  return request(`/rooms/${roomId}/memberships/me/readiness`, { method: "PUT", auth, operationId, body: input });
}

export function updateOwnMembership(
  roomId: Id,
  auth: Auth,
  operationId: string,
  input: {
    expectedMembershipVersion: string;
    expectedReadyGeneration: number;
    teamNumber?: TeamNumber;
    displayName?: string;
  },
): Promise<Receipt> {
  return request(`/rooms/${roomId}/memberships/me`, { method: "PATCH", auth, operationId, body: input });
}

export function saveRoomSetup(roomId: Id, auth: Auth, operationId: string, body: {
  expectedRoomVersion: string;
  teamOneName: string;
  teamTwoName: string;
  hostTeamNumber: TeamNumber | null;
  selections: Selection[];
}): Promise<Receipt> {
  return request(`/rooms/${roomId}/setup`, { method: "PUT", auth, operationId, body });
}

export function resolveRoomSetup(roomId: Id, auth: Auth, operationId: string, expectedRoomVersion: string): Promise<Receipt> {
  return request(`/rooms/${roomId}/setup/resolve`, { method: "POST", auth, operationId, body: { expectedRoomVersion } });
}

export function startGame(
  roomId: Id,
  auth: Auth,
  operationId: string,
  input: { expectedRoomVersion: string; expectedReadyGeneration: number },
): Promise<Receipt> {
  return request(`/rooms/${roomId}/games`, { method: "POST", auth, operationId, body: input, headers: repeatConsentHeaders() });
}

export function executeCommand(gameId: Id, auth: Auth, operationId: string, command: GameCommand): Promise<Receipt> {
  return request(`/games/${gameId}/commands`, { method: "POST", auth, operationId, body: command });
}

/** Short-lived signed links for the images and sounds of the current view. Never log or store the URLs. */
export function mediaAccess(gameId: Id, auth: Auth, refs: MediaRef[], signal?: AbortSignal): Promise<MediaLinks> {
  return request(`/games/${gameId}/media-access`, { method: "POST", auth, body: { refs }, signal });
}

/** Host: move the room from the finished game's result back to the lobby to play again. */
export function returnToLobby(roomId: Id, auth: Auth, operationId: string, expectedRoomVersion: string): Promise<Receipt> {
  return request(`/rooms/${roomId}/lobby`, { method: "POST", auth, operationId, body: { expectedRoomVersion } });
}

/** Host: remove a member from the lobby. A known account is also blocked from rejoining. */
export function removeMember(roomId: Id, membershipId: Id, auth: Auth, operationId: string, expectedRoomVersion: string): Promise<Receipt> {
  return request(`/rooms/${roomId}/memberships/${membershipId}/removal`, { method: "POST", auth, operationId, body: { expectedRoomVersion } });
}

/** Host: issue a fresh 6-digit room code (codes expire a day after they are issued). */
export function rotateInvitation(roomId: Id, auth: Auth, operationId: string, expectedRoomVersion: string): Promise<Receipt> {
  return request(`/rooms/${roomId}/invitation/rotations`, { method: "POST", auth, operationId, body: { expectedRoomVersion } });
}

export function closeRoom(roomId: Id, auth: Auth, operationId: string, expectedRoomVersion: string): Promise<Receipt> {
  return request(`/rooms/${roomId}/closure`, { method: "POST", auth, operationId, body: { expectedRoomVersion } });
}

export function getControlStatus(roomId: Id, auth: Auth): Promise<ControlStatus> {
  return request(`/rooms/${roomId}/control`, { auth });
}

export function takeControl(
  roomId: Id,
  auth: Auth,
  operationId: string,
  input: { expectedControllerGeneration: string; proposedControlSecret: string },
): Promise<Receipt> {
  return request(`/rooms/${roomId}/control`, { method: "POST", auth, operationId, body: input });
}

export function listAnnouncements(signal?: AbortSignal): Promise<AnnouncementList> {
  return request("/announcements", { query: { language: LANGUAGE }, signal });
}

export function listPromoPosters(signal?: AbortSignal): Promise<PromoPosterList> {
  return request("/promo-posters", { query: { language: LANGUAGE }, signal });
}

export async function getSiteSettings(signal?: AbortSignal): Promise<SiteSettings> {
  const settings = await request<SiteSettings>("/site", { signal });
  if (settings.identityMode !== "preview" && settings.identityMode !== "phone") {
    throw new ApiError(500, "INTERNAL_ERROR");
  }
  if (typeof window !== "undefined") {
    setApiIdentityMode(settings.identityMode);
    supportsRepeatConsent = settings.repeatConsent === true;
  }
  return settings;
}

/** `auth` links the message to the signed-in account; an anonymous visitor sends none. */
export function sendContact(auth: Auth, operationId: string, body: ContactRequest): Promise<ContactReceipt> {
  return request("/contact", { method: "POST", auth, operationId, body });
}
