CREATE INDEX "room_pack_selections_pack" ON "room_pack_selections" USING btree ("pack_id");--> statement-breakpoint
CREATE INDEX "game_packs_source_pack" ON "game_packs" USING btree ("pack_id");--> statement-breakpoint
CREATE INDEX "account_question_exposures_question" ON "account_question_exposures" USING btree ("question_id");