import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  buildStateTree,
  decodeHeaderDatum,
  proveMembership,
  StateTree,
  verifyMembership,
} from 'nazarick-off-chain/ledger';
import { BLOCKCHAIN_PROVIDER } from '../../common/constants';
import { BlockchainProvider } from '../../common/clients/chain/blockchain-provider.interface';
import { BalanceProof } from '../../common/presenters/api-types';
import { presentCheckpoint } from '../../common/presenters/presenters';
import { ChainStatus } from '../../common/types/enums';
import { Checkpoint } from '../../database/entities';
import { CheckpointRepository } from '../../database/repositories';
import { LedgerService } from '../ledger/ledger.service';

@Injectable()
export class CheckpointProofService {
  private readonly logger = new Logger(CheckpointProofService.name);
  // Rebuilding every balance is linear in memberships, so the tree of the
  // latest confirmed checkpoint is built once and kept until the next one.
  private cached: { checkpointId: string; tree: Promise<StateTree> } | null =
    null;

  constructor(
    @Inject(BLOCKCHAIN_PROVIDER) private readonly provider: BlockchainProvider,
    private readonly checkpoints: CheckpointRepository,
    private readonly ledger: LedgerService,
  ) {}

  /**
   * Null when the membership isn't in a confirmed checkpoint yet, or when the
   * latest one was adopted from the chain and cannot be rebuilt here.
   */
  async prove(
    businessId: string,
    membershipId: string,
  ): Promise<BalanceProof | null> {
    const cp = await this.checkpoints.findOne({
      where: { status: ChainStatus.CONFIRMED },
      order: { epoch: 'DESC' },
    });
    if (!cp || cp.adopted) return null;
    const tree = await this.treeOf(cp);
    if (!tree.balances.has(membershipId) || !tree.shops.has(businessId)) {
      return null;
    }
    const proof = await proveMembership(tree, businessId, membershipId);
    return {
      membershipId,
      checkpoint: presentCheckpoint(cp),
      ...proof,
      verified: await this.verifyOnChain(cp, tree, proof),
    };
  }

  private treeOf(cp: Checkpoint): Promise<StateTree> {
    if (this.cached?.checkpointId !== cp.id) {
      const tree = this.ledger
        .checkpointBalances(cp.epoch, null)
        .then(buildStateTree);
      tree.catch(() => {
        if (this.cached?.tree === tree) this.cached = null;
      });
      this.cached = { checkpointId: cp.id, tree };
    }
    return this.cached.tree;
  }

  private async verifyOnChain(
    cp: Checkpoint,
    tree: StateTree,
    proof: Parameters<typeof verifyMembership>[1],
  ): Promise<boolean> {
    if (tree.root !== cp.stateRoot) {
      this.logger.error(
        `Ledger history changed after checkpoint ${cp.epoch}: its state root no longer rebuilds`,
      );
      return false;
    }
    try {
      const datums = (await this.provider.getInlineDatums(cp.txHash!)) ?? [];
      const onChain = datums
        .map(decodeHeaderDatum)
        .find((h) => h?.epoch === cp.epoch);
      return (
        onChain?.stateRoot === cp.stateRoot &&
        verifyMembership(onChain.stateRoot, proof)
      );
    } catch (error) {
      this.logger.warn(
        `Could not read checkpoint ${cp.epoch} from the chain: ${String(error)}`,
      );
      return false;
    }
  }
}
