import { MigrationInterface, QueryRunner } from 'typeorm';

export class ChainTxRebroadcast1796987930711 implements MigrationInterface {
  name = 'ChainTxRebroadcast1796987930711';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD "tx_cbor" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" ADD "built_tx_hash" character varying(64)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP COLUMN "built_tx_hash"`,
    );
    await queryRunner.query(
      `ALTER TABLE "chain_transactions" DROP COLUMN "tx_cbor"`,
    );
  }
}
