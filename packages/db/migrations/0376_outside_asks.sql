CREATE TABLE "outside_asks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"source" text NOT NULL,
	"ref" text NOT NULL,
	"issued_at" timestamp with time zone NOT NULL,
	"review" text NOT NULL,
	"state" text NOT NULL,
	"title" text NOT NULL,
	"shown" text,
	"approval_id" uuid,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outside_asks_orgId_source_ref_issuedAt_unique" UNIQUE("org_id","source","ref","issued_at")
);
--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "outside" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "outside_asks" ADD CONSTRAINT "outside_asks_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outside_asks" ADD CONSTRAINT "outside_asks_approval_id_approvals_id_fk" FOREIGN KEY ("approval_id") REFERENCES "public"."approvals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "outside_asks_approval_id_index" ON "outside_asks" USING btree ("approval_id");--> statement-breakpoint
CREATE INDEX "outside_asks_read_at_index" ON "outside_asks" USING btree ("read_at") WHERE "outside_asks"."read_at" is not null;