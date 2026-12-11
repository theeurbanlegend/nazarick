import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import {
  type BuiltTx,
  deserializeAddress,
  guard,
  mConStr0,
  MeshWallet,
  mint,
  type NetworkInput,
  output,
  type PartEntry,
  referenceInput,
  spend,
  TxBuilder,
  type UTxO,
  validity,
  YaciProvider,
} from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { hasBundledBlueprint } from "./contract.js";
import { type CheckpointHeader, headerHash } from "./ledger-header.js";
import {
  buildInitTx,
  headerData,
  launchIssuerSettings,
  LedgerCheckpoints,
  STATE_TOKEN_NAME,
  StateMismatchError,
} from "./ledger-chain.js";
import {
  buildEventsTree,
  buildStateTree,
  EMPTY_ROOT,
  proveMembership,
  verifyMembership,
  type BalanceEntry,
} from "./ledger-trees.js";
import { resolveNetwork, waitForTx } from "./node.js";
import { chainTime, settingsRefFor } from "./settings.js";

// Ledger checkpoints end to end on a Yaci devnet (K2): launch the issuer's
// Settings, init the state UTxO, store the validator as a reference script,
// commit two checkpoints, check that forbidden transitions are refused, and
// verify a membership proof against the state root read back from the chain.
// Runs only when a devnet is live (INDEXER_URL) and the blueprint is bundled,
// like ./contract.integration.test.ts.

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();

const SCRIPT_FAILURE = /script evaluation fail/;
const NODE_SCRIPT_FAILURE = /PlutusFailure/;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function signAndSubmit(built: BuiltTx): Promise<string> {
  await built.sign();
  await built.submit();
  return built.txHash;
}

async function fundedWallet(provider: YaciProvider, ada: string[]): Promise<MeshWallet> {
  const brewed = MeshWallet.brew();
  const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
  const wallet = new MeshWallet({
    networkId: 0,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
  });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  // The faucet spends from one wallet, so a top-up fails while another
  // integration file's top-up is still in flight: retry, one at a time.
  for (const [i, amount] of ada.entries()) {
    for (let attempt = 0; ; attempt++) {
      try {
        await provider.addressTopup(address, amount);
        break;
      } catch (e) {
        if (attempt >= 20) throw e;
        await wait(3000);
      }
    }
    await waitForUtxos(provider, address, i + 1);
  }
  return wallet;
}

async function waitForUtxos(provider: YaciProvider, address: string, count: number) {
  for (let i = 0; i < 60; i++) {
    if ((await provider.fetchAddressUTxOs(address)).length >= count) return;
    await wait(1000);
  }
  throw new Error("timed out waiting for the faucet");
}

// A fixed budget, so a transaction the validator refuses can still be built
// and handed to the node.
const FIXED_BUDGET = { mem: 4_000_000, steps: 2_000_000_000 };

type Violation = {
  header?: Partial<CheckpointHeader>;
  wallet?: MeshWallet;
  settings?: false;
  spent?: UTxO;
  to?: string;
  datum?: "hash";
  mintExtra?: boolean;
  from?: number;
};

/**
 * Builds a checkpoint with one rule broken, without local evaluation, and
 * submits it: the node must refuse it. Returns the node's reason.
 */
async function nodeRejects(
  ctx: { provider: YaciProvider; network: NetworkInput; ledger: LedgerCheckpoints; issuer: MeshWallet },
  next: CheckpointHeader,
  v: Violation,
): Promise<string> {
  const wallet = v.wallet ?? ctx.issuer;
  const { utxo: state } = await ctx.ledger.readState();
  const settingsUtxo = (await ctx.provider.fetchAddressUTxOs(
    ctx.ledger.deployment.settings.address,
    ctx.ledger.deployment.settings.policyId + ctx.ledger.deployment.settings.tokenName,
  ))[0];
  const header = { ...next, ...v.header };
  const spent = v.spent ?? state;
  const lovelace = BigInt(spent.output.amount.find((a) => a.unit === "lovelace")!.quantity);
  const unit = ctx.ledger.script.unit;
  const tokens = v.spent ? 0n : v.mintExtra ? 2n : 1n;
  const script = { reference: ctx.ledger.deployment.referenceScript!, version: "V3" as const };
  const redeemer = { data: mConStr0([]), exUnits: FIXED_BUDGET };
  const { pubKeyHash } = deserializeAddress(await wallet.getChangeAddress());
  const parts: PartEntry[] = [
    spend.plutus({ utxo: spent, script, datum: "inline", redeemer }),
    output({
      address: v.to ?? ctx.ledger.script.address,
      // An output at a key address needs more ADA than the state UTxO holds.
      value:
        tokens > 0n
          ? { lovelace: v.to ? lovelace + 1_000_000n : lovelace, [unit]: tokens }
          : { lovelace },
      datum:
        v.datum === "hash"
          ? { type: "hash", data: headerData(header), embed: true }
          : { type: "inline", data: headerData(header) },
    }),
    validity({ from: v.from ?? header.postedAt - 30_000, until: Date.now() + 120_000 }),
    guard.pubKey({ keyHash: pubKeyHash }),
  ];
  if (v.settings !== false) parts.push(referenceInput({ utxo: settingsUtxo }));
  if (v.mintExtra) {
    parts.push(
      mint.plutus({
        script: { code: ctx.ledger.script.code, version: "V3" },
        redeemer,
        assets: { [STATE_TOKEN_NAME]: 1n },
      }),
    );
  }
  const builder = new TxBuilder({ network: ctx.network, provider: ctx.provider, evaluator: null });
  const built = await builder.build(parts, { payer: wallet });
  await built.sign();
  try {
    await built.submit();
  } catch (e) {
    // The node's own reason is on the cause; the message is Mesh's summary.
    return String((e as Error & { cause?: unknown }).cause ?? e);
  }
  throw new Error("the node accepted a checkpoint that breaks a rule");
}

(canRun ? describe : describe.skip)("Ledger checkpoints on a Yaci devnet", () => {
  it("inits, checkpoints twice, refuses forbidden transitions and proves a balance", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const issuer = await fundedWallet(provider, ["10", "10000", "10000"]);
    const stranger = await fundedWallet(provider, ["10", "1000"]);
    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexerUrl, adminUrl },
        mnemonic: [],
      },
      provider,
    );
    const input = { provider, network, wallet: issuer };

    const launch = await launchIssuerSettings(input);
    await waitForTx(provider, await signAndSubmit(launch.built));
    const settings = settingsRefFor(launch.deployment, 0);

    const init = await buildInitTx({ ...input, settings, postedAt: await chainTime(provider) });
    await waitForTx(provider, await signAndSubmit(init.built));
    const ledger = new LedgerCheckpoints({ ...input, deployment: init.deployment });
    expect((await ledger.readState()).header).toEqual(init.genesis);
    expect(ledger.script.policyId).toBe(init.script.policyId);

    const refTx = await ledger.buildReferenceScriptTx();
    await waitForTx(provider, await signAndSubmit(refTx));
    const refUtxo = (await provider.fetchUTxOs(refTx.txHash)).find((u) => u.output.scriptRef);
    expect(refUtxo, "the reference script output").toBeDefined();
    const deployment = {
      ...init.deployment,
      referenceScript: { txHash: refUtxo!.input.txHash, outputIndex: refUtxo!.input.outputIndex },
    };
    const viaRef = new LedgerCheckpoints({ ...input, deployment });

    const commit = async (prev: CheckpointHeader, balances: BalanceEntry[], eventIds: string[]) => {
      const state = await buildStateTree(balances);
      const events = await buildEventsTree(
        eventIds.map((eventId, i) => ({
          eventId,
          type: "EARN" as const,
          membershipId: balances[i % balances.length].membershipId,
          pointsDelta: 1,
        })),
      );
      const header: CheckpointHeader = {
        epoch: prev.epoch + 1,
        prevHeaderHash: headerHash(prev),
        stateRoot: state.root,
        eventsRoot: events.root,
        attestationsRoot: EMPTY_ROOT,
        postedAt: Math.max(await chainTime(provider), prev.postedAt + 1),
      };
      await waitForTx(provider, await signAndSubmit(await viaRef.buildCheckpointTx(header)));
      expect((await viaRef.readState()).header).toEqual(header);
      return { header, state };
    };

    const cp1 = await commit(
      init.genesis,
      [
        { businessId: "biz-kibanda", membershipId: "mem-wanjiku", balance: 2 },
        { businessId: "biz-salon", membershipId: "mem-kamau", balance: 1 },
      ],
      ["evt-1", "evt-2", "evt-3"],
    );
    const cp2 = await commit(
      cp1.header,
      [
        { businessId: "biz-kibanda", membershipId: "mem-wanjiku", balance: 3 },
        { businessId: "biz-salon", membershipId: "mem-kamau", balance: 1 },
        { businessId: "biz-salon", membershipId: "mem-njeri", balance: 1 },
      ],
      ["evt-4", "evt-5"],
    );

    const next: CheckpointHeader = {
      ...cp2.header,
      epoch: 3,
      prevHeaderHash: headerHash(cp2.header),
      postedAt: Math.max(await chainTime(provider), cp2.header.postedAt + 1),
    };
    // The client refuses a header that does not follow the chain...
    await expect(viaRef.buildCheckpointTx({ ...next, epoch: 4 })).rejects.toBeInstanceOf(
      StateMismatchError,
    );
    await expect(
      viaRef.buildCheckpointTx({ ...next, prevHeaderHash: "11".repeat(32) }),
    ).rejects.toBeInstanceOf(StateMismatchError);
    // ...and the validator refuses the rest during script evaluation.
    await expect(
      viaRef.buildCheckpointTx({ ...next, postedAt: cp2.header.postedAt }),
    ).rejects.toThrow(SCRIPT_FAILURE);
    const asStranger = new LedgerCheckpoints({ provider, network, wallet: stranger, deployment });
    await expect(asStranger.buildCheckpointTx(next)).rejects.toThrow(SCRIPT_FAILURE);
    expect((await viaRef.readState()).header).toEqual(cp2.header);

    // The node refuses each rule's violation (spec §3.3, R1-R8).
    const junkTx = await new TxBuilder({ network, provider }).build(
      [
        output({
          address: viaRef.script.address,
          value: { lovelace: 3_000_000n },
          datum: { type: "inline", data: headerData(cp2.header) },
        }),
      ],
      { payer: issuer },
    );
    await waitForTx(provider, await signAndSubmit(junkTx));
    const junk = (await provider.fetchUTxOs(junkTx.txHash)).find(
      (u) => u.output.address === viaRef.script.address,
    )!;
    const ctx = { provider, network, ledger: viaRef, issuer };
    const violations: [string, Violation][] = [
      ["R1 not signed by the issuer", { wallet: stranger }],
      ["R1 Settings not referenced", { settings: false }],
      ["R2 a UTxO without the thread token spent", { spent: junk }],
      ["R3 thread token sent elsewhere", { to: await issuer.getChangeAddress() }],
      ["R4 datum by hash", { datum: "hash" }],
      ["R5 epoch skips ahead", { header: { epoch: next.epoch + 1 } }],
      ["R6 wrong prev_header_hash", { header: { prevHeaderHash: "11".repeat(32) } }],
      ["R7 posted_at not after the previous", { header: { postedAt: cp2.header.postedAt }, from: cp2.header.postedAt }],
      ["R8 a second thread token minted", { mintExtra: true }],
    ];
    for (const [rule, violation] of violations) {
      const error = await nodeRejects(ctx, next, violation);
      expect(error, rule).toMatch(NODE_SCRIPT_FAILURE);
    }
    expect((await viaRef.readState()).header).toEqual(cp2.header);

    const onChain = (await viaRef.readState()).header;
    const proof = await proveMembership(cp2.state, "biz-salon", "mem-njeri");
    expect(verifyMembership(onChain.stateRoot, proof)).toBe(true);
    const forged = { ...proof, membership: { ...proof.membership, value: { balance: 9 } } };
    expect(verifyMembership(onChain.stateRoot, forged)).toBe(false);
    expect(verifyMembership(cp1.header.stateRoot, proof)).toBe(false);
  }, 900_000);
});
