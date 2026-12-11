import {
  applyParamsToScript,
  type BuiltTx,
  deserializeAddress,
  guard,
  type IFetcher,
  mConStr0,
  mint,
  type NetworkInput,
  networkConfig,
  output,
  referenceInput,
  resolveScriptHash,
  spend,
  toMeshUtxo,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
} from "@meshsdk/core";
import { launchParts } from "@contracts-library/meshjs";

import {
  findSettingsUtxo,
  findValidator,
  type GiftCardProvider,
  LANGUAGE_VERSION,
  type SettingsRef,
  bundledBlueprint,
} from "./contract.js";
import {
  type CheckpointHeader,
  decodeHeaderDatum,
  genesisHeader,
  headerHash,
} from "./ledger-header.js";
import { type SettingsDeployment, settingsScriptFor, type SettingsInput } from "./settings.js";

// The ledger-checkpoint transactions (cardano/spec/ledger-checkpoints.md §3, §6):
// launch the issuer's Settings, init the state UTxO, store the validator as a
// reference script, and advance the state one checkpoint at a time. Every
// builder returns an UNSIGNED BuiltTx; the issuer wallet signs it.

/** "jp-state", the thread token's asset name (hex). */
export const STATE_TOKEN_NAME = "6a702d7374617465";

/** How far before posted_at a validity range opens: room for the node's clock. */
export const VALIDITY_LEAD_MS = 30_000;
/**
 * How long a checkpoint transaction stays valid after its posted_at. Kept below
 * the backend's confirmation timeout, so a transaction given up on can no
 * longer land once it is rebuilt.
 */
export const CHECKPOINT_TTL_MS = 300_000;

export type OutRef = { txHash: string; outputIndex: number };

/** Everything that fixes one ledger's state UTxO. Persist it after init. */
export type LedgerDeployment = {
  /** The UTxO the init transaction spent: it makes the thread token one-shot. */
  seedUtxo: OutRef;
  /** The Settings instance whose `current` value names the issuer key. */
  settings: SettingsRef;
  /** The genesis header's posted_at, which epoch 1 links to. */
  genesisPostedAt: number;
  /** Where the validator is stored as a reference script, once it is. */
  referenceScript?: OutRef;
};

export type LedgerScript = {
  code: string;
  /** Script hash: the thread token's policy id and the state address's credential. */
  policyId: string;
  address: string;
  /** Policy id + asset name of the thread token. */
  unit: string;
};

export type LedgerInput = {
  provider: GiftCardProvider;
  network: NetworkInput;
  /** The issuer: pays, signs, and is the key the Settings datum names. */
  wallet: TxWallet;
};

/** The state UTxO no longer holds the header a checkpoint was built on. */
export class StateMismatchError extends Error {
  constructor(readonly onChain: CheckpointHeader, message: string) {
    super(message);
  }
}

function paymentKeyHash(address: string): string {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) throw new Error("The wallet's change address has no payment key");
  return pubKeyHash;
}

/** A header as the Plutus data of the state datum. */
export function headerData(h: CheckpointHeader) {
  return mConStr0([
    h.epoch,
    h.prevHeaderHash,
    h.stateRoot,
    h.eventsRoot,
    h.attestationsRoot,
    h.postedAt,
  ]);
}

/** The checkpoint validator's code, from the bundled blueprint. */
export function checkpointValidator(): string {
  if (bundledBlueprint === null) {
    throw new Error("No blueprint was bundled into this build. Run the on-chain `just build` first.");
  }
  return findValidator(bundledBlueprint, "checkpoint.mint");
}

export function ledgerScript(
  deployment: Pick<LedgerDeployment, "seedUtxo" | "settings">,
  network: NetworkInput,
): LedgerScript {
  const code = applyParamsToScript(checkpointValidator(), [
    mConStr0([deployment.seedUtxo.txHash, deployment.seedUtxo.outputIndex]),
    deployment.settings.policyId,
    deployment.settings.tokenName,
  ]);
  const policyId = resolveScriptHash(code, LANGUAGE_VERSION);
  const address = new TxBuilder({ network }).scriptAddress({ code, version: LANGUAGE_VERSION });
  return { code, policyId, address, unit: policyId + STATE_TOKEN_NAME };
}

/**
 * Launches a Settings instance whose `current` value is `IssuerSettings
 * { issuer }`, the wallet's key (spec §2). Rotating the issuer later is a
 * Settings propose and apply, with no change to the checkpoint validator.
 */
export async function launchIssuerSettings(
  input: SettingsInput & { applyDelay?: number },
): Promise<{ built: BuiltTx; deployment: SettingsDeployment }> {
  const builder = new TxBuilder({ network: input.network, provider: input.provider });
  const { utxos, changeAddress } = await builder.readPayer(input.wallet);
  const seed = utxos[0];
  if (seed === undefined) throw new Error("No UTxOs found in wallet");
  const authKeyHash = paymentKeyHash(changeAddress);
  const deployment: SettingsDeployment = {
    seedUtxo: { txHash: seed.txHash, outputIndex: seed.outputIndex },
    authKeyHash,
    applyDelay: input.applyDelay ?? 0,
  };
  const parts = launchParts({
    script: settingsScriptFor(deployment),
    seedUtxo: toMeshUtxo(seed),
    datum: { current: mConStr0([authKeyHash]), next: null, nextApply: null },
    applyAuth: { kind: "key", hash: authKeyHash },
    networkId: networkConfig(input.network).networkId === 1 ? 1 : 0,
  });
  return { built: await builder.build(parts, { payer: input.wallet }), deployment };
}

/** The validity range for a header posted at `postedAt`, opening on a slot boundary. */
function validityFor(builder: TxBuilder, postedAt: number) {
  const from = builder.timeAt(builder.slotAt(postedAt - VALIDITY_LEAD_MS, "down"));
  return validity({ from, until: postedAt + CHECKPOINT_TTL_MS });
}

async function settingsUtxoOf(fetcher: IFetcher, settings: SettingsRef): Promise<UTxO> {
  const utxo = await findSettingsUtxo(fetcher, settings);
  if (!utxo) throw new Error(`Settings UTxO not found at ${settings.address}`);
  return utxo;
}

/**
 * Mints the thread token and locks it with the genesis header (epoch 0, all
 * roots empty). `postedAt` must be a moment the chain has reached.
 */
export async function buildInitTx(
  input: LedgerInput & { settings: SettingsRef; postedAt: number },
): Promise<{ built: BuiltTx; deployment: LedgerDeployment; script: LedgerScript; genesis: CheckpointHeader }> {
  const builder = new TxBuilder({ network: input.network, provider: input.provider });
  const { utxos, changeAddress } = await builder.readPayer(input.wallet);
  const seed = utxos.find((u) => Object.keys(u.value).length === 1) ?? utxos[0];
  if (seed === undefined) throw new Error("No UTxOs found in wallet");
  const deployment: LedgerDeployment = {
    seedUtxo: { txHash: seed.txHash, outputIndex: seed.outputIndex },
    settings: input.settings,
    genesisPostedAt: input.postedAt,
  };
  const script = ledgerScript(deployment, input.network);
  const genesis = genesisHeader(input.postedAt);
  const built = await builder.build(
    [
      spend.pubKey({ utxo: toMeshUtxo(seed), label: "seed" }),
      mint.plutus({
        script: { code: script.code, version: LANGUAGE_VERSION },
        redeemer: { data: mConStr0([]) },
        assets: { [STATE_TOKEN_NAME]: 1n },
      }),
      output({
        address: script.address,
        value: { [script.unit]: 1n },
        datum: { type: "inline", data: headerData(genesis) },
        label: "state",
      }),
      referenceInput({ utxo: await settingsUtxoOf(input.provider, input.settings), label: "settings" }),
      guard.pubKey({ keyHash: paymentKeyHash(changeAddress) }),
      validityFor(builder, input.postedAt),
    ],
    { payer: input.wallet },
  );
  return { built, deployment, script, genesis };
}

/** The live state UTxO (the one holding the thread token) and its header. */
export async function readStateDatum(
  fetcher: IFetcher,
  deployment: LedgerDeployment,
  network: NetworkInput,
): Promise<{ utxo: UTxO; header: CheckpointHeader }> {
  const script = ledgerScript(deployment, network);
  const utxos = await fetcher.fetchAddressUTxOs(script.address, script.unit);
  const live = utxos.filter((u) => u.output.amount.some((a) => a.unit === script.unit));
  if (live.length !== 1) {
    throw new Error(`Expected one state UTxO at ${script.address}, found ${live.length}`);
  }
  const header = live[0].output.plutusData ? decodeHeaderDatum(live[0].output.plutusData) : null;
  if (!header) throw new Error("The state UTxO's datum is not a checkpoint header");
  return { utxo: live[0], header };
}

/** Advances one deployed ledger: reads its state and builds the next checkpoint. */
export class LedgerCheckpoints {
  readonly script: LedgerScript;
  private readonly builder: TxBuilder;

  constructor(
    private readonly input: LedgerInput & { deployment: LedgerDeployment },
  ) {
    this.script = ledgerScript(input.deployment, input.network);
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
  }

  get deployment(): LedgerDeployment {
    return this.input.deployment;
  }

  genesisHeader(): CheckpointHeader {
    return genesisHeader(this.input.deployment.genesisPostedAt);
  }

  readState(): Promise<{ utxo: UTxO; header: CheckpointHeader }> {
    return readStateDatum(this.input.provider, this.input.deployment, this.input.network);
  }

  /**
   * Stores the validator as a reference script at `address` (default: the
   * issuer's own). Never the state address: nothing there but the state UTxO
   * can ever be spent, so its ADA would be locked for good (spec §10).
   */
  async buildReferenceScriptTx(address?: string): Promise<BuiltTx> {
    const { changeAddress } = await this.builder.readPayer(this.input.wallet);
    return this.builder.build(
      [
        output({
          address: address ?? changeAddress,
          value: {},
          scriptRef: { code: this.script.code, version: LANGUAGE_VERSION },
          label: "referenceScript",
        }),
      ],
      { payer: this.input.wallet },
    );
  }

  /**
   * Spends the state UTxO and locks `header` in its place. Refuses a header
   * that does not follow the one on-chain, which the validator would reject.
   */
  async buildCheckpointTx(header: CheckpointHeader): Promise<BuiltTx> {
    const { utxo, header: current } = await this.readState();
    if (header.epoch !== current.epoch + 1 || header.prevHeaderHash !== headerHash(current)) {
      throw new StateMismatchError(
        current,
        `Checkpoint ${header.epoch} does not follow the on-chain epoch ${current.epoch}`,
      );
    }
    const { changeAddress } = await this.builder.readPayer(this.input.wallet);
    const reference = this.input.deployment.referenceScript;
    const lovelace = utxo.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0";
    return this.builder.build(
      [
        spend.plutus({
          utxo,
          script: reference
            ? { reference, version: LANGUAGE_VERSION }
            : { code: this.script.code, version: LANGUAGE_VERSION },
          datum: "inline",
          redeemer: { data: mConStr0([]) },
          label: "state",
        }),
        output({
          address: this.script.address,
          value: { lovelace: BigInt(lovelace), [this.script.unit]: 1n },
          datum: { type: "inline", data: headerData(header) },
          label: "nextState",
        }),
        referenceInput({
          utxo: await settingsUtxoOf(this.input.provider, this.input.deployment.settings),
          label: "settings",
        }),
        guard.pubKey({ keyHash: paymentKeyHash(changeAddress) }),
        validityFor(this.builder, header.postedAt),
      ],
      { payer: this.input.wallet },
    );
  }
}
