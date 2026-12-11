import { MigrationInterface, QueryRunner } from 'typeorm';

export class CheckpointLedger1797012618487 implements MigrationInterface {
  name = 'CheckpointLedger1797012618487';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "checkpoints" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "epoch" integer NOT NULL, "prev_header_hash" character varying(64) NOT NULL, "state_root" character varying(64) NOT NULL, "events_root" character varying(64) NOT NULL, "attestations_root" character varying(64) NOT NULL, "posted_at" bigint NOT NULL, "express" boolean NOT NULL DEFAULT false, "express_business_ids" uuid array NOT NULL DEFAULT '{}', "network" "public"."network" NOT NULL, "status" "public"."chain_status" NOT NULL DEFAULT 'NOT_SUBMITTED', "tx_hash" character varying(64), "tx_cbor" text, "built_tx_hash" character varying(64), "submit_attempts" integer NOT NULL DEFAULT '0', "last_attempt_at" TIMESTAMP WITH TIME ZONE, "submitted_at" TIMESTAMP WITH TIME ZONE, "confirmed_at" TIMESTAMP WITH TIME ZONE, "error_code" character varying(64), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_dfcc46a91d96ecba8a8dcd8b11c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1830d13422ad31bdfb9e6f34b4" ON "checkpoints"  ("status") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_checkpoints_live_epoch" ON "checkpoints" ("epoch") WHERE "status" <> 'FAILED'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_checkpoints_one_in_flight" ON "checkpoints" ((true)) WHERE "status" IN ('NOT_SUBMITTED', 'PENDING')`,
    );
    await queryRunner.query(
      `UPDATE "chain_transactions" SET "status" = 'NOT_SUBMITTED', "tx_hash" = NULL, "submitted_at" = NULL, "error_code" = NULL WHERE "status" IN ('NOT_SUBMITTED', 'PENDING')`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP COLUMN "submit_attempts"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP COLUMN "last_attempt_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP COLUMN "tx_cbor"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP COLUMN "built_tx_hash"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD "checkpoint_id" uuid`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_91c4bb2656b1c5fd3c105b3890" ON "chain_transactions"  ("checkpoint_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD CONSTRAINT "FK_91c4bb2656b1c5fd3c105b3890a" FOREIGN KEY ("checkpoint_id") REFERENCES "checkpoints"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP CONSTRAINT "FK_91c4bb2656b1c5fd3c105b3890a"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_91c4bb2656b1c5fd3c105b3890"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP COLUMN "checkpoint_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD "built_tx_hash" character varying(64)`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD "tx_cbor" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD "last_attempt_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD "submit_attempts" integer NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_checkpoints_one_in_flight"`,
    );
    await queryRunner.query(`DROP INDEX "public"."UQ_checkpoints_live_epoch"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_1830d13422ad31bdfb9e6f34b4"`,
    );
    await queryRunner.query(`DROP TABLE "checkpoints"`);
  }
}
