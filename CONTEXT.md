# Sahsah

Sahsah is a social trivia game played by two teams under a host's control. This glossary records vocabulary shared by the prototype and the project scope documents.

## Language

**Host**:
The participant who controls the board, question reveal, timer and scoring for a game.
_Avoid_: Admin, moderator, when referring to the person running a game.

**Controlling device**:
The host's current device authorized to run the game; taking over on another device removes the previous device's control.
_Avoid_: Host account, which remains the same when changing devices.

**Guest**:
A participant who joins a host's game without needing to sign in.
_Avoid_: User, when an account is not implied.

**Player**:
One of the people participating in a game, including its host; a game has at most six players in total.
_Avoid_: Guest, when the host is included in the count.

**Viewer**:
A participant other than the host who watches the shared gameplay without operating game controls or playing question audio. A viewer may join anonymously or with an account and counts toward the six-player limit.
_Avoid_: Guest, when describing viewing permissions rather than sign-in status.

**Sign-up ticket**:
Short-lived proof that a player verified a phone number and may finish creating an account for it.

**Lobby**:
The room's preparation stage before its next game, where participants choose teams and confirm readiness while the host prepares the board.

**Lobby setup**:
The host's selected categories/question packs and team setup prepared for the room's next game.
_Avoid_: Game board, before a game has started.

**Ready confirmation**:
A non-host participant's agreement to join the room's next game with its current meaningful setup. Changes to selected content, the roster or team assignments require everyone to confirm again.

**Team**:
One of the two competing sides in a game, with its own name and score, whether or not a player has connected to that side.

**Neutral host**:
A host who controls the game without belonging to either competing team.

**Game**:
One play through a trivia board, ending with a result or an early finish.
_Avoid_: Session, when it could mean an invitation room or a signed-in session.

**Room**:
The invitation space in which a host and guests can stay together across multiple separate games; a host has at most one open room.
_Avoid_: Game, when referring to the shared invitation space.

**Board**:
The game's six selected categories and their six question tiles each, for 36 tiles in total.

**Category**:
A selectable grouping of question packs, such as Football.

**Section**:
A named shelf of categories on the selection screen, such as New categories or Celebrities. A category belongs to one section; sections only organise browsing and do not affect the board.
_Avoid_: Category, when referring to the shelf rather than a selectable item.

**Category cover**:
The public poster artwork that represents a category on the selection screen and on the board.
_Avoid_: Question image, which is private gameplay media.

**Question format**:
The presentation and interaction of an individual question, such as text, image or audio. A pack may mix formats.
_Avoid_: Category, when describing how a question is presented.

**Question pack**:
An authored set of exactly six questions within one category.
_Avoid_: Package, when it could mean a token shop offering.

**Draft pack**:
A pack staff are still preparing or reviewing, which may be incomplete and is unavailable for new games. Every new or imported pack starts as a draft.

**Published pack**:
A playable pack whose six questions and required content/media are valid and ready. Staff may edit it after the public-edit warning.

**Unpublish**:
Returning a published pack to draft, so new games stop choosing it while games already started keep their copy.
_Avoid_: Archive, which hides a pack without changing its publication status.

**Pack preview**:
A staff-only, read-only walk through a pack's questions as players would see them on a phone and on a desktop. It creates no game, spends no token and records no exposure.
_Avoid_: Preview mode, the passcode-gated pre-login site.

**Archived category or pack**:
Content hidden from selection in new games while existing games and progress are preserved. Archiving a category hides its packs without changing their own publication status.

**Deleted pack**:
A pack permanently removed by staff. Staff can delete a pack that is not currently selected in a room and never used in a game.

**Hint stage**:
One of three progressively clearer blur/zoom views with positive decreasing suggested points, beginning at the tile's original value.

**Clue image**:
A question format showing a picture with up to four cumulative clue cards the host reveals one at a time, each reveal lowering the suggested points.
_Avoid_: Hint stage, which is a blur/zoom view of the same picture.

**Charades card**:
A private picture naming what to act, opened only by whoever scans or follows the question's code while it is open, then acted silently for their team.
_Avoid_: Prompt image, which everyone on the shared screen sees.

**Invitation code**:
A six-digit code for entering a room, valid for 24 hours from issue unless rotated earlier. Its expiry does not end an existing game.
_Avoid_: Reconnect credential, which proves an existing guest's identity.

**Guest reconnect credential**:
A private credential retained by an anonymous player's browser or app to restore their existing seat after refresh or restart.

**Completed pack**:
A pack whose six questions have all been resolved for progress credit, including questions resolved with no winning team.

**Question resolution**:
The host's final decision to award a question to one team or to neither team.

**Exposed question**:
A question opened for an account in a game it participates in, including while its device is temporarily disconnected.
_Avoid_: Completed question, when only previous exposure is meant.

**Group-fresh pack**:
A pack whose current questions have not been exposed to any of the game's tracked signed-in players.
_Avoid_: Uncompleted pack, which may already have partially encountered questions.

**Fresh-pack substitution**:
Replacing a chosen category's pack with another group-fresh pack of the same category when the room's players change, so the host keeps the category. When none exists, the host must change the category or accept repeated content.

**Question edit**:
A correction or change that preserves the logical question and its existing seen history.

**Question replacement**:
A new logical question put into an existing pack slot, with its own seen history.
_Avoid_: Typo correction, when the content is meant to be a new question.

**Updated pack**:
A previously completed pack containing replacement questions that are not automatically credited by the earlier completion.

**Explicit departure**:
A player's deliberate action to end participation, preserving earlier progress while stopping future exposure and completion credit.
_Avoid_: Disconnect, which may be temporary and preserves participation.

**Expired game**:
A game whose 24-hour window since the last meaningful host gameplay action has elapsed, ending its opportunity to resume.

**Game token**:
A unit of access that pays for starting one complete game; continuing that game does not spend another token.
_Avoid_: Coin, currency, points.

**Token product**:
A shop offering for purchasing a quantity of game tokens.
_Avoid_: Question pack.

**Token restoration**:
The return of one previously spent game token to its original host account, either because no question was opened before ending or for an approved unrecoverable platform failure.
_Avoid_: Cash refund, which returns money for a purchase.

**Gift**:
A paid or valid zero-cost token order for a recipient identified by verified phone, credited to the bound recipient account rather than the purchaser. Unclaimed gifts do not expire.

**Complimentary credit**:
Nonexpiring game tokens granted by authorized staff with a recorded reason.
_Avoid_: Game restoration, which compensates a particular original game charge.

**Order**:
A buyer's purchase of a priced quantity of game tokens, for themselves or an eligible gift recipient.

**Buyer**:
The signed-in account purchasing an order, including when its tokens are intended for someone else.
_Avoid_: Recipient, when referring to who pays or uses a promo code.

**Beneficiary**:
The account entitled to receive an order's or staff grant's tokens.
_Avoid_: Buyer, when a gift belongs to another account.

**Quantity discount**:
A discount determined by the number of tokens purchased, applied equally through presets and the custom counter.

**Additional discount**:
The single winning eligible gift or promo discount applied after the quantity discount.

**Promo redemption**:
A successful use of the actually applied promo code on a buyer's accepted paid or zero-cost order, including when its tokens are a gift.

**Zero-cost order**:
An order reduced to zero by valid configured discounts, issuing its tokens without a Paymob payment.

**Free campaign**:
A dated allowance for an exact fixed token bundle, limited per buyer and optionally across all buyers, applied automatically or through a code. Recreating an account with the same phone does not reset that campaign’s free allowance.

**Deletion forfeiture**:
The deliberate loss of the exact remaining token bank confirmed by its owner after pending funding has been settled or reviewed, when deleting the account.
_Avoid_: Token expiry, cash refund.

**Retained game content**:
The game's original copied question text and media, available for 12 months after ending before compact results and progress remain. Existing votes remain, while new votes and edits close when that copied content is purged.

**Token bank**:
The account's single combined token balance, containing paid, gifted, promotional and complimentary tokens without expiry.
_Avoid_: Separate expiring balances, when describing the player's bank.

**Payment reversal**:
A confirmed change to a provider payment recorded for internal reconciliation; it is separate from the player's token bank and the game-token restoration flow.

**Token grant**:
Purchased, gifted or complimentary game tokens awarded to an account from an authorized source.
_Avoid_: Game restoration, which returns a particular original game charge.

**Staff account**:
A separate identity authorized to use the staff dashboard under an assigned staff role.
_Avoid_: Player account, even when the same person also plays Sahsah.

**Editor**:
A staff role for content and support work: it manages sections, categories and packs, including publishing, and answers contact messages. It cannot change prices, promotions or tokens, act on player accounts, see sales figures or manage staff.
_Avoid_: Staff, which means every dashboard identity.

**Admin**:
A staff role authorized to manage content, prices, promotions, complimentary credits, support and financial operations.
_Avoid_: Content Admin, which described an earlier, superseded restriction.

**Super Admin**:
An Admin who can also manage staff accounts and staff roles.

**Account ban**:
A reversible staff suspension of a player account with a recorded reason. The account cannot sign in, host or join new games; a game it is already in may finish, and its token bank is kept.
_Avoid_: Deletion, which ends the account; Account flag, which restricts nothing.

**Account flag**:
A staff-only note marking a player account for attention, such as suspected payment abuse. It restricts nothing and is not visible to players.
_Avoid_: Report, which suggests players reporting each other.

**Bulk grant**:
Complimentary credit given by staff in one action to many accounts, with one recorded reason, outside any order.
_Avoid_: Free campaign, which issues tokens through a buyer's zero-cost order.

**Promo code**:
A typed code giving a percentage discount on an eligible website order. A code that has been redeemed can be deactivated but never removed.
_Avoid_: Free campaign, which applies without a code.

**Announcement**:
A dated staff message shown to everyone inside the website and app, with an optional link. It is not a push notification.
_Avoid_: Notification, which implies delivery to a device while the app is closed.

**Promotion**:
A staff-configured discount campaign: either a promo code or a free campaign.
_Avoid_: Promo poster, which is a home-page slide.

**Promo poster**:
A slide in the promotional slideshow that opens over the home page, such as an offer or a new category. It is separate from an announcement, which is the dated message bar at the top of the page.
_Avoid_: Promotion, which is a discount campaign; Announcement, ad banner.

**Backdrop**:
The illustrated scene shown behind a page's content, with a colour wash on top so the content stays readable. Each page has its own backdrop and wash.
_Avoid_: Background, when referring to the swappable illustration rather than a plain page colour.

**Support reply**:
A staff email answer to a contact message, recorded against that message. The player's answers arrive in the support mailbox, not the dashboard.

**Composed format**:
A question format staff define as a base (text, image or audio) and an ordered set of media slots, such as each hint stage and the answer. Staff upload every slot as a finished file prepared elsewhere; Sahsah does not alter media. It adds no new gameplay rules. A game copies the format's definition when it starts, so editing the format never changes a running game; archiving hides it from new questions without invalidating existing ones.
_Avoid_: Built-in format, for memory, clue image and charades, whose interaction is defined in code.

**Points**:
The units used to compare team scores during a game.
_Avoid_: Tokens, balance, when referring to the competition score.

**Question award**:
The points granted to one team when the host resolves a question, defaulting to its current hint-stage value and bounded by the original tile value.

**Score adjustment**:
The recorded difference between a team's previous total and a new nonnegative total entered by the host while the game is active. It changes the overall total while preserving question awards and category results.
_Avoid_: Question award, when correcting an overall score.

**Finished game**:
A game with locked scores, reached automatically after its 36th question resolution or by deliberate early ending.

**Answering timer**:
The question's 60-second answering clock, controlled by the host; a memory question starts it when its picture is first hidden.

**Memory revisit**:
Showing a previously hidden memory picture again without starting a new answering period.

**Franco-Arabic**:
Egyptian Arabic written with Latin letters and numerals, used as the game's left-to-right language format.
_Avoid_: English, when referring to Franco-Arabic content.
