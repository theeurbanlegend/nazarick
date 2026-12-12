import {
  applyScript,
  baseSpendRedeemer,
  type CoreScripts,
  credentialToData,
  issuanceLogicRedeemer,
  issuanceMintRedeemer,
  type RegistryNode,
  registryInsertRedeemer,
  registryNodeToData,
  scriptAddressOf,
  scriptHashOf,
  thirdPartyAct,
  thirdPartyRedeemer,
  withdrawalIndexOf,
} from "@contracts-library/meshjs";
import {
  type Asset,
  type BuiltTx,
  deserializeAddress,
  guard,
  mConStr,
  mConStr0,
  message,
  mint,
  type NetworkInput,
  networkConfig,
  output,
  type PartEntry,
  type PlutusScript,
  type RedeemerContext,
  type RedeemerInput,
  referenceInput,
  spend,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
  withdrawal,
} from "@meshsdk/core";

import {
  bundledBlueprint,
  findSettingsUtxo,
  findValidator,
  LANGUAGE_VERSION,
  type OutRef,
  type SettingsRef,
  type TxProvider,
} from "./chain.js";
import { issuanceMintCompiledCode } from "./cip113-core/blueprint.js";
import { type CoreRecord } from "./cip113-core/deploy.js";
import { applyCoreScripts } from "./cip113-core/scripts.js";
import {
  type BatchAction,
  type BatchPlan,
  type Holding,
  keyOf,
  membershipName,
  mintOf,
  netActions,
  planBatch,
  pointsName,
  POSITION_LOVELACE,
  type PositionKey,
} from "./points.js";
import { chainTime } from "./settings.js";

// The loyalty_points CIP-113 module on chain: its scripts, its registration,
// and the batch transaction that creates, tops up and redeems positions
// (cardano/spec/loyalty-points.md §4, §8).

/** The scripts every batch runs. Stored once on chain, then read by reference. */
export const BATCH_SCRIPTS = [
  "programmableLogicBase",
  "programmableLogicGlobal",
  "thirdParty",
  "issuanceLogic",
  "issuanceMint",
  "mintingLogic",
  "thirdPartyLogic",
] as const;
export type BatchScript = (typeof BATCH_SCRIPTS)[number];

/** What re-derives the points token: public chain data only. */
export type PointsDeployment = {
  core: CoreRecord;
  /** The issuer's Settings, whose key signs every batch. */
  settings: SettingsRef;
  referenceScripts?: Partial<Record<BatchScript, OutRef>>;
};

export type PointsInput = {
  provider: TxProvider;
  network: NetworkInput;
  /** The issuer's wallet: it pays, and its key must be the one in Settings. */
  wallet: TxWallet;
};

/** Largest batch sent when the caller sets no limit. */
export const DEFAULT_MAX_ACTIONS = 25;
/**
 * How long a built batch stays valid. Past it, it can no longer land, so it is
 * safe to build the same actions again.
 */
export const BATCH_TTL_MS = 300_000;
const READ_CONCURRENCY = 8;
/** Prefix of each event id in a batch's CIP-20 message (metadata label 674). */
export const EVENT_MESSAGE_PREFIX = "jp:evt:";

const MIN_ADA = 2_000_000n;
const PROTOCOL_PARAMS_NAME = Buffer.from("ProtocolParams").toString("hex");
const POSITION_DATUM = mConStr0([]);
const REGISTER = mConStr0([]);
const BATCH = mConStr(3, []);

export type PointsModule = {
  mintingLogic: PlutusScript;
  thirdPartyLogic: PlutusScript;
  transferLogic: PlutusScript;
  issuanceMint: PlutusScript;
  mintingLogicHash: string;
  thirdPartyLogicHash: string;
  transferLogicHash: string;
  /** The points policy: every campaign's points and membership units. */
  policyId: string;
};

function validator(name: string): string {
  if (bundledBlueprint === null) {
    throw new Error("No blueprint was bundled into this build. Run the on-chain `just build` first.");
  }
  return findValidator(bundledBlueprint, `loyalty_points.${name}.withdraw`);
}

/** The module's scripts for one core deployment and one issuer Settings. */
export function pointsModule(core: CoreScripts, settings: SettingsRef): PointsModule {
  const transferLogic = applyScript(validator("transfer_logic"), []);
  const transferLogicHash = scriptHashOf(transferLogic);
  const thirdPartyLogic = applyScript(validator("third_party_logic"), [
    mConStr0([core.registryNodeCs, settings.policyId, settings.tokenName]),
  ]);
  const thirdPartyLogicHash = scriptHashOf(thirdPartyLogic);
  const mintingLogic = applyScript(validator("minting_logic"), [
    mConStr0([
      core.registryNodeCs,
      core.programmableLogicBaseCred.hash,
      transferLogicHash,
      thirdPartyLogicHash,
      settings.policyId,
      settings.tokenName,
    ]),
  ]);
  const mintingLogicHash = scriptHashOf(mintingLogic);
  const issuanceMint = applyScript(issuanceMintCompiledCode, [
    credentialToData({ kind: "script", hash: mintingLogicHash }),
    core.paramsPolicy,
  ]);
  return {
    mintingLogic,
    thirdPartyLogic,
    transferLogic,
    issuanceMint,
    mintingLogicHash,
    thirdPartyLogicHash,
    transferLogicHash,
    policyId: scriptHashOf(issuanceMint),
  };
}

/** A position as read from the chain. */
export type Position = Holding & { utxo: UTxO; lovelace: bigint };

/** The inputs, outputs and mint of one batch, before it becomes a transaction. */
export type BatchShape = {
  /** Positions spent, in ledger order. */
  spends: UTxO[];
  /** One output per spent position, in the same order, then the joins. */
  outputs: { address: string; value: Asset[] }[];
  mint: Record<string, bigint>;
};

export type BuiltBatch = {
  /** Null when no queued action needs a transaction. */
  built: BuiltTx | null;
  plan: BatchPlan;
  /** POSIX ms after which `built` can no longer land. */
  expiresAt?: number;
};

type ExUnits = { mem: number; steps: number };

const quantity = (utxo: UTxO, unit: string) =>
  BigInt(utxo.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");

const ledgerOrder = (a: UTxO, b: UTxO) =>
  a.input.txHash === b.input.txHash
    ? a.input.outputIndex - b.input.outputIndex
    : a.input.txHash < b.input.txHash
      ? -1
      : 1;

async function mapLimited<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await run(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Reads and changes the positions of one deployed points token. */
export class PointsBatches {
  readonly core: CoreScripts;
  readonly module: PointsModule;
  private readonly builder: TxBuilder;
  private readonly networkId: 0 | 1;

  constructor(private readonly input: PointsInput & { deployment: PointsDeployment }) {
    this.core = applyCoreScripts(input.deployment.core.config);
    this.module = pointsModule(this.core, input.deployment.settings);
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
    this.networkId = networkConfig(input.network).networkId === 1 ? 1 : 0;
  }

  get deployment(): PointsDeployment {
    return this.input.deployment;
  }

  /** The script behind a name, attached in full. */
  scriptOf(name: BatchScript): PlutusScript {
    return name === "issuanceMint" || name === "mintingLogic" || name === "thirdPartyLogic"
      ? this.module[name]
      : this.core[name];
  }

  private source(name: BatchScript) {
    const reference = this.input.deployment.referenceScripts?.[name];
    const script = this.scriptOf(name);
    return reference
      ? { reference, version: LANGUAGE_VERSION, scriptHash: scriptHashOf(script) }
      : script;
  }

  /** Where one customer's positions live: the PLB, owned by their credential. */
  positionAddress(owner: string): string {
    return scriptAddressOf(this.core.programmableLogicBaseCred.hash, this.networkId, {
      hash: owner,
      isScript: false,
    });
  }

  unit(assetName: string): string {
    return this.module.policyId + assetName;
  }

  /** One customer's position in one campaign, or null before they join. */
  async readHolding(owner: string, campaignTag: string): Promise<Position | null> {
    const membership = this.unit(membershipName(campaignTag));
    const utxos = await this.input.provider.fetchAddressUTxOs(this.positionAddress(owner), membership);
    const utxo = utxos.find((u) => quantity(u, membership) === 1n);
    if (!utxo) return null;
    return {
      owner,
      campaignTag,
      points: quantity(utxo, this.unit(pointsName(campaignTag))),
      lovelace: quantity(utxo, "lovelace"),
      utxo,
    };
  }

  private async issuerKeyHash(): Promise<string> {
    const { changeAddress } = await this.builder.readPayer(this.input.wallet);
    const { pubKeyHash } = deserializeAddress(changeAddress);
    if (!pubKeyHash) throw new Error("The wallet's change address has no payment key");
    return pubKeyHash;
  }

  private async holderOf(address: string, unit: string, what: string): Promise<UTxO> {
    const utxo = (await this.input.provider.fetchAddressUTxOs(address, unit)).find(
      (u) => quantity(u, unit) === 1n,
    );
    if (!utxo) throw new Error(`${what} is not on chain`);
    return utxo;
  }

  private registryAddress(): string {
    return scriptAddressOf(this.core.registryNodeCs, this.networkId);
  }

  /** The token's registry node, or undefined before registration. */
  async registryNode(): Promise<UTxO | undefined> {
    const unit = this.core.registryNodeCs + this.module.policyId;
    const utxos = await this.input.provider.fetchAddressUTxOs(this.registryAddress(), unit);
    return utxos.find((u) => quantity(u, unit) === 1n);
  }

  private async settingsUtxo(): Promise<UTxO> {
    const utxo = await findSettingsUtxo(this.input.provider, this.input.deployment.settings);
    if (!utxo) throw new Error("The issuer's Settings UTxO is not on chain");
    return utxo;
  }

  private protocolParams(): Promise<UTxO> {
    return this.holderOf(
      scriptAddressOf(this.core.paramsPolicy, this.networkId),
      this.core.paramsPolicy + PROTOCOL_PARAMS_NAME,
      "The core's protocol parameters",
    );
  }

  /** Stores one batch script in an output nobody can spend, to be read by reference. */
  async buildReferenceScriptTx(name: BatchScript): Promise<BuiltTx> {
    return this.builder.build(
      [
        output({
          address: scriptAddressOf(this.core.alwaysFailHash, this.networkId),
          value: {},
          scriptRef: this.scriptOf(name),
        }),
      ],
      { payer: this.input.wallet },
    );
  }

  /**
   * Inserts the token's node into the registry. The registry is a sorted list;
   * this handles the first token of a core, whose covering node is the origin.
   */
  async buildRegisterTx(): Promise<BuiltTx> {
    const nodes = await this.input.provider.fetchAddressUTxOs(this.registryAddress());
    const origin = nodes.find((u) => quantity(u, this.core.registryNodeCs) === 1n);
    if (!origin) throw new Error("The registry's origin node is not on chain");
    if (nodes.length > 1) throw new Error("The registry already holds a token; only a fresh core is supported");

    const empty = { kind: "key" as const, hash: "" };
    const originNode: RegistryNode = {
      key: "",
      next: this.module.policyId,
      mintingLogic: empty,
      transferLogic: empty,
      thirdPartyLogic: empty,
      unfrackingLogic: empty,
      globalStateCs: "",
    };
    const tokenNode: RegistryNode = {
      key: this.module.policyId,
      next: "ff".repeat(30),
      mintingLogic: { kind: "script", hash: this.module.mintingLogicHash },
      transferLogic: { kind: "script", hash: this.module.transferLogicHash },
      thirdPartyLogic: { kind: "script", hash: this.module.thirdPartyLogicHash },
      unfrackingLogic: empty,
      globalStateCs: "",
    };
    const cborHex = (
      await this.input.provider.fetchAddressUTxOs(scriptAddressOf(this.core.alwaysFailHash, this.networkId))
    ).find((u) => u.output.amount.some((a) => a.unit.startsWith(this.core.cborHexCs)));
    if (!cborHex) throw new Error("The core's issuance template is not on chain");

    return this.builder.build(
      [
        guard.pubKey({ keyHash: await this.issuerKeyHash() }),
        spend.plutus({ utxo: origin, script: this.core.registry, redeemer: { data: mConStr0([]) } }),
        mint.plutus({
          script: this.core.registry,
          redeemer: {
            data: registryInsertRedeemer(this.module.policyId, {
              kind: "script",
              hash: this.module.mintingLogicHash,
            }),
          },
          assets: { [this.module.policyId]: 1n },
        }),
        withdrawal.plutus({ script: this.module.mintingLogic, redeemer: { data: REGISTER }, amount: 0n }),
        [originNode, tokenNode].map((node) =>
          output({
            address: this.registryAddress(),
            value: [
              { unit: "lovelace", quantity: MIN_ADA.toString() },
              { unit: this.core.registryNodeCs + node.key, quantity: "1" },
            ],
            datum: { type: "inline", data: registryNodeToData(node) },
          }),
        ),
        referenceInput({ utxo: cborHex }),
        referenceInput({ utxo: await this.settingsUtxo() }),
      ],
      { payer: this.input.wallet },
    );
  }

  /** The current positions behind a set of keys; keys with none are left out. */
  async readHoldings(keys: PositionKey[]): Promise<Position[]> {
    const found = await mapLimited(keys, READ_CONCURRENCY, (k) => this.readHolding(k.owner, k.campaignTag));
    return found.filter((p): p is Position => p !== null);
  }

  /** The inputs, outputs and mint a plan needs. */
  shapeOf(plan: BatchPlan, positions: Position[]): BatchShape {
    const byKey = new Map(positions.map((p) => [keyOf(p), p]));
    const changes = plan.changes
      .map((change) => ({ change, position: byKey.get(keyOf(change))! }))
      .sort((a, b) => ledgerOrder(a.position.utxo, b.position.utxo));
    // The token's rules take joins in ascending order of owner, then campaign.
    const joinOrder = (j: PositionKey) => j.owner + j.campaignTag;
    const joins = [...plan.joins].sort((a, b) => (joinOrder(a) < joinOrder(b) ? -1 : 1));
    const positionValue = (campaignTag: string, points: bigint, lovelace: bigint): Asset[] => [
      { unit: "lovelace", quantity: lovelace.toString() },
      { unit: this.unit(membershipName(campaignTag)), quantity: "1" },
      ...(points > 0n ? [{ unit: this.unit(pointsName(campaignTag)), quantity: points.toString() }] : []),
    ];
    return {
      spends: changes.map(({ position }) => position.utxo),
      outputs: [
        ...changes.map(({ change, position }) => ({
          address: position.utxo.output.address,
          value: positionValue(
            change.campaignTag,
            position.points + change.delta,
            position.lovelace > POSITION_LOVELACE ? position.lovelace : POSITION_LOVELACE,
          ),
        })),
        ...joins.map((join) => ({
          address: this.positionAddress(join.owner),
          value: positionValue(join.campaignTag, join.points, POSITION_LOVELACE),
        })),
      ],
      mint: mintOf(plan),
    };
  }

  /**
   * The transaction parts of a shape. Nothing here checks the shape against
   * the token's rules: `buildBatchTx` only ever passes one that follows them.
   * `budget` fixes each script's execution units instead of measuring them.
   */
  async partsFor(
    shape: BatchShape,
    options: {
      until?: number;
      /** Ledger events the batch carries, written into its message. Ids only. */
      eventIds?: string[];
      budget?: (script: BatchScript) => ExUnits;
      signer?: string;
    } = {},
  ): Promise<PartEntry[]> {
    const [protocolParams, node, settings] = await Promise.all([
      this.protocolParams(),
      this.registryNode(),
      this.settingsUtxo(),
    ]);
    if (!node) throw new Error("The points token is not registered");
    const redeemer = (script: BatchScript, data: RedeemerInput["data"]): RedeemerInput => ({
      data,
      ...(options.budget ? { exUnits: options.budget(script) } : {}),
    });
    const withdraw = (script: BatchScript, data: RedeemerInput["data"]) =>
      withdrawal.plutus({ script: this.source(script), redeemer: redeemer(script, data), amount: 0n });

    const parts: PartEntry[] = [guard.pubKey({ keyHash: options.signer ?? (await this.issuerKeyHash()) })];
    const minting = Object.keys(shape.mint).length > 0;
    if (shape.spends.length > 0) {
      // The PLB finds the global logic by its position among every script
      // withdrawal of the transaction, in ledger order.
      const global = { hash: this.core.programmableLogicGlobalHash, isScript: true };
      const withdrawals = [
        this.core.programmableLogicGlobalHash,
        this.core.thirdPartyHash,
        this.module.thirdPartyLogicHash,
        ...(minting ? [this.module.mintingLogicHash, this.core.issuanceLogicHash] : []),
      ].map((hash) => ({ hash, isScript: true }));
      const globalIndex = withdrawalIndexOf(withdrawals, global);
      for (const utxo of shape.spends) {
        parts.push(
          spend.plutus({
            utxo,
            script: this.source("programmableLogicBase"),
            redeemer: redeemer("programmableLogicBase", (tx: RedeemerContext) =>
              baseSpendRedeemer(tx.referenceInput(protocolParams), globalIndex),
            ),
          }),
        );
      }
      parts.push(
        withdraw("programmableLogicGlobal", thirdPartyAct()),
        withdraw("thirdParty", (tx: RedeemerContext) =>
          thirdPartyRedeemer(tx.referenceInput(node), tx.output("paired0")),
        ),
        withdraw("thirdPartyLogic", mConStr0([])),
      );
    }
    if (minting) {
      parts.push(
        mint.plutus({
          script: this.source("issuanceMint"),
          redeemer: redeemer("issuanceMint", (tx: RedeemerContext) =>
            issuanceMintRedeemer(tx.referenceInput(protocolParams)),
          ),
          assets: shape.mint,
        }),
        withdraw("mintingLogic", BATCH),
        withdraw("issuanceLogic", (tx: RedeemerContext) =>
          issuanceLogicRedeemer([
            { policy: this.module.policyId, index: tx.referenceInput(node), proof: "ref" },
          ]),
        ),
      );
    }
    shape.outputs.forEach((o, i) =>
      parts.push(
        output({
          ...(i < shape.spends.length ? { label: `paired${i}` } : {}),
          address: o.address,
          value: o.value,
          datum: { type: "inline", data: POSITION_DATUM },
        }),
      ),
    );
    parts.push(
      referenceInput({ utxo: protocolParams }),
      referenceInput({ utxo: node }),
      referenceInput({ utxo: settings }),
    );
    if (options.until !== undefined) parts.push(validity({ until: options.until }));
    if (options.eventIds?.length) {
      parts.push(message({ text: options.eventIds.map((id) => `${EVENT_MESSAGE_PREFIX}${id}`) }));
    }
    return parts;
  }

  /**
   * One transaction for a queue of actions: each position's net change, new
   * positions for customers who have none, and the mint that matches them.
   * What does not fit, or cannot go yet, is reported in the plan.
   */
  async buildBatchTx(
    actions: BatchAction[],
    options: { maxActions?: number; ttlMs?: number } = {},
  ): Promise<BuiltBatch> {
    const positions = await this.readHoldings(netActions(actions));
    const plan = planBatch(actions, positions, options.maxActions ?? DEFAULT_MAX_ACTIONS);
    if (plan.joins.length + plan.changes.length === 0) return { built: null, plan };
    const expiresAt = (await chainTime(this.input.provider)) + (options.ttlMs ?? BATCH_TTL_MS);
    const parts = await this.partsFor(this.shapeOf(plan, positions), {
      until: expiresAt,
      eventIds: [...plan.joins, ...plan.changes].flatMap((entry) => entry.eventIds),
    });
    return { built: await this.builder.build(parts, { payer: this.input.wallet }), plan, expiresAt };
  }
}
