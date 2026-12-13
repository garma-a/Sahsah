// Hand-written from docs/api/openapi.json and docs/api/realtime.schema.json.
// Only what the web UI uses today; bigints travel as decimal strings.

export type Id = string;
export type Revision = string;
export type Language = "ar" | "franco";
export type TeamNumber = 1 | 2;
export type BasePoints = 200 | 400 | 600;

export type CategorySection = { id: Id; name: string; displayOrder: number };
export type Category = {
  id: Id;
  name: string;
  description?: string;
  section?: CategorySection;
  coverUrl?: string;
  publishedPackCount: number;
};
export type Page<T> = { items: T[]; nextCursor?: string };

export type Pack = {
  id: Id;
  categoryId: Id;
  packNumber: number;
  contentRevision: Revision;
  questionCount: 6;
  freshForGroup?: boolean;
  repeatRequired?: boolean;
  eligibilityBasis?: string;
};

export type Selection = {
  boardPosition: number;
  categoryId: Id;
  packId: Id;
  observedRevision: Revision;
  repeatConsentBasis?: string;
};

export type LobbySelection = Selection & {
  categoryName?: string;
  substitution?: "fresh" | "catalog";
  decision?: "repeat" | "unavailable";
  eligibilityBasis?: string;
};

export type TeamPlayer = { membershipId: Id; displayName: string };
/** `players` is absent from an API that predates the roster in game views; callers then fall back to the lobby roster. */
export type Team = { number: number; name: string; score: string; players?: TeamPlayer[] };
export type AvatarKey = "fanous" | "teapot" | "falafel" | "microphone" | "cassette" | "football"
  | "felucca" | "pyramid" | "film-reel" | "oud" | "tarboosh" | "cat";
export type AccountProfile = { displayName: string; avatarKey: AvatarKey | null };

export type Member = {
  id: Id;
  displayName: string;
  teamNumber: TeamNumber | null;
  host: boolean;
  avatarKey?: AvatarKey | null;
  memberVersion: Revision;
  ready: boolean;
};

export type Tile = {
  questionPosition: number;
  basePoints: BasePoints;
  state: "unopened" | "opened" | "revealed" | "resolved";
  winningTeamNumber?: TeamNumber | null;
  awardedPoints?: number;
};
export type BoardCategory = {
  boardPosition: number;
  categoryId: Id;
  packId: Id;
  name: string;
  tiles: Tile[];
};

export type LobbyView = {
  phase: "lobby";
  audience: "host" | "viewer";
  roomId: Id;
  teamOneName: string;
  teamTwoName: string;
  members: Member[];
  selections: LobbySelection[];
  readyGeneration: number;
  idleExpiresAt: string;
  previousGameId?: Id;
};
export type BoardView = {
  phase: "board";
  audience: "host" | "viewer";
  roomId: Id;
  gameId: Id;
  teams: Team[];
  board: BoardCategory[];
  idleExpiresAt: string;
};
export type ImageRef = {
  kind: "image";
  boardPosition: number;
  questionPosition: number;
  role: "prompt_image" | "answer_image" | "hint_image";
  variantNumber: number;
};
export type AudioRef = {
  kind: "audio";
  boardPosition: number;
  questionPosition: number;
  role: "question_audio" | "answer_audio" | "hint_audio";
  variantNumber: number;
};
export type MediaRef = ImageRef | AudioRef;

/** The host clip's play state as presence mirrors it: no reference or URL, only how far along it is. */
export type Playback = { playing: boolean; positionMs: number; durationMs: number; updatedAt: string };

export type Timer =
  | { state: "ready"; remainingMs: number }
  | { state: "running"; remainingMs: number; deadlineAt: string }
  | { state: "paused"; remainingMs: number }
  | { state: "elapsed"; remainingMs: 0 };

export type QuestionFormat =
  | "STANDARD"
  | "IMAGE_BLUR"
  | "IMAGE_ZOOM"
  | "IMAGE_PERSON"
  | "IMAGE_COLOR"
  | "IMAGE_RIDDLE"
  | "IMAGE_MEMORY"
  | "AUDIO_GUESS"
  | "AUDIO_REVERSE"
  | "AUDIO_VOICE"
  | "IMAGE_CLUES"
  | "CHARADES"
  | "COMPOSED";

/** What the audience reads, by format. Only the host's view ever carries an `audio` reference. */
export type QuestionContent =
  | { format: "STANDARD"; prompt: string; image?: ImageRef }
  | { format: "IMAGE_BLUR" | "IMAGE_ZOOM"; prompt: string; image: ImageRef; stageIndex: number; stageSuggestions: number[] }
  | { format: "IMAGE_PERSON" | "IMAGE_COLOR" | "IMAGE_RIDDLE"; prompt: string; image?: ImageRef }
  | { format: "IMAGE_MEMORY"; memoryPhase: "ready"; instruction: string }
  | { format: "IMAGE_MEMORY"; memoryPhase: "viewing_first"; instruction: string; image: ImageRef }
  | { format: "IMAGE_MEMORY"; memoryPhase: "recall"; prompt: string }
  | { format: "IMAGE_MEMORY"; memoryPhase: "revisit"; prompt: string; image: ImageRef }
  | { format: "AUDIO_GUESS" | "AUDIO_REVERSE"; prompt: string; durationMs: number; audio?: AudioRef }
  | { format: "AUDIO_VOICE"; prompt: string; durationMs: number; hint?: string; audio?: AudioRef }
  /** The picture stays; each revealed clue card replaces the previous one (cards repeat earlier clues). */
  | { format: "IMAGE_CLUES"; prompt: string; image: ImageRef; clue?: ImageRef; stageIndex: number; stageSuggestions: number[] }
  /** Everyone sees the code; only whoever opens it sees the card (ADR 0019). */
  | { format: "CHARADES"; prompt: string; cardUrl: string }
  /** A staff-defined format: stage 0 is the base, each hint stage replaces it. Audio stages carry `audio` for the host only. */
  | {
      format: "COMPOSED";
      label: string;
      baseKind: "text" | "image" | "audio";
      prompt?: string;
      stageIndex: number;
      stageSuggestions?: number[];
      mediaKind: "none" | "image" | "audio";
      image?: ImageRef;
      durationMs?: number;
      audio?: AudioRef;
    };

/** The private charades card, fetched by the page its code opens. */
export type CharadesCard = { url: string; expiresAt: string; contentType: string; width?: number; height?: number };

export type AnswerContent = {
  format: QuestionFormat;
  text: string;
  image?: ImageRef;
  colorHex?: string;
  forwardAudio?: AudioRef;
  /** Composed formats: the host's answer clip and its length. */
  audio?: AudioRef;
  durationMs?: number;
};

export type CommandName =
  | "open_question"
  | "return_to_board"
  | "advance_hint"
  | "show_memory"
  | "hide_memory"
  | "pause_timer"
  | "resume_timer"
  | "reset_timer"
  | "reveal_answer"
  | "resolve_question"
  | "adjust_score"
  | "end_game";

/** The open question (phase "question") or its revealed answer (phase "answer"). Only the host gets `controls`. */
export type QuestionView = {
  phase: "question" | "answer";
  audience: "host" | "viewer";
  roomId: Id;
  gameId: Id;
  boardPosition: number;
  questionPosition: number;
  basePoints: BasePoints;
  /** The current hint stage's value: the default award, never above `basePoints`. */
  suggestedPoints: number;
  teams: Team[];
  timer: Timer;
  idleExpiresAt: string;
  question: QuestionContent;
  answer?: AnswerContent;
  controls?: CommandName[];
};

export type CategoryResult = {
  boardPosition: number;
  categoryId: Id;
  name: string;
  resolvedCount: number;
  teamOneAwardPoints: number;
  teamTwoAwardPoints: number;
  winningTeamNumber: TeamNumber | null;
};
export type ResultTeam = {
  number: number;
  name: string;
  score: string;
  questionAwardTotal: number;
  manualAdjustmentTotal: string;
  players?: TeamPlayer[];
};
export type GameResult = {
  gameId: Id;
  roomId: Id;
  status: "finished" | "expired" | "failed";
  endReason: "completed" | "host_ended" | "host_left" | "idle_timeout" | "platform_failure";
  endedAt: string;
  resolvedQuestionCount: number;
  winningTeamNumber: TeamNumber | null;
  teams: ResultTeam[];
  categories: CategoryResult[];
};
export type ResultView = {
  phase: "result";
  audience: "host" | "viewer";
  result: GameResult;
};
export type GameView = BoardView | QuestionView | ResultView;
export type RoomView = LobbyView | GameView;

export type LobbySource = { roomVersion: Revision };
export type GameSource = {
  roomVersion: Revision;
  gameId: Id;
  gameVersion: Revision;
  gameProjectionVersion: Revision;
};
export type Source = LobbySource | GameSource;

export type Snapshot =
  | { source: LobbySource; serverTime: string; language: Language; view: LobbyView }
  | { source: GameSource; serverTime: string; language: Language; view: GameView };

export type Receipt = {
  operationId: Id;
  roomId: Id;
  roomVersion: Revision;
  gameId?: Id;
  gameVersion?: Revision;
  membershipId?: Id;
  membershipVersion?: Revision;
  controllerGeneration?: Revision;
  readyGeneration?: number;
  effect: "changed" | "none";
  accessState?: "live" | "revoked" | "closed";
};

/** CreateRoom team names allow up to 20 Unicode code points after trimming. */
export const NEW_TEAM_NAME_LIMIT = 20;
export type CreateRoom = {
  teamOneName: string;
  teamTwoName: string;
  hostTeamNumber: TeamNumber | null;
  selections: Selection[];
  proposedControlSecret: string;
};

export type Invitation = { code: string; joinUrl: string; issuedAt: string; expiresAt: string };
export type InvitationPreview = {
  joinable: boolean;
  gameInProgress?: boolean;
  awaitingLobby?: boolean;
  suggestedTeamNumber?: TeamNumber;
  teamOneName: string;
  teamTwoName: string;
  availableSeats: number;
  expiresAt: string;
  admission: "open" | "paused";
};
export type ControlStatus = {
  roomId: Id;
  roomControllerGeneration: Revision;
  currentGameId?: Id;
  gameControllerGeneration?: Revision;
};
/** One of the signed-in account's games, from `GET /v1/accounts/me/history`. Scores are exact decimal strings. */
export type AccountGame = {
  gameId: Id;
  roomId: Id;
  status: "active" | "finished" | "expired";
  startedAt: string;
  endedAt?: string;
  teams: { number: 1 | 2; name: string; score: string }[];
  /** The account's team; absent when it had none. */
  teamNumber?: 1 | 2;
  /** Only for ended games where the account had a team. */
  outcome?: "won" | "lost" | "tie";
};

/** Totals and packs come with the first page only. */
export type AccountHistory = Page<AccountGame> & {
  gamesPlayed?: number;
  gamesWon?: number;
  packs?: { categoryId: Id; packsPlayed: number }[];
};

export type CurrentRoom = {
  roomId: Id;
  roomVersion: Revision;
  focus: "lobby" | "game" | "result";
  currentGameId?: Id;
};

export type PreviewSession = AccountProfile & {
  credential: string;
  expiresAt: string;
  accountId: Id;
};

export type IdentityMode = "preview" | "phone";
/** `tokenBalance` is what the account holds now; starting a game spends one token. */
export type SignedInAccount = AccountProfile & { accountId: Id; phone: string; preferredLocale: Language; tokenBalance: number };
export type SignInCodeRequest = { phone: string };
export type SignInCodeSent = { challengeId: Id; expiresAt: string; resendAfter: string; codeLength: number };
export type SignInVerificationRequest = { challengeId: Id; code: string };
export type SignInSuccess = { outcome: "signed_in"; customToken: string; account: SignedInAccount };
export type SignInVerification = SignInSuccess | { outcome: "profile_required"; signUpTicket: string; ticketExpiresAt: string };
export type SignUpRequest = { signUpTicket: string; displayName: string; preferredLocale?: Language };

export type JoinAccount = { identity: "account"; displayName: string; teamNumber: TeamNumber };
export type JoinAnonymous = { identity: "anonymous"; displayName: string; teamNumber: TeamNumber; reconnectSecret: string };

export type SelectionConflict = {
  boardPosition: number;
  categoryId: Id;
  selectedPackId: Id;
  reason: "archived" | "content_changed" | "freshness_changed" | "no_fresh_pack";
  alternatives: Pack[];
};

export type Announcement = {
  id: Id;
  title: string;
  body: string;
  linkLabel?: string;
  linkUrl?: string;
  startsAt: string;
  endsAt?: string;
};
export type AnnouncementList = { items: Announcement[] };
export type PublicPageSlug = "about" | "privacy" | "terms" | "faq";
export type FaqItem = { question: string; answer: string };
/** About, privacy and terms carry plain-text `body`; the FAQ carries `items`. Never HTML. */
export type PublicPage = { slug: PublicPageSlug; title: string; body?: string; items?: FaqItem[]; updatedAt: string };
export type PromoPoster = {
  id: Id;
  imageUrl: string;
  title: string;
  body: string;
  tag?: string;
  linkLabel?: string;
  linkUrl?: string;
  /** ISO time the poster stops showing; absent when it has no end. */
  endsAt?: string;
};

export type PromoPosterList = { items: PromoPoster[] };

export type SiteSettings = {
  identityMode: IdentityMode;
  repeatConsent?: boolean;
  logoUrl?: string;
  logoWidth?: number;
  logoHeight?: number;
  supportPhone?: string;
  whatsapp?: string;
  supportEmail?: string;
  facebookUrl?: string;
  instagramUrl?: string;
  tiktokUrl?: string;
  /** Lines of the moving banner on Home, set in Admin; absent when there are none. */
  ticker?: TickerItem[];
};

export type TickerItem = { text: string; link?: string };
/** The server's price for one quantity, quantity discount applied. Money is in EGP piastres. */
export type ShopQuote = {
  quantity: number;
  subtotalMinor: number;
  tierMinimumQuantity?: number;
  tierDiscountBps: number;
  tierReductionMinor: number;
  totalMinor: number;
};
/** Website token prices as staff set them; `quotes` holds every quantity from min to max, in order. */
export type ShopPricing = {
  currency: "EGP";
  pricingVersion: string;
  unitPriceMinor: number;
  minQuantity: number;
  maxQuantity: number;
  bundleQuantities: number[];
  bundles?: { quantity: number; priceMinor?: number }[];
  quotes: ShopQuote[];
  /** False when this server cannot take paid checkouts; zero-cost orders still work. */
  paymentAvailable: boolean;
};
export type ShopCheckoutRequest = {
  quantity: number;
  promoCode?: string;
  gift?: { phone: string };
  replacesPendingOrderId?: Id;
  expectedQuote?: Pick<ShopCheckoutQuote, "pricingVersion" | "totalMinor">;
};
export type ShopCheckoutQuote = ShopQuote & {
  currency: "EGP";
  pricingVersion: string;
  unitPriceMinor: number;
  offerSubtotalMinor: number;
  promoDiscountBps: number;
  promoReductionMinor: number;
  giftDiscountBps?: number;
  giftReductionMinor?: number;
};
export type ShopOrderReceipt = {
  orderId: Id;
  operationId: Id;
  acceptedAt: string;
  paymentState: "not_required" | "pending" | "paid" | "cancelled";
  checkoutUrl?: string;
  quote: ShopCheckoutQuote;
};
export type ShopOrderStatus = {
  orderId: Id;
  status: "pending" | "declined" | "paid" | "failed" | "needs_review";
  checkoutUrl?: string;
  giftCredited?: boolean;
  giftDeliveryBlocked?: boolean;
  tokensCredited?: number;
  balance?: number;
  isGift: boolean;
  recipientPhone?: string;
};
export type ContactRequest = { phone?: string } & (
  | { kind: "support"; reason: "technical" | "purchase" | "account" | "refund"; email: string; message: string; name?: string; website?: string }
  | { kind: "business"; businessKind: "business" | "influencer" | "question_removal"; email: string; message: string; handle?: string; name?: string; website?: string }
  | { kind: "experience"; rating?: number; message?: string; email?: string; name?: string; website?: string }
);
export type ContactReceipt = { id: Id; receivedAt: string };

export type ProblemBody = {
  type: string;
  title: string;
  status: number;
  code: string;
  requestId: string;
  detail?: string;
  retryAt?: string;
  attemptsRemaining?: number;
  eligibleQuantity?: number;
  orderId?: Id;
  /** For SHOP_ORDER_ALREADY_PENDING: the same purchase is open, or the open paid-order limit is reached. */
  reason?: "same_purchase" | "open_order_limit";
  existingRoomId?: Id;
  unreadyMembershipIds?: Id[];
  currentRoomVersion?: Revision;
  currentGameVersion?: Revision;
  currentMembershipVersion?: Revision;
  currentReadyGeneration?: number;
  selectionConflicts?: SelectionConflict[];
};

type Pointer = { expectedGameVersion: Revision; boardPosition: number; questionPosition: number };
export type GameCommand =
  | ({ name: "open_question" } & Pointer)
  | ({ name: "return_to_board" } & Pointer)
  | ({ name: "advance_hint" } & Pointer)
  | ({ name: "show_memory" } & Pointer)
  | ({ name: "hide_memory" } & Pointer)
  | ({ name: "pause_timer" } & Pointer)
  | ({ name: "resume_timer" } & Pointer)
  | ({ name: "reset_timer" } & Pointer)
  | ({ name: "reveal_answer" } & Pointer)
  | ({ name: "resolve_question"; winningTeamNumber: TeamNumber | null; awardedPoints?: number } & Pointer)
  | { name: "adjust_score"; expectedGameVersion: Revision; teamNumber: TeamNumber; targetTotal: string }
  | { name: "end_game"; expectedGameVersion: Revision };

export type MediaLink = {
  ref: MediaRef;
  url: string;
  expiresAt: string;
  contentType: string;
  byteSize: string;
  durationMs?: number;
  width?: number;
  height?: number;
};
export type MediaLinks = { links: MediaLink[]; serverTime: string };


export type ContentPreviewStep = {
  kind: "question" | "hint" | "clue" | "memory_show" | "memory_hide" | "answer";
  question: QuestionContent;
  suggestedPoints: number;
  answer?: AnswerContent;
};

export type ContentPreviewSlot = {
  questionPosition: number;
  basePoints: BasePoints;
  question: { steps: ContentPreviewStep[] }
    | { incomplete: true; format: QuestionFormat; prompt: string; answer: string }
    | null;
};

export type ContentPreview = {
  category: Pick<Category, "id" | "name" | "coverUrl">;
  packNumber: number;
  slots: ContentPreviewSlot[];
  links: MediaLink[];
  expiresAt: string;
  serverTime: string;
};
