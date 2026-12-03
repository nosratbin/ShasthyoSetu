CREATE TYPE "public"."trip_status" AS ENUM('assigned', 'en_route', 'arrived', 'to_hospital', 'completed', 'cancelled');--> statement-breakpoint
CREATE TABLE "ambulance_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" text,
	"caller_phone" text,
	"pickup_lat" double precision NOT NULL,
	"pickup_lng" double precision NOT NULL,
	"need_icu" boolean DEFAULT false NOT NULL,
	"ambulance_id" uuid,
	"start_lat" double precision NOT NULL,
	"start_lng" double precision NOT NULL,
	"destination_org_id" uuid,
	"status" "trip_status" DEFAULT 'assigned' NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"en_route_at" timestamp with time zone,
	"arrived_at" timestamp with time zone,
	"to_hospital_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"is_demo" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ambulance_requests" ADD CONSTRAINT "ambulance_requests_patient_id_patients_user_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambulance_requests" ADD CONSTRAINT "ambulance_requests_ambulance_id_ambulances_id_fk" FOREIGN KEY ("ambulance_id") REFERENCES "public"."ambulances"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ambulance_requests" ADD CONSTRAINT "ambulance_requests_destination_org_id_organizations_id_fk" FOREIGN KEY ("destination_org_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ambulance_requests_status_idx" ON "ambulance_requests" USING btree ("status");--> statement-breakpoint
CREATE INDEX "ambulance_requests_patient_idx" ON "ambulance_requests" USING btree ("patient_id","assigned_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "ambulance_requests_active_ambulance_uq" ON "ambulance_requests" USING btree ("ambulance_id") WHERE "ambulance_requests"."status" in ('assigned', 'en_route', 'arrived', 'to_hospital');--> statement-breakpoint
CREATE UNIQUE INDEX "ambulance_requests_active_patient_uq" ON "ambulance_requests" USING btree ("patient_id") WHERE "ambulance_requests"."status" in ('assigned', 'en_route', 'arrived', 'to_hospital');