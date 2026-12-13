import { formatDigits } from "@/lib/format";
import type { IdentityMode } from "./types";

// Friendly Arabic text for every problem code a player or host can reach from this UI.
// The wire carries stable `code` values (RFC 9457); we never show the server's own text.

const byCode: Record<string, string> = {
  // identity
  UNAUTHENTICATED: "الكود السري مش صح. اتأكد منه وجرّب تاني.",
  INVALID_PHONE: "الرقم ده مش رقم موبايل صحيح. اتأكد من الدولة والرقم.",
  RESEND_TOO_SOON: "استنى شوية قبل ما تطلب كود جديد.",
  PHONE_DAILY_LIMIT: "طلبت أكواد كتير للرقم ده النهارده. جرّب تاني بعد ما وقت الانتظار يخلص.",
  OTP_SENDING_PAUSED: "مش قادرين نبعت أكواد دلوقتي. جرّب تاني بعد شوية.",
  OTP_RECIPIENT_UNREACHABLE: "مقدرناش نوصل للرقم ده على واتساب. اتأكد إن عليه واتساب.",
  OTP_DELIVERY_FAILED: "مقدرناش نبعت الكود على واتساب. جرّب تاني كمان شوية.",
  CODE_INCORRECT: "الكود مش صح.",
  CODE_ATTEMPTS_EXHAUSTED: "خلصت محاولاتك للكود ده. اطلب كود جديد.",
  CODE_EXPIRED: "الكود ده مبقاش شغال. اطلب كود جديد.",
  SIGN_UP_EXPIRED: "الوقت خلص. ابدأ تسجيل الدخول من الأول.",
  INVALID_PROOF: "الجلسة خلصت. ادخل تاني من الأول.",
  ACCOUNT_BANNED: "الحساب ده موقوف ومينفعش يلعب أو يدخل لعبة جديدة. لو محتاج تفاصيل كلم فريق صحصح.",
  CREDENTIAL_EXPIRED: "الجلسة خلصت. ادخل تاني من الأول.",
  CONTROLLER_FENCED: "الغرفة بتتدار من جهاز تاني دلوقتي.",
  FRESH_CONTROL_SECRET_REQUIRED: "الغرفة بتتدار من جهاز تاني. كمّل من هنا لو عايز تاخد التحكم.",
  STREAM_REPLACED: "الغرفة اتفتحت على جهاز تاني.",
  // limits and capacity
  RATE_LIMITED: "حاولت كتير في وقت قصير. استنى لحظة وجرّب تاني.",
  SERVER_AT_CAPACITY: "السيرفر زحمة دلوقتي. جرّب تاني كمان شوية.",
  ADMISSION_PAUSED: "السيرفر زحمة دلوقتي. جرّب تاني كمان شوية.",
  SERVICE_BUSY: "السيرفر مشغول لحظة. جرّب تاني.",
  SERVICE_UNAVAILABLE: "السيرفر مش متاح دلوقتي. جرّب تاني بعد شوية.",
  GAMEPLAY_DISABLED: "اللعبة مقفولة دلوقتي. جرّب تاني بعد شوية.",
  PRESSURE_UNAVAILABLE: "السيرفر مش متاح دلوقتي. جرّب تاني بعد شوية.",
  INTERNAL_ERROR: "حصلت مشكلة عندنا. جرّب تاني.",
  // input
  INVALID_INPUT: "في بيانات مش مظبوطة. راجع اللي كتبته وجرّب تاني.",
  INVALID_INVITATION: "الكود لازم يكون ٦ أرقام.",
  INVALID_IDENTIFIER: "الرابط مش صح.",
  PACK_PREVIEW_UNAVAILABLE: "لينك المعاينة مش شغّال أو مدّته خلصت. افتح معاينة جديدة من لوحة الإدارة.",
  NOT_FOUND: "ملقيناش اللي بتدور عليه.",
  // rooms and joining
  ROOM_ALREADY_OPEN: "عندك غرفة مفتوحة بالفعل.",
  ACCOUNT_ALREADY_PLAYING: "إنت داخل لعبة تانية دلوقتي.",
  ROOM_FULL: "الغرفة اتملت. بتاخد ٥ لاعبين غير المضيف.",
  ROOM_CLOSED: "الغرفة اتقفلت.",
  ROOM_EXPIRED: "الغرفة انتهت. اطلب من المضيف كود جديد.",
  INVITATION_EXPIRED: "الكود انتهى. اطلب من المضيف كود جديد.",
  INVITATION_UNAVAILABLE: "الكود ده مش شغال. تأكد منه مع المضيف.",
  ALREADY_JOINED: "إنت داخل الغرفة دي بالفعل.",
  MEMBERSHIP_REVOKED: "المضيف شالك من الغرفة.",
  PARTICIPATION_ENDED: "خرجت من اللعبة دي.",
  LOBBY_NOT_OPEN: "الغرفة مش بتستقبل لاعبين دلوقتي.",
  GAME_ALREADY_STARTED: "اللعبة بدأت بالفعل.",
  // lobby and start
  MEMBERS_NOT_READY: "لسه في لاعبين مش جاهزين.",
  HOST_SETUP_REQUIRED: "كمّل تجهيز اللعبة الأول: ٦ فئات واسمين للفريقين.",
  SIX_CATEGORIES_REQUIRED: "لازم تختار ٦ فئات بالظبط.",
  INVALID_SELECTION: "في فئة مش مظبوطة. اختار تاني.",
  SELECTION_CHANGED: "الباقة اللي كانت مختارة اتغيرت. حدّث الفئات وراجع الاختيار.",
  CONTENT_NOT_READY: "في فئة لسه مش جاهزة. اختار فئة تانية.",
  REPEAT_CONSENT_REQUIRED: "في فئة ممكن تكون أسئلتها اتشافت قبل كده. راجع الفئة قبل ما تبدأ.",
  REPEAT_BASIS_CHANGED: "الاختيار اللي وافقت عليه اتغير. راجع الفئة تاني.",
  INSUFFICIENT_TOKENS: "محتاج توكن عشان تبدأ اللعبة",
  // versions and conflicts
  STALE_ROOM_VERSION: "الغرفة اتحدثت من شخص تاني. جرّب تاني.",
  STALE_MEMBER_VERSION: "بياناتك اتحدثت. جرّب تاني.",
  STALE_READY_GENERATION: "حد غيّر في الغرفة. أكد جاهزيتك تاني.",
  STALE_GAME_VERSION: "اللوحة اتحدثت. جرّب تاني.",
  OPERATION_CONFLICT: "الطلب ده اتبعت قبل كده بتفاصيل مختلفة. جرّب تاني.",
  SHOP_ORDER_ALREADY_PENDING: "في طلب مفتوح للتوكنز دي. كمّل الدفع من نفس الطلب.",
  SHOP_PRICE_CHANGED: "السعر اتغيّر. راجع السعر الجديد قبل ما تكمل.",
  // SHOP_ORDER_ALREADY_PENDING with reason "open_order_limit" (3 open paid orders from the last day).
  SHOP_OPEN_ORDER_LIMIT: "عندك ٣ طلبات مفتوحة. كمّل واحد منهم أو استنى يوم.",
  STATE_CONFLICT: "الحالة اتغيرت. جرّب تاني.",
  // token shop
  PROMO_CODE_INVALID: "اكتب كود خصم صحيح من ٣ لـ٣٢ حرف أو رقم.",
  PROMO_CODE_NOT_FOUND: "ملقيناش كود الخصم ده. اتأكد من الكود.",
  PROMO_CODE_INACTIVE: "كود الخصم ده مش شغّال دلوقتي.",
  PROMO_CODE_NOT_STARTED: "كود الخصم ده لسه مبدأش.",
  PROMO_CODE_EXPIRED: "صلاحية كود الخصم ده خلصت.",
  PROMO_CODE_WRONG_QUANTITY: "كود الخصم ده متاح لعدد توكنز مختلف.",
  PROMO_BUYER_LIMIT_REACHED: "استخدمت الكود ده كل المرات المتاحة ليك.",
  PROMO_GLOBAL_LIMIT_REACHED: "كل الاستخدامات المتاحة لكود الخصم ده خلصت.",
  SHOP_VERIFIED_PHONE_REQUIRED: "لازم يكون رقم موبايلك متأكد عشان تكمل الطلب.",
  PROMO_CODE_ATTEMPTS_LIMITED: "جرّبت أكواد غلط كتير. استنى دقيقة وجرّب تاني.",
  SHOP_PROMO_UNAVAILABLE: "استخدام أكواد الخصم مش متاح دلوقتي.",
  SHOP_ZERO_COST_UNAVAILABLE: "العرض المجاني للعدد ده مش متاح دلوقتي.",
  SHOP_GIFT_PHONE_INVALID: "اكتب رقم موبايل مصري صحيح للهدية.",
  SHOP_SELF_GIFT: "اختار رقم صاحبك. مينفعش تبعت الهدية لرقمك.",
  SHOP_ORDER_STORAGE_UNAVAILABLE: "مش قادرين نحفظ طلبك في المتصفح. جرّب تاني لما التخزين يبقى متاح.",
  PAYMENT_NOT_AVAILABLE: "الدفع أونلاين مش متاح دلوقتي.",
  // game
  INVALID_TRANSITION: "مش ممكن تعمل ده دلوقتي.",
  INVALID_POSITION: "السؤال ده مش موجود.",
  QUESTION_NOT_CURRENT: "السؤال ده مش المفتوح دلوقتي.",
  QUESTION_UNAVAILABLE: "السؤال ده مش متاح.",
  RETURN_TO_BOARD_FIRST: "ارجع للوحة الأول.",
  GAME_EXPIRED: "اللعبة انتهت بسبب الخمول.",
  GAME_FINISHED: "اللعبة خلصت.",
  CONTENT_PURGED: "المحتوى ده مش متاح تاني.",
  // client-side
  NETWORK: "مفيش اتصال بالسيرفر. اتأكد من النت وجرّب تاني.",
  TIMEOUT: "السيرفر اتأخر في الرد. جرّب تاني.",
};

const byStatus: Record<number, string> = {
  400: "في بيانات مش مظبوطة.",
  401: "لازم تدخل تاني.",
  403: "مش مسموح لك تعمل ده.",
  404: "ملقيناش اللي بتدور عليه.",
  409: "الحالة اتغيرت. جرّب تاني.",
  410: "ده مش متاح تاني.",
  429: "حاولت كتير. استنى لحظة.",
  503: "السيرفر مش متاح دلوقتي. جرّب تاني بعد شوية.",
};

export function problemMessage(code: string, status: number, mode?: IdentityMode, attemptsRemaining?: number): string {
  if (code === "UNAUTHENTICATED" && mode !== "preview") return "سجّل دخولك تاني.";
  if (code === "CODE_INCORRECT" && attemptsRemaining !== undefined) {
    return `${byCode.CODE_INCORRECT} المحاولات الباقية: ${formatDigits(attemptsRemaining)}.`;
  }
  return byCode[code] ?? byStatus[status] ?? "حصلت مشكلة. جرّب تاني.";
}

/** Codes that mean the stored identity is no longer accepted and sign-in must be repeated. */
export function isIdentityRejected(code: string): boolean {
  return code === "INVALID_PROOF" || code === "CREDENTIAL_EXPIRED" || code === "UNAUTHENTICATED";
}

/** The contact form refuses a client for an hour, not a moment, so it says so instead of "wait a moment". */
export function contactProblemMessage(code: string, status: number, mode?: IdentityMode): string {
  if (code === "INVALID_PHONE") return "اكتب رقم موبايل مصري صحيح.";
  if (code === "RATE_LIMITED") return "بعتّ رسائل كتير. جرّب تاني بعد شوية.";
  return problemMessage(code, status, mode);
}

export const joinAwaitingLobbyMessage = "اللعبة لسه خالصة. استنى المضيف يرجع للوبي وجرّب تاني";
