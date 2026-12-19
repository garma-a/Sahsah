import { RoomCreation } from "./rooms/create.js";
import { RoomReceipts } from "./platform/receipts.js";
import { GameplayIdentity } from "./platform/identity.js";
import { GameplayRuntime } from "./platform/runtime.js";
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, Req, Res, SerializeOptions, StandardSchemaSerializerInterceptor, UseFilters, UseInterceptors } from "@nestjs/common";
import type { Request, Response } from "express";
import { id, position, schemas } from "./contract.js";
import { GameplayProblemFilter, requireState } from "./platform/problem.js";
import type { Contract } from "./contract.js";
import { RoomOperations } from "./rooms/operations.js";
import { ProjectionService } from "./games/projection.js";
import { GameOperations } from "./games/operations.js";
import { CatalogService } from "./catalog/catalog.js";
import { RoomLifecycle } from "./rooms/lifecycle.js";
import { MediaService } from "./media/media.js";
import { SiteService } from "./site/site.js";
import { ShopService } from "./shop/shop.js";
import { ShopPayments } from "./shop/payments.js";
import { ShopOrders } from "./shop/orders.js";
import { GameplayHttpInterceptor, REPEAT_CONSENT_HEADER } from "./platform/http.js";

@Controller("v1")
@UseFilters(GameplayProblemFilter)
@UseInterceptors(GameplayHttpInterceptor, StandardSchemaSerializerInterceptor)
export class GameplayController {
  constructor(
    readonly runtime: GameplayRuntime,
    readonly identity: GameplayIdentity,
    readonly receipts: RoomReceipts,
    readonly creation: RoomCreation,
    private rooms: RoomOperations,
    private projections: ProjectionService,
    private games: GameOperations,
    private catalog: CatalogService,
    private lifecycle: RoomLifecycle,
    private media: MediaService,
    private site: SiteService,
    private shop: ShopService,
    private shopOrders: ShopOrders,
    private payments: ShopPayments,
  ) {}
  @Get("categories")
  @SerializeOptions({ schema: schemas.CategoryPage })
  async categories(@Query() query: Record<string, unknown>) {
    return this.catalog.categories(query);
  }
  @Get("categories/:categoryId/packs")
  @SerializeOptions({ schema: schemas.PackPage })
  async packs(
    @Req() req: Request,
    @Param("categoryId") categoryId: string,
    @Query() query: Record<string, unknown>,
  ) {
    return this.catalog.packs(
      req.headers.authorization ? await this.identity.actor(req) : undefined,
      id(categoryId),
      query,
    );
  }
  @Get("announcements")
  @SerializeOptions({ schema: schemas.AnnouncementList })
  async announcements(@Query() query: Record<string, unknown>) {
    return this.site.announcements(query);
  }
  @Get("promo-posters")
  @SerializeOptions({ schema: schemas.PromoPosterList })
  async promoPosters(@Query() query: Record<string, unknown>, @Res({ passthrough: true }) res: Response) {
    requireState(Object.keys(query).every((key) => key === "language"), "INVALID_INPUT", 400);
    const { until, value } = await this.site.promoPosters(query);
    const maxAge = Math.max(0, Math.floor((until - Date.now()) / 1000));
    res.setHeader("Cache-Control", `public, max-age=${maxAge}, must-revalidate`);
    return value;
  }
  @Get("pages/:slug")
  @SerializeOptions({ schema: schemas.PublicPage })
  async page(@Param("slug") slug: string, @Query() query: Record<string, unknown>) {
    return this.site.page(slug, query);
  }
  @Get("site")
  @SerializeOptions({ schema: schemas.SiteSettings })
  async siteSettings() {
    return this.site.settings();
  }
  @Get("shop/pricing")
  @SerializeOptions({ schema: schemas.ShopPricing })
  async shopPricing() {
    return this.shop.pricing();
  }
  @Post("shop/quote")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.ShopCheckoutQuote })
  async shopQuote(
    @Req() req: Request,
    @Body({ schema: schemas.ShopCheckoutRequest }) body: Contract<"ShopCheckoutRequest">,
  ) {
    requireState(!this.runtime.options.preview, "SHOP_PROMO_UNAVAILABLE", 503);
    return this.shopOrders.quote(await this.identity.actor(req), body);
  }
  @Post("shop/orders")
  @SerializeOptions({ schema: schemas.ShopOrderReceipt })
  async shopOrder(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body({ schema: schemas.ShopCheckoutRequest }) body: Contract<"ShopCheckoutRequest">,
  ) {
    requireState(!this.runtime.options.preview, "SHOP_PROMO_UNAVAILABLE", 503);
    const { receipt, replayed } = await this.shopOrders.place(
      await this.identity.actor(req), this.receipts.operation(req), body,
    );
    if (replayed) res.setHeader("Idempotency-Replayed", "true");
    return receipt;
  }
  @Get("shop/orders/:orderId")
  @SerializeOptions({ schema: schemas.ShopOrderStatus })
  async shopOrderStatus(@Req() req: Request, @Param("orderId") orderId: string) {
    return this.payments.status(await this.identity.actor(req), id(orderId));
  }
  @Post("payments/paymob/callback")
  @HttpCode(204)
  async paymobCallback(@Body() body: unknown, @Query("hmac") signature: unknown) {
    await this.payments.callback(body, signature);
  }
  @Get("payments/paymob/return/:orderId")
  @HttpCode(303)
  async paymobReturn(@Param("orderId") orderId: string, @Query() query: Record<string, unknown>, @Res() res: Response) {
    res.redirect(303, this.payments.redirect(orderId, query));
  }
  @Post("contact")
  @SerializeOptions({ schema: schemas.ContactReceipt })
  async contact(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body({ schema: schemas.ContactRequest }) body: Contract<"ContactRequest">,
  ) {
    const { receipt, replayed } = await this.site.contact(req, body);
    if (replayed) res.setHeader("Idempotency-Replayed", "true");
    return receipt;
  }
  @Get("gameplay/availability")
  @SerializeOptions({ schema: schemas.Availability })
  availability() {
    this.runtime.enabled();
    return this.runtime.admission.availability();
  }
  @Post("rooms")
  @SerializeOptions({ schema: schemas.CreateRoomReceipt })
  async create(
    @Req() req: Request,
    @Body({ schema: schemas.CreateRoom }) body: Contract<"CreateRoom">,
  ) {
    const actor = await this.identity.actor(req),
      operationId = this.receipts.operation(req);
    await this.lifecycle.prepareCreate(actor, operationId);
    return this.creation.create(actor, operationId, body, req.get(REPEAT_CONSENT_HEADER) !== undefined);
  }
  @Get("rooms/:roomId/invitation")
  @SerializeOptions({ schema: schemas.Invitation })
  async invitation(@Req() req: Request, @Param("roomId") roomId: string) {
    return this.rooms.invitation(await this.identity.actor(req), id(roomId));
  }
  @Get("room-invitations/:code")
  @SerializeOptions({ schema: schemas.InvitationPreview })
  async preview(@Param("code") code: string) {
    return this.rooms.preview(code);
  }
  @Post("room-invitations/:code/memberships")
  @SerializeOptions({ schema: schemas.JoinReceipt })
  async join(
    @Req() req: Request,
    @Param("code") code: string,
    @Body({ schema: schemas.JoinRoom }) body: Contract<"JoinRoom">,
  ) {
    const actor =
        body.identity === "account"
          ? await this.identity.actor(req)
          : undefined,
      operationId = this.receipts.operation(req);
    await this.lifecycle.prepareJoin(code, operationId);
    return this.rooms.join(code, actor, operationId, body);
  }
  @Get("rooms/current")
  @SerializeOptions({ schema: schemas.CurrentRoomResponse })
  async current(@Req() req: Request) {
    return this.lifecycle.current(await this.identity.actor(req));
  }
  @Get("rooms/:roomId")
  @SerializeOptions({ schema: schemas.Snapshot })
  async room(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Query("language") language?: string,
  ) {
    return this.projections.room(
      await this.identity.actor(req),
      id(roomId),
      language,
    );
  }
  @Post("rooms/:roomId/invitation/rotations")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.RoomReceipt })
  async rotate(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.RoomMutation }) body: Contract<"RoomMutation">,
  ) {
    return this.rooms.rotate(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
    );
  }
  @Put("rooms/:roomId/memberships/me/readiness")
  @SerializeOptions({ schema: schemas.MemberReceipt })
  async ready(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.Ready }) body: Contract<"Ready">,
  ) {
    return this.rooms.memberChange(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
      true,
    );
  }
  @Patch("rooms/:roomId/memberships/me")
  @SerializeOptions({ schema: schemas.MemberReceipt })
  async member(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.MemberPatch }) body: Contract<"MemberPatch">,
  ) {
    return this.rooms.memberChange(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
      false,
    );
  }
  @Put("rooms/:roomId/setup")
  @SerializeOptions({ schema: schemas.RoomReceipt })
  async setup(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.SaveSetup }) body: Contract<"SaveSetup">,
  ) {
    return this.rooms.saveSetup(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
    );
  }
  @Post("rooms/:roomId/setup/resolve")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.RoomReceipt })
  async resolveSetup(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.RoomMutation }) body: Contract<"RoomMutation">,
  ) {
    return this.rooms.saveSetup(await this.identity.actor(req), id(roomId), this.receipts.operation(req), body);
  }
  @Post("rooms/:roomId/games")
  @SerializeOptions({ schema: schemas.StartReceipt })
  async start(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.StartGame }) body: Contract<"StartGame">,
  ) {
    return this.games.start(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
      req.get(REPEAT_CONSENT_HEADER) !== undefined,
    );
  }
  @Get("games/:gameId")
  @SerializeOptions({ schema: schemas.Snapshot })
  async game(
    @Req() req: Request,
    @Param("gameId") gameId: string,
    @Query("language") language?: string,
  ) {
    return this.projections.game(
      await this.identity.actor(req),
      id(gameId),
      language,
    );
  }
  @Get("games/:gameId/result")
  @SerializeOptions({ schema: schemas.Result })
  async result(
    @Req() req: Request,
    @Param("gameId") gameId: string,
    @Query("language") language?: string,
  ) {
    return this.projections.game(
      await this.identity.actor(req),
      id(gameId),
      language,
      true,
    );
  }
  @Post("games/:gameId/commands")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.GameCommandReceipt })
  async command(
    @Req() req: Request,
    @Param("gameId") gameId: string,
    @Body({ schema: schemas.GameCommand }) body: Contract<"GameCommand">,
  ) {
    return this.games.command(
      await this.identity.actor(req),
      id(gameId),
      this.receipts.operation(req),
      body,
    );
  }
  @Put("games/:gameId/questions/:boardPosition/:questionPosition/feedback")
  @SerializeOptions({ schema: schemas.FeedbackReceipt })
  async feedback(
    @Req() req: Request,
    @Param("gameId") gameId: string,
    @Param("boardPosition") board: string,
    @Param("questionPosition") question: string,
    @Body({ schema: schemas.FeedbackRequest })
    body: Contract<"FeedbackRequest">,
  ) {
    return this.games.feedback(
      await this.identity.actor(req),
      id(gameId),
      position(board),
      position(question),
      this.receipts.operation(req),
      body,
    );
  }
  @Get("rooms/:roomId/control")
  @SerializeOptions({ schema: schemas.ControlStatus })
  async control(@Req() req: Request, @Param("roomId") roomId: string) {
    return this.lifecycle.status(await this.identity.actor(req), id(roomId));
  }
  @Post("rooms/:roomId/control")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.ControlReceipt })
  async takeover(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.TakeControl }) body: Contract<"TakeControl">,
  ) {
    return this.lifecycle.takeover(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
    );
  }
  @Post("rooms/:roomId/lobby")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.RoomReceipt })
  async lobby(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.RoomMutation }) body: Contract<"RoomMutation">,
  ) {
    return this.lifecycle.replay(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
    );
  }
  @Post("rooms/:roomId/closure")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.RoomReceipt })
  async close(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.RoomMutation }) body: Contract<"RoomMutation">,
  ) {
    return this.lifecycle.close(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
    );
  }
  @Post("rooms/:roomId/memberships/me/departure")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.Receipt })
  async leave(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.Departure }) body: Contract<"Departure">,
  ) {
    return this.lifecycle.memberAction(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
      "leave",
    );
  }
  @Post("rooms/:roomId/memberships/:membershipId/removal")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.MemberReceipt })
  async remove(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Param("membershipId") memberId: string,
    @Body({ schema: schemas.RoomMutation }) body: Contract<"RoomMutation">,
  ) {
    return this.lifecycle.memberAction(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
      "remove",
      id(memberId),
    );
  }
  @Post("rooms/:roomId/memberships/:membershipId/unblock")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.MemberReceipt })
  async unblock(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Param("membershipId") memberId: string,
    @Body({ schema: schemas.RoomMutation }) body: Contract<"RoomMutation">,
  ) {
    return this.lifecycle.memberAction(
      await this.identity.actor(req),
      id(roomId),
      this.receipts.operation(req),
      body,
      "unblock",
      id(memberId),
    );
  }
  @Post("rooms/:roomId/memberships/me/account-binding")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.MemberReceipt })
  async binding(
    @Req() req: Request,
    @Param("roomId") roomId: string,
    @Body({ schema: schemas.Binding }) body: Contract<"Binding">,
  ) {
    return this.lifecycle.bind(
      await this.identity.actor(req),
      await this.identity.identity(String(req.headers["x-guest-proof"] ?? "")),
      id(roomId),
      this.receipts.operation(req),
      body,
    );
  }
  @Get("games/:gameId/questions/:boardPosition/:questionPosition/charades-card")
  @SerializeOptions({ schema: schemas.CharadesCard })
  async charadesCard(
    @Param("gameId") gameId: string,
    @Param("boardPosition") board: string,
    @Param("questionPosition") question: string,
    @Query("t") token: unknown,
  ) {
    this.runtime.enabled();
    return this.media.charadesCard(
      id(gameId),
      position(board),
      position(question),
      typeof token === "string" ? token : "",
    );
  }
  @Post("games/:gameId/media-access")
  @HttpCode(200)
  @SerializeOptions({ schema: schemas.MediaLinks })
  async authorizeMedia(
    @Req() req: Request,
    @Param("gameId") gameId: string,
    @Body({ schema: schemas.MediaRequest }) body: Contract<"MediaRequest">,
  ) {
    return this.media.access(await this.identity.actor(req), id(gameId), body);
  }
}
