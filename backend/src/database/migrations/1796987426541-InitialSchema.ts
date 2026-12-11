import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1796987426541 implements MigrationInterface {
  name = 'InitialSchema1796987426541';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(
      `CREATE TYPE "public"."user_role" AS ENUM('MERCHANT_OWNER', 'ADMIN')`,
    );
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying(254) NOT NULL, "password_hash" character varying(100) NOT NULL, "role" "public"."user_role" NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."business_category" AS ENUM('BARBERSHOP', 'SALON', 'CAFE', 'RESTAURANT', 'BOUTIQUE', 'CAR_WASH', 'OTHER')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."merchant_status" AS ENUM('ACTIVE', 'SUSPENDED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "businesses" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "owner_user_id" uuid NOT NULL, "name" character varying(80) NOT NULL, "category" "public"."business_category" NOT NULL, "location" character varying(120) NOT NULL, "logo_url" text, "contact_phone" character varying(32), "contact_email" character varying(254), "status" "public"."merchant_status" NOT NULL DEFAULT 'ACTIVE', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "REL_19fedc48aa416c30f3fa1cfb11" UNIQUE ("owner_user_id"), CONSTRAINT "PK_bc1bf63498dd2368ce3dc8686e8" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."earning_rule_type" AS ENUM('PER_VISIT', 'PER_AMOUNT')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."campaign_status" AS ENUM('DRAFT', 'ACTIVE', 'PAUSED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "campaigns" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "business_id" uuid NOT NULL, "name" character varying(80) NOT NULL, "earning_rule_type" "public"."earning_rule_type" NOT NULL, "earning_rule_value" integer NOT NULL, "reward_threshold" integer NOT NULL, "reward_description" character varying(140) NOT NULL, "terms" text, "status" "public"."campaign_status" NOT NULL DEFAULT 'ACTIVE', "join_code" character varying(32) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_82add20c8c18172df2d474d643a" UNIQUE ("join_code"), CONSTRAINT "PK_831e3fcd4fc45b4e4c3f57a9ee4" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_778013f0785179c0d7ea5c279e" ON "campaigns"  ("business_id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."contact_type" AS ENUM('PHONE', 'EMAIL')`,
    );
    await queryRunner.query(
      `CREATE TABLE "customers" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "display_name" character varying(40) NOT NULL, "contact_type" "public"."contact_type" NOT NULL, "contact_value" character varying(254) NOT NULL, "customer_code" character varying(16) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_acd5656a9fa7cf04125f0848165" UNIQUE ("customer_code"), CONSTRAINT "UQ_30a3ccb0198851747448021ab63" UNIQUE ("contact_type", "contact_value"), CONSTRAINT "PK_133ec679a801fab5e070f73d3ea" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "memberships" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "campaign_id" uuid NOT NULL, "customer_id" uuid NOT NULL, "joined_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_2de44d3fea0e033c02be51a0da0" UNIQUE ("campaign_id", "customer_id"), CONSTRAINT "PK_25d28bd932097a9e90495ede7b4" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_67102440b31463db6ad8b7fc26" ON "memberships"  ("campaign_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ecd2d4b616db7b3207428ea0b7" ON "memberships"  ("customer_id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."event_type" AS ENUM('EARN', 'REDEEM', 'ADJUSTMENT')`,
    );
    await queryRunner.query(
      `CREATE TABLE "loyalty_events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "membership_id" uuid NOT NULL, "campaign_id" uuid NOT NULL, "business_id" uuid NOT NULL, "customer_id" uuid NOT NULL, "type" "public"."event_type" NOT NULL, "points_delta" integer NOT NULL, "purchase_amount_kes" integer, "purchase_reference" character varying(64), "actor_user_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_76af668c17ca1176f7bdd04dabc" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_c5c91f579c66e77acb379be4c5" ON "loyalty_events"  ("membership_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f7ef6748de58fc6a80bdc73a6a" ON "loyalty_events"  ("campaign_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f2dbb1b140e7554a5557baec8e" ON "loyalty_events"  ("business_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_12e7809686dea72d5594c02c83" ON "loyalty_events"  ("customer_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_883f2eb8a95801c2abe9ca3c74" ON "loyalty_events"  ("actor_user_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8313cfe6341d17730b2cfac6d0" ON "loyalty_events"  ("business_id", "created_at") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."network" AS ENUM('preprod', 'preview', 'mainnet', 'devnet')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."chain_status" AS ENUM('NOT_SUBMITTED', 'PENDING', 'CONFIRMED', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "chain_transactions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "loyalty_event_id" uuid NOT NULL, "network" "public"."network" NOT NULL, "status" "public"."chain_status" NOT NULL DEFAULT 'NOT_SUBMITTED', "tx_hash" character varying(64), "submitted_at" TIMESTAMP WITH TIME ZONE, "confirmed_at" TIMESTAMP WITH TIME ZONE, "error_code" character varying(64), "submit_attempts" integer NOT NULL DEFAULT '0', "last_attempt_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "REL_b34f3bbdb01ad560977121fbbc" UNIQUE ("loyalty_event_id"), CONSTRAINT "PK_18103b117779afe0f8bd6df9f6f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_088c06cddd7502787e0e0b3561" ON "chain_transactions"  ("status") `,
    );
    await queryRunner.query(
      `CREATE TABLE "idempotency_records" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "scope" character varying(128) NOT NULL, "key" uuid NOT NULL, "request_hash" character(64) NOT NULL, "response_status" integer, "response_body" jsonb, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_9c03b6adebf385ca991d085063a" UNIQUE ("scope", "key"), CONSTRAINT "PK_9ae4e93699362b0d4e3da3dd1c2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "redemptions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "membership_id" uuid NOT NULL, "campaign_id" uuid NOT NULL, "loyalty_event_id" uuid NOT NULL, "reward_description_snapshot" character varying(140) NOT NULL, "redeemed_by" uuid NOT NULL, "redeemed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "REL_510ce55d24624b591cfee762a2" UNIQUE ("loyalty_event_id"), CONSTRAINT "PK_def143ab94376fea5985bb04219" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_584c995b2efb34b48a295ba598" ON "redemptions"  ("membership_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_8aa017bf5085750cd96267f452" ON "redemptions"  ("campaign_id") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5496a9ebf9f2d07e9bca60e13d" ON "redemptions"  ("redeemed_by") `,
    );
    await queryRunner.query(
      `ALTER TABLE "businesses" ADD CONSTRAINT "FK_19fedc48aa416c30f3fa1cfb11e" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "campaigns" ADD CONSTRAINT "FK_778013f0785179c0d7ea5c279ea" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "memberships" ADD CONSTRAINT "FK_67102440b31463db6ad8b7fc26b" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "memberships" ADD CONSTRAINT "FK_ecd2d4b616db7b3207428ea0b71" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" ADD CONSTRAINT "FK_c5c91f579c66e77acb379be4c5c" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" ADD CONSTRAINT "FK_f7ef6748de58fc6a80bdc73a6ac" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" ADD CONSTRAINT "FK_f2dbb1b140e7554a5557baec8e5" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" ADD CONSTRAINT "FK_12e7809686dea72d5594c02c838" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" ADD CONSTRAINT "FK_883f2eb8a95801c2abe9ca3c746" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD CONSTRAINT "FK_b34f3bbdb01ad560977121fbbcc" FOREIGN KEY ("loyalty_event_id") REFERENCES "loyalty_events"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "redemptions" ADD CONSTRAINT "FK_584c995b2efb34b48a295ba5980" FOREIGN KEY ("membership_id") REFERENCES "memberships"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "redemptions" ADD CONSTRAINT "FK_8aa017bf5085750cd96267f4520" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "redemptions" ADD CONSTRAINT "FK_510ce55d24624b591cfee762a26" FOREIGN KEY ("loyalty_event_id") REFERENCES "loyalty_events"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "redemptions" ADD CONSTRAINT "FK_5496a9ebf9f2d07e9bca60e13dc" FOREIGN KEY ("redeemed_by") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "redemptions" DROP CONSTRAINT "FK_5496a9ebf9f2d07e9bca60e13dc"`,
    );
    await queryRunner.query(
      `ALTER TABLE "redemptions" DROP CONSTRAINT "FK_510ce55d24624b591cfee762a26"`,
    );
    await queryRunner.query(
      `ALTER TABLE "redemptions" DROP CONSTRAINT "FK_8aa017bf5085750cd96267f4520"`,
    );
    await queryRunner.query(
      `ALTER TABLE "redemptions" DROP CONSTRAINT "FK_584c995b2efb34b48a295ba5980"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP CONSTRAINT "FK_b34f3bbdb01ad560977121fbbcc"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" DROP CONSTRAINT "FK_883f2eb8a95801c2abe9ca3c746"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" DROP CONSTRAINT "FK_12e7809686dea72d5594c02c838"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" DROP CONSTRAINT "FK_f2dbb1b140e7554a5557baec8e5"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" DROP CONSTRAINT "FK_f7ef6748de58fc6a80bdc73a6ac"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loyalty_events" DROP CONSTRAINT "FK_c5c91f579c66e77acb379be4c5c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "memberships" DROP CONSTRAINT "FK_ecd2d4b616db7b3207428ea0b71"`,
    );
    await queryRunner.query(
      `ALTER TABLE "memberships" DROP CONSTRAINT "FK_67102440b31463db6ad8b7fc26b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "campaigns" DROP CONSTRAINT "FK_778013f0785179c0d7ea5c279ea"`,
    );
    await queryRunner.query(
      `ALTER TABLE "businesses" DROP CONSTRAINT "FK_19fedc48aa416c30f3fa1cfb11e"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5496a9ebf9f2d07e9bca60e13d"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8aa017bf5085750cd96267f452"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_584c995b2efb34b48a295ba598"`,
    );
    await queryRunner.query(`DROP TABLE "redemptions"`);
    await queryRunner.query(`DROP TABLE "idempotency_records"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_088c06cddd7502787e0e0b3561"`,
    );
    await queryRunner.query(`DROP TABLE "chain_transactions"`);
    await queryRunner.query(`DROP TYPE "public"."chain_status"`);
    await queryRunner.query(`DROP TYPE "public"."network"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_8313cfe6341d17730b2cfac6d0"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_883f2eb8a95801c2abe9ca3c74"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_12e7809686dea72d5594c02c83"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f2dbb1b140e7554a5557baec8e"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f7ef6748de58fc6a80bdc73a6a"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_c5c91f579c66e77acb379be4c5"`,
    );
    await queryRunner.query(`DROP TABLE "loyalty_events"`);
    await queryRunner.query(`DROP TYPE "public"."event_type"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ecd2d4b616db7b3207428ea0b7"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_67102440b31463db6ad8b7fc26"`,
    );
    await queryRunner.query(`DROP TABLE "memberships"`);
    await queryRunner.query(`DROP TABLE "customers"`);
    await queryRunner.query(`DROP TYPE "public"."contact_type"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_778013f0785179c0d7ea5c279e"`,
    );
    await queryRunner.query(`DROP TABLE "campaigns"`);
    await queryRunner.query(`DROP TYPE "public"."campaign_status"`);
    await queryRunner.query(`DROP TYPE "public"."earning_rule_type"`);
    await queryRunner.query(`DROP TABLE "businesses"`);
    await queryRunner.query(`DROP TYPE "public"."merchant_status"`);
    await queryRunner.query(`DROP TYPE "public"."business_category"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."user_role"`);
    await queryRunner.query(`DROP EXTENSION IF EXISTS "uuid-ossp"`);
  }
}
