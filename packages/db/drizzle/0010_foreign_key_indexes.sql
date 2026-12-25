CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "api_keys_user_id_idx" ON "api_keys" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "artifact_revisions_artifact_id_idx" ON "artifact_revisions" USING btree ("artifact_id");--> statement-breakpoint
CREATE INDEX "artifacts_owner_user_id_idx" ON "artifacts" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "review_comments_thread_id_idx" ON "review_comments" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "review_threads_artifact_id_idx" ON "review_threads" USING btree ("artifact_id");--> statement-breakpoint
CREATE INDEX "review_threads_revision_id_idx" ON "review_threads" USING btree ("revision_id");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");