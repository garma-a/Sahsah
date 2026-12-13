import assert from "node:assert/strict";
import { test } from "node:test";
import { readFile } from "node:fs/promises";
import "reflect-metadata";
import { RequestMethod } from "@nestjs/common";
import { AccountProfileController } from "../dist/gameplay/accounts/profile.js";
import { ContentPreviewController } from "../dist/gameplay/content-preview/content-preview.js";
import { GameplayController } from "../dist/gameplay/controller.js";
import { SignInController } from "../dist/gameplay/sign-in/controller.js";
import { openapi, schemas } from "../dist/gameplay/contract.js";

test("CreateRoom limits trimmed names to 20 code points and SaveSetup keeps accepting old names", () => {
  const selections = Array.from({ length: 6 }, (_, index) => ({
    boardPosition: index + 1,
    categoryId: "cfc245e3-6e61-4a1d-a4f6-387f351e6e9a",
    packId: "589236d8-4445-4476-ac9b-6c80e0a76115",
    observedRevision: "1",
  }));
  const teamOneName = "س".repeat(19) + "🎬";
  const setup = { teamOneName, teamTwoName: "الفريق التاني", hostTeamNumber: 1, selections };
  const create = { ...setup, proposedControlSecret: "A".repeat(43) };
  assert.equal(schemas.CreateRoom.parse({ ...create, teamOneName: ` ${teamOneName} ` }).teamOneName, teamOneName);
  for (const name of ["teamOneName", "teamTwoName"]) {
    const legacy = teamOneName + "م";
    assert.equal(schemas.CreateRoom.safeParse({ ...create, [name]: legacy }).success, false);
    assert.equal(schemas.SaveSetup.safeParse({ ...setup, expectedRoomVersion: "0", [name]: legacy }).success, true);
  }
});

test("ContactRequest accepts refund and question removal and rejects unknown topics", () => {
  const details = { email: "player@example.test", message: "Please help with my request." };
  const refund = { ...details, kind: "support", reason: "refund" };
  const removal = { ...details, kind: "business", businessKind: "question_removal" };
  assert.deepEqual(schemas.ContactRequest.parse(refund), refund);
  assert.deepEqual(schemas.ContactRequest.parse(removal), removal);
  assert.equal(schemas.ContactRequest.safeParse({ ...refund, reason: "question_removal" }).success, false);
  assert.equal(schemas.ContactRequest.safeParse({ ...removal, businessKind: "refund" }).success, false);
});

test("shop contracts accept new quantities and optional bundle prices", () => {
  const pricing = {
    currency: "EGP", pricingVersion: "3", unitPriceMinor: 10000, minQuantity: 1, maxQuantity: 20,
    bundleQuantities: [20, 7], paymentAvailable: false,
    quotes: Array.from({ length: 20 }, (_, i) => ({
      quantity: i + 1, subtotalMinor: 10000, tierDiscountBps: 0, tierReductionMinor: 0, totalMinor: 10000,
    })),
  };
  assert.deepEqual(schemas.ShopPricing.parse(pricing), pricing, "old response shape is still valid");
  const bundles = [{ quantity: 20, priceMinor: 79999 }, { quantity: 7 }];
  assert.deepEqual(schemas.ShopPricing.parse({ ...pricing, bundles }).bundles, bundles);
  for (const quantity of [0, 21, 3.5]) {
    assert.equal(schemas.ShopPricing.safeParse({ ...pricing, bundleQuantities: [quantity] }).success, false);
    assert.equal(schemas.ShopPricing.safeParse({ ...pricing, bundles: [{ quantity }] }).success, false);
  }
  assert.equal(schemas.ShopPricing.safeParse({ ...pricing, bundles: [{ quantity: 7, priceMinor: 0 }] }).success, false);
  assert.equal(schemas.ShopPricing.safeParse({ ...pricing, bundleQuantities: [1, 2, 3, 4, 5, 6, 7, 8, 9] }).success, false);
  const problem = { type: "about:blank", title: "Wrong quantity", status: 409,
    code: "PROMO_CODE_WRONG_QUANTITY", requestId: "cfc245e3-6e61-4a1d-a4f6-387f351e6e9a", eligibleQuantity: 7 };
  assert.equal(schemas.Problem.parse(problem).eligibleQuantity, 7);
  assert.equal(schemas.Problem.safeParse({ ...problem, eligibleQuantity: 21 }).success, false);
  const order = { quantity: 7, expectedQuote: { pricingVersion: "3", totalMinor: 79999 } };
  assert.deepEqual(schemas.ShopCheckoutRequest.parse(order), order);
  assert.equal(schemas.ShopCheckoutRequest.safeParse({ quantity: 7, expectedQuote: { totalMinor: 79999 } }).success, false);
});

test("Nest route, status, request and response contracts match the reviewed OpenAPI", async () => {
  assert.deepEqual(
    openapi,
    JSON.parse(
      await readFile(
        new URL("../../../docs/api/openapi.json", import.meta.url),
      ),
    ),
  );
  assert.deepEqual(
    JSON.parse(
      await readFile(
        new URL(
          "../src/gameplay/contracts/realtime.schema.json",
          import.meta.url,
        ),
      ),
    ),
    JSON.parse(
      await readFile(
        new URL("../../../docs/api/realtime.schema.json", import.meta.url),
      ),
    ),
  );
  const operations = [];
  const controllers = [
    [GameplayController, ""],
    [SignInController, ""],
    [AccountProfileController, "accounts/"],
    [ContentPreviewController, ""],
  ];
  for (const [controller, prefix] of controllers) {
    for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      const fn = controller.prototype[name];
      if (typeof fn !== "function" || !Reflect.hasMetadata("method", fn))
        continue;
      const method =
        RequestMethod[Reflect.getMetadata("method", fn)].toLowerCase();
      const path =
        "/" + prefix + Reflect.getMetadata("path", fn).replace(/:([A-Za-z]+)/g, "{$1}");
      const operation = openapi.paths[path]?.[method];
      assert.ok(operation, `${method} ${path}`);
      const status =
        Reflect.getMetadata("__httpCode__", fn) ??
        (method === "post" ? 201 : 200);
      assert.ok(operation.responses[String(status)], `${name} status ${status}`);
      const expectedBody = operation.requestBody?.content[
        "application/json"
      ].schema.$ref
        ?.split("/")
        .at(-1);
      const args =
        Reflect.getMetadata("__routeArguments__", controller, name) ?? {};
      const actualBody = Object.entries(args)
        .find(([key]) => key.startsWith("3:"))?.[1]
        .schema?.meta()?.id;
      assert.equal(actualBody, expectedBody, `${name} request`);
      const expectedOutput = operation.responses[String(status)].content?.[
        "application/json"
      ]?.schema.$ref
        ?.split("/")
        .at(-1);
      const actualOutput = Reflect.getMetadata(
        "class_serializer:options",
        fn,
      )?.schema?.meta()?.id;
      assert.equal(actualOutput, expectedOutput, `${name} response`);
      operations.push(`${method} ${path}`);
    }
  }
  const expected = Object.values(openapi.paths).flatMap((path) =>
    Object.keys(path).filter((method) =>
      ["get", "post", "put", "patch"].includes(method),
    ),
  ).length;
  assert.equal(operations.length, expected);
  assert.equal(expected, 46);
});
