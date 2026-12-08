CREATE TYPE "public"."deploy_status" AS ENUM('uploading', 'processing', 'failed', 'pending_review', 'approved', 'rejected', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."page_lifetime" AS ENUM('24h', '7d', '30d', 'forever');--> statement-breakpoint
CREATE TYPE "public"."page_status" AS ENUM('pending', 'live', 'expired', 'taken_down');--> statement-breakpoint
CREATE TABLE "deploys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"page_id" uuid NOT NULL,
	"original_filename" text NOT NULL,
	"storage_prefix" text NOT NULL,
	"file_count" integer,
	"total_size" bigint,
	"sanitizer_report" jsonb,
	"status" "deploy_status" DEFAULT 'uploading' NOT NULL,
	"review_note" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text NOT NULL,
	"slug" text NOT NULL,
	"description" text NOT NULL,
	"status" "page_status" DEFAULT 'pending' NOT NULL,
	"live_deploy_id" uuid,
	"pending_deploy_id" uuid,
	"password_hash" text,
	"password_version" integer DEFAULT 0 NOT NULL,
	"lifetime" "page_lifetime" NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"page_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"reporter_email" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deploys" ADD CONSTRAINT "deploys_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_page_id_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deploys_page_idx" ON "deploys" USING btree ("page_id");--> statement-breakpoint
CREATE INDEX "deploys_status_idx" ON "deploys" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "pages_slug_idx" ON "pages" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "pages_owner_idx" ON "pages" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "reports_page_idx" ON "reports" USING btree ("page_id");