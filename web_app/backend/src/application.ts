import { GameplayRuntime } from "./gameplay/platform/runtime.js";
import "reflect-metadata";
import { StandardSchemaValidationPipe, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import AppModule from "./app.module.js";

import type { GameplayOptions } from "./gameplay/platform/ports.js";
import { localMedia, publicMediaBaseUrl, r2Signer } from "./gameplay/media/media.js";
import { edgeProtection, PREVIEW_TOKEN_HEADER, REPEAT_CONSENT_HEADER, trustedProxyHops } from "./gameplay/platform/http.js";
import { sendProblem } from "./gameplay/platform/problem.js";
import { GameplayWsAdapter } from "./gameplay/realtime/gateway.js";
import { json, type ErrorRequestHandler } from "express";
import { PinoLogger } from "nestjs-pino";
import { requestLogging, SafeNestLogger, log } from "./gameplay/platform/logging.js";

export async function createApplication(
  options: { gameplay?: GameplayOptions } = {},
) {
  const app = await NestFactory.create(AppModule, { abortOnError: false, logger: false });
  app.useLogger(new SafeNestLogger(await app.resolve(PinoLogger)));
  app.use(requestLogging());
  // Before body parsing and Nest's handlers: refuse floods while they are still cheap.
  app.use(edgeProtection(process.env));
  const config = app.get(ConfigService);
  const express = app.getHttpAdapter().getInstance();
  express.disable("x-powered-by");
  // Behind a platform proxy, rate limits must key on the client address.
  const hops = trustedProxyHops(process.env);
  if (hops) express.set("trust proxy", hops);
  const gameplay =
      options.gameplay?.enabled ?? process.env.GAMEPLAY_ENABLED === "true",
    local = gameplay ? localMedia(process.env) : undefined;
  if (local) app.use("/api/dev-media", local.serve);
  app.setGlobalPrefix("api");
  app.useWebSocketAdapter(
    new GameplayWsAdapter(app, {
      maxSendBufferSize: 262144,
      maxConcurrentMessages: 1,
    }),
  );
  app.enableCors({
    origin: config
      .get<string>("CORS_ORIGINS", "http://localhost:3000")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
    allowedHeaders: [
      "Authorization",
      "Content-Type",
      "Idempotency-Key",
      "X-Control-Secret",
      "X-Controller-Generation",
      "X-Guest-Proof",
      "X-Request-Id",
      REPEAT_CONSENT_HEADER,
      PREVIEW_TOKEN_HEADER,
    ],
    exposedHeaders: ["X-Request-ID", "Retry-After"],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
    new StandardSchemaValidationPipe(),
  );
  try {
    app.get(GameplayRuntime).configure({
      ...options.gameplay,
      signMedia:
        options.gameplay?.signMedia ??
        (gameplay ? (local?.sign ?? r2Signer(process.env)) : undefined),
      publicMediaBaseUrl:
        options.gameplay?.publicMediaBaseUrl ??
        (gameplay
          ? (local?.publicBaseUrl ?? publicMediaBaseUrl(process.env))
          : undefined),
    });
    app.use("/api/v1", json({ limit: "16kb", strict: true }));
    const bodyError: ErrorRequestHandler = (error, _req, res, next) => {
      if (!error) return next();
      const status = error.status === 413 ? 413 : 400,
        code = status === 413 ? "BODY_TOO_LARGE" : "INVALID_INPUT";
      log.warn("platform.http.body", { code, status });
      sendProblem(res, status, code);
    };
    app.use("/api/v1", bodyError);
    await app.init();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}
