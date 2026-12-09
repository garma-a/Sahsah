import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import HealthModule from "./health/health.module.js";
import DatabaseModule from "./database/database.module.js";
import GameplayModule from "./gameplay/gameplay.module.js";
import { LoggerModule } from "nestjs-pino";
import { rootLogger } from "./gameplay/platform/logging.js";

// Tests configure the app through process.env alone. A developer's .env would otherwise fill
// every key a test leaves unset (for example phone sign-in settings in a preview test), so the
// results would depend on that file. `node --test` sets NODE_TEST_CONTEXT in each test process.
const underTestRunner = Boolean(process.env.NODE_TEST_CONTEXT);

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: underTestRunner }), LoggerModule.forRootAsync({
    useFactory: () => ({ pinoHttp: { logger: rootLogger(), autoLogging: false }, forRoutes: [] }),
  }), DatabaseModule, HealthModule, GameplayModule],
})
export default class AppModule {}
