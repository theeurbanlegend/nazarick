import {
  type CoreConfig,
  type CoreDeployment,
  registryNodeToData,
  scriptAddressOf,
  scriptHashOf,
} from "@contracts-library/meshjs";
import {
  certificate,
  type Data,
  deserializeAddress,
  guard,
  type IFetcher,
  mConStr0,
  mint,
  type MeshWallet,
  networkConfig,
  type NetworkInput,
  output,
  type PartEntry,
  type PlutusScript,
  referenceInput,
  serializeRewardAddress,
  spend,
  TxBuilder,
  type UTxO,
  withdrawal,
} from "@meshsdk/core";

import type { TxProvider } from "../chain.js";
import { issuanceMintCompiledCode } from "./blueprint.js";
import {
  issuanceCborHexToData,
  multisigSignature,
  multisigToData,
  protocolParamsToData,
} from "./data.js";
import { applyCoreScripts } from "./scripts.js";
import { issuanceTemplate } from "./template.js";

// Deploys the CIP-113 core in its documented dependency order. This follows
// contracts-library's devnet bootstrap (see ./README.md), with two changes: it
// runs on any network, and it records each step as it lands, so a deploy that
// stops part-way resumes instead of spending new one-shot references.

const MIN_ADA = 2_000_000n;
// The template datum is the near-whole applied `issuance_mint` program
// (~2.6 KB), so its output needs far more than the usual minimum.
const TEMPLATE_LOCK_ADA = 15_000_000n;
const SENTINEL_NEXT = "ff".repeat(30);
const EMPTY_VKEY = { kind: "key" as const, hash: "" };

// A fresh deploy needs four one-shot references and other UTxOs beside them
// for fees and collateral.
const DEPLOY_UTXOS = 6;
const SPLIT_LOVELACE = 10_000_000n;

const hex = (text: string) => Buffer.from(text).toString("hex");
const ISSUANCE_CBOR_HEX_NAME = hex("IssuanceCborHex");
const PROTOCOL_PARAMS_NAME = hex("ProtocolParams");
const UPGRADE_MULTISIG_NAME = hex("UpgradeMultisig");

/**
 * What re-derives a core deployment: the one-shot references its scripts are
 * parameterised by, and the steps already on chain. Public chain data only.
 */
export type CoreRecord = {
  config: CoreConfig;
  /** Key hash of the upgrade authority (the deployer). */
  upgradeKeyHash: string;
  done: string[];
};

export type CoreDeployInput = {
  provider: TxProvider;
  wallet: MeshWallet;
  network: NetworkInput;
  /** A record from an earlier, unfinished run. */
  record?: CoreRecord;
  /** Called after every step that lands, with the record to persist. */
  onProgress?: (record: CoreRecord) => void;
};

const outRef = (u: UTxO) => ({ txHash: u.input.txHash, outputIndex: u.input.outputIndex });
const sameRef = (u: UTxO, ref: { txHash: string; outputIndex: number }) =>
  u.input.txHash === ref.txHash && u.input.outputIndex === ref.outputIndex;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function waitForOutputs(fetcher: IFetcher, txHash: string, timeoutMs = 180_000): Promise<UTxO[]> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const outs = await fetcher.fetchUTxOs(txHash);
      if (outs.length > 0) return outs;
    } catch {
      // not indexed yet
    }
    await wait(2000);
  }
  throw new Error(`tx ${txHash} not on chain within ${timeoutMs} ms`);
}

async function firstUtxoAt(fetcher: IFetcher, address: string): Promise<UTxO> {
  for (let i = 0; i < 60; i++) {
    const utxos = await fetcher.fetchAddressUTxOs(address);
    if (utxos.length > 0) return utxos[utxos.length - 1]!;
    await wait(2000);
  }
  throw new Error(`no UTxO appeared at ${address}`);
}

/** The core's scripts and its on-chain reference UTxOs, from a finished record. */
export async function loadCore(fetcher: IFetcher, record: CoreRecord): Promise<CoreDeployment> {
  const core = applyCoreScripts(record.config);
  const at = (hash: string) => firstUtxoAt(fetcher, scriptAddressOf(hash, record.config.networkId));
  const [protocolParams, cborHex] = await Promise.all([at(core.paramsPolicy), at(core.alwaysFailHash)]);
  const nodes = await fetcher.fetchAddressUTxOs(scriptAddressOf(core.registryNodeCs, record.config.networkId));
  const originNode = nodes.find((u) => u.output.amount.some((a) => a.unit === core.registryNodeCs));
  if (!originNode) throw new Error("The registry's origin node is not on chain");
  return {
    config: record.config,
    core,
    refs: { protocolParams, cborHex, originNode },
    issuanceMintCode: issuanceMintCompiledCode,
  };
}

/**
 * Registers a script's stake credential so its withdraw-0 is allowed. The
 * legacy certificate needs no script approval, so no redeemer is attached.
 * Returns null when the credential is already registered: a script with no
 * parameters has the same hash in every deployment on a network.
 */
export async function registerScriptStake(
  input: Pick<CoreDeployInput, "provider" | "wallet" | "network">,
  scriptHash: string,
  utxos?: UTxO[],
): Promise<string | null> {
  const networkId = networkConfig(input.network).networkId === 1 ? 1 : 0;
  try {
    return await submitParts(
      input,
      [certificate.legacyStakeRegistration({ stake: serializeRewardAddress(scriptHash, true, networkId) })],
      utxos,
    );
  } catch (error) {
    const reason = `${String(error)} ${String((error as { cause?: unknown }).cause ?? "")}`;
    if (/StakeKeyRegisteredDELEG/.test(reason)) return null;
    throw error;
  }
}

async function submitParts(
  input: Pick<CoreDeployInput, "provider" | "wallet" | "network">,
  parts: PartEntry[],
  utxos?: UTxO[],
): Promise<string> {
  const builder = new TxBuilder({ network: input.network, provider: input.provider });
  const changeAddress = await input.wallet.getChangeAddress();
  const { tx } = await builder.build(parts, {
    payer: { changeAddress, utxos: utxos ?? (await input.wallet.getUtxos()) },
  });
  const hash = await input.wallet.submitTx(await input.wallet.signTx(tx, true));
  await waitForOutputs(input.provider, hash);
  // An indexer can show a transaction before its address index: the next
  // build must not pick inputs this one spent.
  for (let i = 0; i < 60; i++) {
    const seen = await input.provider.fetchAddressUTxOs(changeAddress);
    if (seen.some((u) => u.input.txHash === hash)) break;
    await wait(2000);
  }
  return hash;
}

export async function deployCore(input: CoreDeployInput): Promise<{ record: CoreRecord; deployment: CoreDeployment }> {
  const { provider, wallet } = input;
  const networkId = networkConfig(input.network).networkId === 1 ? 1 : 0;
  const changeAddress = await wallet.getChangeAddress();
  const upgradeKeyHash = deserializeAddress(changeAddress).pubKeyHash;

  const lovelaceOf = (u: UTxO) => BigInt(u.output.amount[0]!.quantity);
  const adaOnly = async () =>
    (await wallet.getUtxos())
      .filter((u) => u.output.amount.length === 1)
      .sort((a, b) => (lovelaceOf(a) < lovelaceOf(b) ? -1 : 1));

  let record = input.record;
  if (record === undefined) {
    if ((await adaOnly()).length < DEPLOY_UTXOS) {
      await submitParts(
        input,
        Array.from({ length: DEPLOY_UTXOS - 1 }, () =>
          output({ address: changeAddress, value: { lovelace: SPLIT_LOVELACE } }),
        ),
      );
    }
    // The smallest serve as references, so the larger stay free to pay.
    const [params, registry, cbor, config] = await adaOnly();
    if (!params || !registry || !cbor || !config) {
      throw new Error("Deploying the core needs four ADA-only UTxOs as one-shot references, plus fees");
    }
    record = {
      config: {
        networkId,
        maxInlineDatumBytes: 1024,
        alwaysFailNonce: "ab".repeat(32),
        protocolParamsRef: outRef(params),
        registryRef: outRef(registry),
        cborHexRef: outRef(cbor),
        upgradeConfigRef: outRef(config),
      },
      upgradeKeyHash,
      done: [],
    };
    input.onProgress?.(record);
  }
  const cfg = record.config;
  const core = applyCoreScripts(cfg);
  const reserved = [cfg.protocolParamsRef, cfg.registryRef, cfg.cborHexRef, cfg.upgradeConfigRef];

  const step = async (name: string, run: () => Promise<unknown>) => {
    if (record!.done.includes(name)) return;
    await run();
    record = { ...record!, done: [...record!.done, name] };
    input.onProgress?.(record);
  };
  // Fees and collateral never come from a one-shot reference still to be spent.
  const spendable = async () =>
    (await wallet.getUtxos()).filter((u) => !reserved.some((ref) => sameRef(u, ref)));
  const refUtxo = async (ref: { txHash: string; outputIndex: number }) => {
    const utxo = (await provider.fetchUTxOs(ref.txHash)).find((u) => sameRef(u, ref));
    if (!utxo) throw new Error(`One-shot reference ${ref.txHash}#${ref.outputIndex} not found`);
    return utxo;
  };
  const genesis = async (
    ref: { txHash: string; outputIndex: number },
    script: PlutusScript,
    name: string,
    lockHash: string,
    lovelace: bigint,
    datum: Data,
    extra: PartEntry[] = [],
  ) =>
    submitParts(
      input,
      [
        spend.pubKey({ utxo: await refUtxo(ref) }),
        mint.plutus({ script, redeemer: { data: mConStr0([]) }, assets: { [name]: 1n } }),
        output({
          address: scriptAddressOf(lockHash, networkId),
          value: [
            { unit: "lovelace", quantity: lovelace.toString() },
            { unit: scriptHashOf(script) + name, quantity: "1" },
          ],
          datum: { type: "inline", data: datum },
        }),
        ...extra,
      ],
      await spendable(),
    );

  // 1. Every withdraw-0 credential. The upgrade authority must be registered
  //    before the protocol-params genesis uses it.
  for (const script of [
    core.programmableLogicGlobal,
    core.transfer,
    core.thirdParty,
    core.unfracking,
    core.issuanceLogic,
    core.upgradeMultisig,
  ]) {
    const hash = scriptHashOf(script);
    await step(`stake:${hash}`, async () => registerScriptStake(input, hash, await spendable()));
  }

  // 2. The registry's origin node.
  await step("origin", () =>
    genesis(
      cfg.registryRef,
      core.registry,
      "",
      core.registryNodeCs,
      MIN_ADA,
      registryNodeToData({
        key: "",
        next: SENTINEL_NEXT,
        mintingLogic: EMPTY_VKEY,
        transferLogic: EMPTY_VKEY,
        thirdPartyLogic: EMPTY_VKEY,
        unfrackingLogic: EMPTY_VKEY,
        globalStateCs: "",
      }),
    ),
  );

  // 3. The issuance template, locked at the always-fail address. It does not
  //    depend on the minting-logic hash, so a placeholder split is valid.
  await step("template", () => {
    const template = issuanceTemplate(issuanceMintCompiledCode, "00".repeat(28), core.paramsPolicy);
    return genesis(
      cfg.cborHexRef,
      core.issuanceCborHexMint,
      ISSUANCE_CBOR_HEX_NAME,
      core.alwaysFailHash,
      TEMPLATE_LOCK_ADA,
      issuanceCborHexToData(template.prefix, template.postfix),
    );
  });

  // 4. The upgrade authority's config: a single-signature tree for the deployer.
  await step("upgrade-config", () =>
    genesis(
      cfg.upgradeConfigRef,
      core.upgradeMultisig,
      UPGRADE_MULTISIG_NAME,
      core.upgradeMultisigHash,
      MIN_ADA,
      multisigToData(multisigSignature(record!.upgradeKeyHash)),
    ),
  );

  // 5. Protocol params, authorised by the upgrade authority's withdraw-0.
  await step("protocol-params", async () => {
    const upgradeConfig = await firstUtxoAt(provider, scriptAddressOf(core.upgradeMultisigHash, networkId));
    return genesis(
      cfg.protocolParamsRef,
      core.protocolParams,
      PROTOCOL_PARAMS_NAME,
      core.paramsPolicy,
      MIN_ADA,
      protocolParamsToData({
        programmableLogicGlobalCred: { kind: "script", hash: core.programmableLogicGlobalHash },
        issuanceLogicCred: { kind: "script", hash: core.issuanceLogicHash },
        transferCred: { kind: "script", hash: core.transferHash },
        thirdPartyCred: { kind: "script", hash: core.thirdPartyHash },
        upgradeCred: { kind: "script", hash: core.upgradeMultisigHash },
        pendingUpgradeCred: null,
      }),
      [
        referenceInput({ utxo: upgradeConfig }),
        withdrawal.plutus({ script: core.upgradeMultisig, redeemer: { data: mConStr0([]) }, amount: 0n }),
        guard.pubKey({ keyHash: record!.upgradeKeyHash }),
      ],
    );
  });

  return { record, deployment: await loadCore(provider, record) };
}
