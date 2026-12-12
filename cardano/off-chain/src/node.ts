import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { config as loadDotenv } from "dotenv";
import {
  BlockfrostProvider,
  CachedFetcher,
  customNetwork,
  deserializeAddress,
  MeshWallet,
  type NetworkInput,
  YaciProvider,
} from "@meshsdk/core";

import type { OutRef } from "./chain.js";
import type { CoreRecord } from "./cip113-core/deploy.js";
import {
  type LedgerDeployment,
  LedgerCheckpoints,
  StateMismatchError,
} from "./ledger-chain.js";
import type { BatchAction, BatchPlan } from "./points.js";
import { type BatchScript, BATCH_SCRIPTS, PointsBatches } from "./points-chain.js";
import { type CheckpointHeader, genesisHeader } from "./ledger-header.js";
import { chainTime, type SettingsDeployment, settingsRefFor } from "./settings.js";

// Node-only helpers: reading configuration from the environment, persisting the
// Settings deployment, and wiring up a provider + wallet. Importing this in a
// browser bundle would pull in `node:fs` (via dotenv); frontends import the
// package root ("." → ./contract + ./settings), which already carries the
// bundled blueprint, and build their own BrowserWallet.

const NETWORK_IDS = { preview: 0, preprod: 0, mainnet: 1 } as const;
export type Network = keyof typeof NETWORK_IDS;

// Demeter's Blockfrost-compatible API, authenticated by the key in the hostname.
const demeterUrl = (network: Network, apiKey: string) =>
  `https://${apiKey}.cardano-${network}.blockfrost-m1.demeter.run/api/v0`;

// How this project reaches the chain. The choice is driven entirely by the
// shared ../.env, which is the cardano-init interface contract's connection
// seam — this code never names the tool that wrote it:
//
//   • INDEXER_URL set → a local devnet is up (e.g. Yaci DevKit). Use a
//     YaciProvider against its Blockfrost-compatible API; no API key is
//     needed, and the devnet's faucet (YACI_ADMIN_URL) can fund wallets.
//   • INDEXER_URL absent → Demeter's Blockfrost-compatible API, which needs
//     DEMETER_API_KEY.
export type ChainProvider = BlockfrostProvider | YaciProvider;

export type ProviderConfig =
  | { kind: "yaci"; url: string; adminUrl?: string }
  | { kind: "blockfrost"; url: string };

export type ChainEnv = {
  network: Network;
  networkId: 0 | 1;
  provider: ProviderConfig;
  mnemonic: string[];
};

export type EnvResult =
  | { ok: true; env: ChainEnv }
  | { ok: false; missing: string[] };

/**
 * Load configuration from the environment. Reads the given dotenv files (the
 * shared `../.env` for CARDANO_NETWORK + the infrastructure connection details,
 * and the gitignored `.env.local` for secrets) without overriding anything
 * already set in `process.env`.
 *
 * Connecting to a local devnet (INDEXER_URL set): requires MNEMONIC.
 * Connecting to Demeter (INDEXER_URL absent): requires DEMETER_API_KEY and
 * MNEMONIC. CARDANO_NETWORK is optional (preview | preprod | mainnet;
 * default preprod).
 */
export function loadEnv(
  envFiles = ["../.env", ".env.local", ".env"],
): EnvResult {
  for (const path of envFiles) {
    if (existsSync(path)) loadDotenv({ path, override: false });
  }

  const network = (process.env.CARDANO_NETWORK ?? "preprod") as Network;
  const mnemonicRaw = process.env.MNEMONIC ?? "";
  const indexerUrl = (process.env.INDEXER_URL ?? "").trim();

  const missing: string[] = [];
  if (!(network in NETWORK_IDS))
    missing.push("CARDANO_NETWORK (one of preview|preprod|mainnet)");

  // The connection seam: a local devnet (INDEXER_URL) wins over Demeter.
  let provider: ProviderConfig;
  if (indexerUrl) {
    const adminUrl = (process.env.YACI_ADMIN_URL ?? "").trim();
    provider = { kind: "yaci", url: indexerUrl, adminUrl: adminUrl || undefined };
  } else {
    const apiKey = (process.env.DEMETER_API_KEY ?? "").trim();
    if (!apiKey) missing.push("DEMETER_API_KEY (or start a local devnet: INDEXER_URL)");
    provider = {
      kind: "blockfrost",
      url: demeterUrl(network in NETWORK_IDS ? network : "preview", apiKey),
    };
  }

  // A signing wallet is needed in both modes.
  if (!mnemonicRaw.trim()) missing.push("MNEMONIC");
  if (missing.length > 0) return { ok: false, missing };

  return {
    ok: true,
    env: {
      network,
      networkId: NETWORK_IDS[network],
      provider,
      mnemonic: mnemonicRaw.trim().split(/\s+/),
    },
  };
}

/** Construct the chain provider described by the resolved environment. */
export function createProvider(config: ProviderConfig): ChainProvider {
  if (config.kind === "yaci") {
    // Two-arg form wires up the faucet/topup admin API when available.
    return config.adminUrl
      ? new YaciProvider(config.url, config.adminUrl)
      : new YaciProvider(config.url);
  }
  // A URL (not a project id) selects Mesh's custom-endpoint mode.
  return new BlockfrostProvider(config.url);
}

/**
 * The network to build for. A public network is known by name. A local
 * devnet is described as a `customNetwork` with its own slot clock (it
 * restarts with a new genesis): its slot length and epoch length from the
 * indexer's `/genesis` when it serves one (else 1 s slots), and its start from
 * the latest block's time and slot.
 */
export async function resolveNetwork(
  env: ChainEnv,
  provider: ChainProvider,
): Promise<NetworkInput> {
  if (env.provider.kind !== "yaci") return env.network;

  let slotLengthMs = 1000;
  let epochLength = 432000;
  let magic: number | undefined;
  try {
    const genesis = await provider.get("genesis");
    if (Number(genesis?.slot_length) > 0) slotLengthMs = Number(genesis.slot_length) * 1000;
    if (Number(genesis?.epoch_length) > 0) epochLength = Number(genesis.epoch_length);
    if (Number.isSafeInteger(genesis?.network_magic)) magic = genesis.network_magic;
  } catch {
    // No genesis endpoint (Yaci Store): keep the devnet default of 1 s slots.
  }
  const block = await provider.get("blocks/latest");
  const slot = Number(block?.slot);
  const time = Number(block?.time);
  if (!Number.isFinite(slot) || !Number.isFinite(time)) {
    throw new Error("The devnet returned no latest block to derive its slot timing");
  }
  return customNetwork({
    name: "devnet",
    magic,
    systemStart: time * 1000 - slot * slotLengthMs,
    slotLengthMs,
    epochLength,
  });
}

/**
 * A ledger's deployment record: the issuer's Settings, the ledger itself, and
 * the transactions that made them. Public chain data only, so it is safe to
 * commit; it is saved after each deploy step, so a failed deploy resumes.
 */
export type LedgerDeploymentRecord = {
  network: string;
  settings: SettingsDeployment;
  ledger?: LedgerDeployment;
  policyId?: string;
  scriptAddress?: string;
  txs: { settings: string; init?: string; referenceScript?: string };
};

/** Where a network's ledger deployment is recorded. A devnet's is not kept. */
export function ledgerDeploymentFile(env: ChainEnv): string {
  const name = env.provider.kind === "yaci" ? "devnet" : env.network;
  return `deployments/ledger.${name}.json`;
}

export function loadLedgerDeployment(path: string): LedgerDeploymentRecord | null {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf-8")) as LedgerDeploymentRecord;
}

export function saveLedgerDeployment(record: LedgerDeploymentRecord, path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);
}

/**
 * Wire up a provider (Yaci devnet or Demeter, per the environment) and a
 * mnemonic-backed MeshWallet. The wallet is initialized and ready to use.
 */
export async function createWalletFromEnv(env: ChainEnv): Promise<{
  wallet: MeshWallet;
  provider: ChainProvider;
}> {
  // The wallet and the contracts share this one provider object on purpose:
  // MeshWallet reads its UTxOs through the provider's shared cache (kept for
  // 10 s), and a submit clears that cache, so the next build sees the UTxOs
  // the last one spent as gone.
  const provider = createProvider(env.provider);
  const wallet = new MeshWallet({
    networkId: env.networkId,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: env.mnemonic },
  });
  await wallet.init();
  return { wallet, provider };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Wait until a submitted tx is on chain (its outputs are queryable). Indexers
 * return 404 for a not-yet-included tx, so errors are retried. With `address`,
 * also wait until that address lists the tx's outputs: a public indexer can
 * serve a tx before its address index catches up, and the next command would
 * see a stale wallet.
 */
export async function waitForTx(
  provider: ChainProvider,
  txHash: string,
  address?: string,
  timeoutMs = 180_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (
        (await provider.fetchUTxOs(txHash)).length > 0 &&
        (address === undefined ||
          (await provider.fetchAddressUTxOs(address)).some((u) => u.input.txHash === txHash))
      )
        return;
    } catch {
      // not indexed yet
    }
    await wait(2000);
  }
  throw new Error(`tx ${txHash} was not confirmed in time`);
}

/**
 * Wait until the chain (its latest block) reaches `time` (POSIX ms), so a
 * validity range starting there is accepted.
 */
export async function waitUntil(
  provider: ChainProvider,
  time: number,
  timeoutMs = 600_000,
): Promise<void> {
  const ms = time - Date.now();
  if (ms > 0) await wait(ms);
  const deadline = Date.now() + timeoutMs;
  while ((await chainTime(provider)) < time) {
    if (Date.now() > deadline) throw new Error("the chain did not advance in time");
    await wait(2000);
  }
}

/**
 * On a local Yaci devnet, fund an address from the built-in faucet so a fresh
 * wallet has something to spend. No-op on Demeter (use a pre-funded wallet
 * there). Requires YACI_ADMIN_URL to have been published to ../.env by the
 * devnet's `just dev`.
 *
 * `ada` is the amount in **ADA** (Yaci's topup unit), not lovelace.
 */
export async function topupOnDevnet(
  provider: ChainProvider,
  address: string,
  ada: string,
): Promise<boolean> {
  if (provider instanceof YaciProvider) {
    await provider.addressTopup(address, ada);
    return true;
  }
  return false;
}

/** The committed deployment record of a public network's ledger, or null. */
export function packagedLedgerDeployment(network: Network): LedgerDeploymentRecord | null {
  const path = fileURLToPath(new URL(`../deployments/ledger.${network}.json`, import.meta.url));
  return loadLedgerDeployment(path);
}

/** How long a build waits for the indexer to show a checkpoint that just landed. */
const STATE_LAG_TIMEOUT_MS = 60_000;
const STATE_LAG_POLL_MS = 5_000;

export type LedgerSigner = {
  issuerAddress: string;
  genesisHeader(): CheckpointHeader;
  /** The header in the live state UTxO, and the transaction that made it. */
  chainHead(): Promise<{ header: CheckpointHeader; txHash: string }>;
  /** Builds and signs (does not submit) the transaction that posts `header`. */
  buildCheckpointTx(header: CheckpointHeader): Promise<{ txCbor: string; txHash: string }>;
};

/**
 * The issuer's side of a deployed ledger on a public network, for a backend
 * that submits through its own provider. Reads the chain through Demeter.
 */
export async function createLedgerSigner(config: {
  network: Network;
  demeterApiKey: string;
  mnemonic: string[];
}): Promise<LedgerSigner> {
  const record = packagedLedgerDeployment(config.network);
  const deployment = record?.ledger;
  if (record === null || !deployment?.referenceScript) {
    throw new Error(`No ledger is deployed on ${config.network}: run ledger-deploy first`);
  }
  const provider = createProvider({
    kind: "blockfrost",
    url: demeterUrl(config.network, config.demeterApiKey),
  });
  const wallet = new MeshWallet({
    networkId: NETWORK_IDS[config.network],
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: config.mnemonic },
  });
  await wallet.init();
  const issuerAddress = await wallet.getChangeAddress();
  if (deserializeAddress(issuerAddress).pubKeyHash !== record.settings.authKeyHash) {
    throw new Error("The mnemonic is not the issuer key named in the deployed Settings");
  }
  const ledger = new LedgerCheckpoints({ provider, network: config.network, wallet, deployment });

  return {
    issuerAddress,
    genesisHeader: () => genesisHeader(deployment.genesisPostedAt),
    async chainHead() {
      CachedFetcher.wrap(provider).clearVolatile();
      const { utxo, header } = await ledger.readState();
      return { header, txHash: utxo.input.txHash };
    },
    async buildCheckpointTx(header) {
      const deadline = Date.now() + STATE_LAG_TIMEOUT_MS;
      for (;;) {
        // The backend submits elsewhere, so the cached state UTxO and wallet
        // UTxOs may already be spent.
        CachedFetcher.wrap(provider).clearVolatile();
        try {
          const built = await ledger.buildCheckpointTx(header);
          await built.sign();
          if (!built.signedTx) throw new Error("The issuer wallet did not sign the checkpoint");
          return { txCbor: built.signedTx, txHash: built.txHash };
        } catch (error) {
          const behind =
            error instanceof StateMismatchError && error.onChain.epoch === header.epoch - 2;
          if (!behind || Date.now() > deadline) throw error;
          await wait(STATE_LAG_POLL_MS);
        }
      }
    },
  };
}

/**
 * The points token's deployment record: the issuer's Settings, the CIP-113
 * core, and the module's registration. Public chain data only, so it is safe
 * to commit; it is saved after each deploy step, so a failed deploy resumes.
 */
export type TokenDeploymentRecord = {
  network: string;
  settings: SettingsDeployment;
  core?: CoreRecord;
  /** Logic scripts whose stake credential is registered, by script hash. */
  stakeRegistered?: string[];
  registerTx?: string;
  referenceScripts?: Partial<Record<BatchScript, OutRef>>;
  /** Derived from the above, recorded for readers of the file. */
  policyId?: string;
  plbHash?: string;
};

/** Where a network's token deployment is recorded. A devnet's is not kept. */
export function tokenDeploymentFile(env: ChainEnv): string {
  const name = env.provider.kind === "yaci" ? "devnet" : env.network;
  return `deployments/tokens.${name}.json`;
}

export function loadTokenDeployment(path: string): TokenDeploymentRecord | null {
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf-8")) as TokenDeploymentRecord;
}

export function saveTokenDeployment(record: TokenDeploymentRecord, path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`);
}

/** Whether every deploy step of a record has landed. */
export function tokenDeployed(record: TokenDeploymentRecord | null): record is TokenDeploymentRecord & {
  core: CoreRecord;
} {
  return (
    record?.core !== undefined &&
    record.registerTx !== undefined &&
    BATCH_SCRIPTS.every((name) => record.referenceScripts?.[name] !== undefined)
  );
}

/** The committed deployment record of a public network's points token, or null. */
export function packagedTokenDeployment(network: Network): TokenDeploymentRecord | null {
  const path = fileURLToPath(new URL(`../deployments/tokens.${network}.json`, import.meta.url));
  return loadTokenDeployment(path);
}

export type SignedBatch = {
  /** Null when no queued action needs a transaction. */
  tx: { txCbor: string; txHash: string; expiresAt: number } | null;
  plan: BatchPlan;
};

export type PointsSigner = {
  issuerAddress: string;
  policyId: string;
  /** Builds and signs (does not submit) one batch for a queue of actions. */
  buildBatchTx(actions: BatchAction[], options?: { maxActions?: number }): Promise<SignedBatch>;
  /** One customer's position in one campaign, or null before they join. */
  readHolding(
    owner: string,
    campaignTag: string,
  ): Promise<{ points: bigint; address: string; txHash: string; outputIndex: number } | null>;
};

/**
 * The issuer's side of the deployed points token on a public network, for a
 * backend that submits through its own provider. Reads the chain through
 * Demeter.
 */
export async function createPointsSigner(config: {
  network: Network;
  demeterApiKey: string;
  mnemonic: string[];
}): Promise<PointsSigner> {
  const record = packagedTokenDeployment(config.network);
  if (!tokenDeployed(record)) {
    throw new Error(`No points token is deployed on ${config.network}: run points-deploy first`);
  }
  const provider = createProvider({
    kind: "blockfrost",
    url: demeterUrl(config.network, config.demeterApiKey),
  });
  const wallet = new MeshWallet({
    networkId: NETWORK_IDS[config.network],
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words: config.mnemonic },
  });
  await wallet.init();
  const issuerAddress = await wallet.getChangeAddress();
  if (deserializeAddress(issuerAddress).pubKeyHash !== record.settings.authKeyHash) {
    throw new Error("The mnemonic is not the issuer key named in the deployed Settings");
  }
  const token = new PointsBatches({
    provider,
    network: config.network,
    wallet,
    deployment: {
      core: record.core,
      settings: settingsRefFor(record.settings, NETWORK_IDS[config.network]),
      referenceScripts: record.referenceScripts,
    },
  });

  return {
    issuerAddress,
    policyId: token.module.policyId,
    async buildBatchTx(actions, options) {
      // The backend submits elsewhere, so cached positions and wallet UTxOs
      // may already be spent.
      CachedFetcher.wrap(provider).clearVolatile();
      const { built, plan, expiresAt } = await token.buildBatchTx(actions, options);
      if (built === null) return { tx: null, plan };
      await built.sign();
      if (!built.signedTx) throw new Error("The issuer wallet did not sign the batch");
      return { tx: { txCbor: built.signedTx, txHash: built.txHash, expiresAt: expiresAt! }, plan };
    },
    async readHolding(owner, campaignTag) {
      CachedFetcher.wrap(provider).clearVolatile();
      const position = await token.readHolding(owner, campaignTag);
      return position === null
        ? null
        : {
            points: position.points,
            address: position.utxo.output.address,
            txHash: position.utxo.input.txHash,
            outputIndex: position.utxo.input.outputIndex,
          };
    },
  };
}
