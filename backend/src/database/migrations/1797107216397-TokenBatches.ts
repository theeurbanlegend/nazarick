import { MigrationInterface, QueryRunner } from 'typeorm';

export class TokenBatches1797107216397 implements MigrationInterface {
  name = 'TokenBatches1797107216397';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "chain_batches" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "network" "public"."network" NOT NULL, "status" "public"."chain_status" NOT NULL DEFAULT 'NOT_SUBMITTED', "actions" integer NOT NULL, "tx_cbor" text, "built_tx_hash" character varying(64) NOT NULL, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "tx_hash" character varying(64), "submit_attempts" integer NOT NULL DEFAULT '0', "last_attempt_at" TIMESTAMP WITH TIME ZONE, "submitted_at" TIMESTAMP WITH TIME ZONE, "confirmed_at" TIMESTAMP WITH TIME ZONE, "error_code" character varying(64), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_72fa0f739dc4835b85af5c35c0e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_aa0ee18547830d5bcb9257fedb" ON "chain_batches"  ("status") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_chain_batches_one_in_flight" ON "chain_batches" ((true)) WHERE "status" IN ('NOT_SUBMITTED', 'PENDING')`,
    );
    await queryRunner.query(
      `ALTER TABLE "memberships" ADD "position_batch_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "memberships" ADD "position_confirmed_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD "batch_id" uuid`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_48ebc8886b9b955491f8b0a40d" ON "chain_transactions"  ("batch_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD CONSTRAINT "FK_48ebc8886b9b955491f8b0a40da" FOREIGN KEY ("batch_id") REFERENCES "chain_batches"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP CONSTRAINT "FK_48ebc8886b9b955491f8b0a40da"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_48ebc8886b9b955491f8b0a40d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP COLUMN "batch_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "memberships" DROP COLUMN "position_confirmed_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "memberships" DROP COLUMN "position_batch_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_chain_batches_one_in_flight"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_aa0ee18547830d5bcb9257fedb"`,
    );
    await queryRunner.query(`DROP TABLE "chain_batches"`);
  }
}
