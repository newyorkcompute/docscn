CREATE TABLE "site_blobs" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_user_id" text,
	"sha256" text NOT NULL,
	"size" integer NOT NULL,
	"content" "bytea",
	"object_key" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_files" (
	"revision_id" text NOT NULL,
	"path" text NOT NULL,
	"blob_id" text NOT NULL,
	CONSTRAINT "site_files_revision_id_path_pk" PRIMARY KEY("revision_id","path")
);
--> statement-breakpoint
CREATE TABLE "site_pages" (
	"revision_id" text NOT NULL,
	"route" text NOT NULL,
	"path" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"sort_order" double precision,
	"sections" jsonb NOT NULL,
	CONSTRAINT "site_pages_revision_id_route_pk" PRIMARY KEY("revision_id","route")
);
--> statement-breakpoint
ALTER TABLE "site_blobs" ADD CONSTRAINT "site_blobs_owner_user_id_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_files" ADD CONSTRAINT "site_files_revision_id_artifact_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."artifact_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_files" ADD CONSTRAINT "site_files_blob_id_site_blobs_id_fk" FOREIGN KEY ("blob_id") REFERENCES "public"."site_blobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_pages" ADD CONSTRAINT "site_pages_revision_id_artifact_revisions_id_fk" FOREIGN KEY ("revision_id") REFERENCES "public"."artifact_revisions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "site_blobs_owner_sha256_unique" ON "site_blobs" USING btree ("owner_user_id","sha256");--> statement-breakpoint
CREATE INDEX "site_files_blob_idx" ON "site_files" USING btree ("blob_id");