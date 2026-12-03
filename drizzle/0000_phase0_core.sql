CREATE TYPE "public"."ambulance_status" AS ENUM('available', 'dispatched', 'offline');--> statement-breakpoint
CREATE TYPE "public"."blood_group" AS ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-');--> statement-breakpoint
CREATE TYPE "public"."org_type" AS ENUM('gov_hospital', 'private_hospital', 'ngo_hospital', 'charitable_hospital', 'uhc', 'community_clinic', 'pharmacy', 'blood_bank', 'diagnostic', 'ambulance_service');--> statement-breakpoint
CREATE TYPE "public"."role" AS ENUM('patient', 'doctor', 'hospital_staff', 'hospital_admin', 'pharmacy', 'blood_bank', 'donor', 'ambulance', 'ngo_admin', 'chw', 'admin');--> statement-breakpoint
CREATE TABLE "ambulances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid,
	"reg_no" text NOT NULL,
	"driver_name" text NOT NULL,
	"driver_phone" text,
	"kind" text DEFAULT 'basic' NOT NULL,
	"status" "ambulance_status" DEFAULT 'available' NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"location_updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	CONSTRAINT "ambulances_reg_no_unique" UNIQUE("reg_no")
);
--> statement-breakpoint
CREATE TABLE "blood_donors" (
	"user_id" text PRIMARY KEY NOT NULL,
	"blood_group" "blood_group" NOT NULL,
	"area" text NOT NULL,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"last_donation_at" date,
	"available" boolean DEFAULT true NOT NULL,
	"contact_consent" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "doctors" (
	"user_id" text PRIMARY KEY NOT NULL,
	"bmdc_reg_no" text NOT NULL,
	"specialty" text NOT NULL,
	"qualifications" text,
	"fee_bdt" integer DEFAULT 500 NOT NULL,
	"verified_at" timestamp with time zone,
	CONSTRAINT "doctors_bmdc_reg_no_unique" UNIQUE("bmdc_reg_no")
);
--> statement-breakpoint
CREATE TABLE "hospitals" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"accreditation" text,
	"rating_avg" numeric(2, 1) DEFAULT '0' NOT NULL,
	"rating_count" integer DEFAULT 0 NOT NULL,
	"specialties" text[] DEFAULT '{}'::text[] NOT NULL,
	"beds_total" integer DEFAULT 0 NOT NULL,
	"beds_free" integer DEFAULT 0 NOT NULL,
	"icu_total" integer DEFAULT 0 NOT NULL,
	"icu_free" integer DEFAULT 0 NOT NULL,
	"capacity_updated_at" timestamp with time zone,
	"emergency" boolean DEFAULT false NOT NULL,
	"free_services" text,
	CONSTRAINT "hospitals_icu_ck" CHECK ("hospitals"."icu_free" between 0 and "hospitals"."icu_total"),
	CONSTRAINT "hospitals_beds_ck" CHECK ("hospitals"."beds_free" between 0 and "hospitals"."beds_total")
);
--> statement-breakpoint
CREATE TABLE "org_members" (
	"org_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"member_role" text NOT NULL,
	CONSTRAINT "org_members_org_id_user_id_pk" PRIMARY KEY("org_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"name_bn" text,
	"type" "org_type" NOT NULL,
	"address" text NOT NULL,
	"phone" text,
	"lat" double precision NOT NULL,
	"lng" double precision NOT NULL,
	"verified_at" timestamp with time zone,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patients" (
	"user_id" text PRIMARY KEY NOT NULL,
	"dob" date,
	"sex" text,
	"blood_group" "blood_group",
	"nid_hash" text,
	"district" text,
	"upazila" text
);
--> statement-breakpoint
CREATE TABLE "pharmacies" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"license_no" text,
	"open_hours" jsonb,
	"is_24h" boolean DEFAULT false NOT NULL,
	"categories" text[] DEFAULT '{}'::text[] NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"user_id" text PRIMARY KEY NOT NULL,
	"full_name" text NOT NULL,
	"phone" text,
	"locale" text DEFAULT 'en' NOT NULL,
	"area" text,
	"is_demo" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "profiles_phone_unique" UNIQUE("phone")
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" text NOT NULL,
	"role" "role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roles_user_id_role_pk" PRIMARY KEY("user_id","role")
);
--> statement-breakpoint
ALTER TABLE "ambulances" ADD CONSTRAINT "ambulances_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blood_donors" ADD CONSTRAINT "blood_donors_user_id_profiles_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_user_id_profiles_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hospitals" ADD CONSTRAINT "hospitals_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_user_id_profiles_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_user_id_profiles_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pharmacies" ADD CONSTRAINT "pharmacies_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_profiles_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ambulances_status_idx" ON "ambulances" USING btree ("status");--> statement-breakpoint
CREATE INDEX "blood_donors_group_idx" ON "blood_donors" USING btree ("blood_group","available");--> statement-breakpoint
CREATE INDEX "doctors_specialty_idx" ON "doctors" USING btree ("specialty");--> statement-breakpoint
CREATE INDEX "organizations_type_idx" ON "organizations" USING btree ("type");--> statement-breakpoint
CREATE INDEX "organizations_geo_idx" ON "organizations" USING btree ("lat","lng");--> statement-breakpoint
CREATE UNIQUE INDEX "patients_nid_hash_uq" ON "patients" USING btree ("nid_hash");