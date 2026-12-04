CREATE TYPE "public"."blood_request_status" AS ENUM('open', 'fulfilled', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."donor_response" AS ENUM('willing', 'declined');--> statement-breakpoint
CREATE TYPE "public"."hold_status" AS ENUM('held', 'collected', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."urgency" AS ENUM('normal', 'urgent', 'critical');--> statement-breakpoint
CREATE TABLE "blood_inventory" (
	"bank_id" uuid NOT NULL,
	"blood_group" "blood_group" NOT NULL,
	"units" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blood_inventory_bank_id_blood_group_pk" PRIMARY KEY("bank_id","blood_group"),
	CONSTRAINT "blood_inventory_units_ck" CHECK ("blood_inventory"."units" >= 0)
);
--> statement-breakpoint
CREATE TABLE "blood_request_responses" (
	"request_id" uuid NOT NULL,
	"donor_id" text NOT NULL,
	"response" "donor_response" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blood_request_responses_request_id_donor_id_pk" PRIMARY KEY("request_id","donor_id")
);
--> statement-breakpoint
CREATE TABLE "blood_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requester_id" text NOT NULL,
	"org_id" uuid,
	"hospital_id" uuid NOT NULL,
	"blood_group" "blood_group" NOT NULL,
	"units" integer NOT NULL,
	"urgency" "urgency" DEFAULT 'urgent' NOT NULL,
	"needed_by" timestamp with time zone NOT NULL,
	"status" "blood_request_status" DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "blood_requests_units_ck" CHECK ("blood_requests"."units" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "donation_drives" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"address" text NOT NULL,
	"created_by" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medicine_inventory" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pharmacy_id" uuid NOT NULL,
	"medicine_id" uuid NOT NULL,
	"on_hand" integer DEFAULT 0 NOT NULL,
	"price_bdt" numeric(10, 2) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "medicine_inventory_on_hand_ck" CHECK ("medicine_inventory"."on_hand" >= 0)
);
--> statement-breakpoint
CREATE TABLE "medicine_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"inventory_id" uuid NOT NULL,
	"patient_id" text NOT NULL,
	"qty" integer NOT NULL,
	"status" "hold_status" DEFAULT 'held' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"collected_at" timestamp with time zone,
	CONSTRAINT "medicine_reservations_qty_ck" CHECK ("medicine_reservations"."qty" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "medicines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"generic_name" text NOT NULL,
	"strength" text NOT NULL,
	"form" text NOT NULL,
	"category" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "blood_inventory" ADD CONSTRAINT "blood_inventory_bank_id_organizations_id_fk" FOREIGN KEY ("bank_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blood_request_responses" ADD CONSTRAINT "blood_request_responses_request_id_blood_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."blood_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blood_request_responses" ADD CONSTRAINT "blood_request_responses_donor_id_blood_donors_user_id_fk" FOREIGN KEY ("donor_id") REFERENCES "public"."blood_donors"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blood_requests" ADD CONSTRAINT "blood_requests_requester_id_profiles_user_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blood_requests" ADD CONSTRAINT "blood_requests_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blood_requests" ADD CONSTRAINT "blood_requests_hospital_id_organizations_id_fk" FOREIGN KEY ("hospital_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donation_drives" ADD CONSTRAINT "donation_drives_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "donation_drives" ADD CONSTRAINT "donation_drives_created_by_profiles_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicine_inventory" ADD CONSTRAINT "medicine_inventory_pharmacy_id_organizations_id_fk" FOREIGN KEY ("pharmacy_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicine_inventory" ADD CONSTRAINT "medicine_inventory_medicine_id_medicines_id_fk" FOREIGN KEY ("medicine_id") REFERENCES "public"."medicines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicine_reservations" ADD CONSTRAINT "medicine_reservations_inventory_id_medicine_inventory_id_fk" FOREIGN KEY ("inventory_id") REFERENCES "public"."medicine_inventory"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medicine_reservations" ADD CONSTRAINT "medicine_reservations_patient_id_patients_user_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "blood_requests_open_idx" ON "blood_requests" USING btree ("status","blood_group");--> statement-breakpoint
CREATE INDEX "blood_requests_requester_idx" ON "blood_requests" USING btree ("requester_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "donation_drives_starts_idx" ON "donation_drives" USING btree ("starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "medicine_inventory_uq" ON "medicine_inventory" USING btree ("pharmacy_id","medicine_id");--> statement-breakpoint
CREATE INDEX "medicine_inventory_medicine_idx" ON "medicine_inventory" USING btree ("medicine_id");--> statement-breakpoint
CREATE INDEX "medicine_reservations_inventory_idx" ON "medicine_reservations" USING btree ("inventory_id","status");--> statement-breakpoint
CREATE INDEX "medicine_reservations_patient_idx" ON "medicine_reservations" USING btree ("patient_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "medicines_uq" ON "medicines" USING btree ("generic_name","strength","form");--> statement-breakpoint
CREATE INDEX "medicines_name_idx" ON "medicines" USING btree (lower("generic_name"));