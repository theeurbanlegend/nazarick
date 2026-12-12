import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { config as loadDotenv } from "dotenv";
import {
  type BuiltTx,
  deserializeAddress,
  MeshWallet,
  type NetworkInput,
  TxBuilder,
  YaciProvider,
} from "@meshsdk/core";
import { beforeAll, describe, expect, it } from "vitest";

import { hasBundledBlueprint, type OutRef } from "./chain.js";
import { deployCore, registerScriptStake } from "./cip113-core/deploy.js";
import { launchIssuerSettings } from "./ledger-chain.js";
import { resolveNetwork, waitForTx } from "./node.js";
import { type BatchAction, membershipName, POSITION_LOVELACE } from "./points.js";
import {
  BATCH_SCRIPTS,
  type BatchScript,
  type BatchShape,
  PointsBatches,
  type PointsDeployment,
} from "./points-chain.js";
import { settingsRefFor } from "./settings.js";

// The points token end to end on a Yaci devnet: deploy the CIP-113 core,
// register the module, then join, earn and redeem in mixed batches, and check
// that the node refuses every transaction that breaks a rule of
// cardano/spec/loyalty-points.md §6. Runs only when a devnet is live
// (INDEXER_URL) and the blueprint is bundled.
//
// POINTS_MEASURE=<file> also measures batch fees by size and writes them there.

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const measureFile = (process.env.POINTS_MEASURE ?? "").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();

const NODE_SCRIPT_FAILURE = /PlutusFailure/;
// A devnet's epochs are minutes long, and the node cannot place a validity
// bound past the horizon it can forecast.
const TTL_MS = 60_000;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const hash28 = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 56);

const CAMPAIGN = hash28("campaign-a");
const OTHER_CAMPAIGN = hash28("campaign-b");
const customer = (n: number | string) => hash28(`customer-${n}`);

// Event ids are uuids in the backend, so the measured sizes include them.
const action = (owner: string, delta: bigint, campaignTag = CAMPAIGN): BatchAction => ({
  owner,
  campaignTag,
  delta,
  eventIds: [randomUUID()],
});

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
    for (let tries = 0; (await provider.fetchAddressUTxOs(address)).length < i + 1; tries++) {
      if (tries > 60) throw new Error("timed out waiting for the faucet");
      await wait(1000);
    }
  }
  return wallet;
}

// Fixed budgets, so a transaction a script refuses can still be built and
// handed to the node. The control case shows a valid batch fits them.
const FIXED_BUDGET = (script: BatchScript) =>
  script === "mintingLogic"
    ? { mem: 3_500_000, steps: 1_200_000_000 }
    : script === "programmableLogicBase"
      ? { mem: 300_000, steps: 100_000_000 }
      : { mem: 1_000_000, steps: 400_000_000 };

type Ctx = {
  provider: YaciProvider;
  network: NetworkInput;
  issuer: MeshWallet;
  points: PointsBatches;
};

async function send(ctx: Ctx, built: BuiltTx): Promise<string> {
  await built.sign();
  try {
    await built.submit();
  } catch (e) {
    // The node's own reason is on the cause; the message is Mesh's summary.
    throw new Error(`${(e as Error).message}\n${String((e as Error & { cause?: unknown }).cause ?? "")}`);
  }
  await waitForTx(ctx.provider, built.txHash);
  return built.txHash;
}

async function sendBatch(ctx: Ctx, actions: BatchAction[], maxActions?: number) {
  const batch = await ctx.points.buildBatchTx(actions, { maxActions, ttlMs: TTL_MS });
  if (!batch.built) throw new Error("the batch needed no transaction");
  await send(ctx, batch.built);
  return batch;
}

async function buildFixed(ctx: Ctx, shape: BatchShape, wallet = ctx.issuer): Promise<BuiltTx> {
  const { pubKeyHash } = deserializeAddress(await wallet.getChangeAddress());
  const parts = await ctx.points.partsFor(shape, { budget: FIXED_BUDGET, signer: pubKeyHash });
  const builder = new TxBuilder({ network: ctx.network, provider: ctx.provider, evaluator: null });
  const built = await builder.build(parts, { payer: wallet });
  await built.sign();
  return built;
}

/** Submits a batch that breaks one rule: the node must refuse it. Returns its reason. */
async function nodeRejects(ctx: Ctx, shape: BatchShape, wallet?: MeshWallet): Promise<string> {
  const built = await buildFixed(ctx, shape, wallet);
  try {
    await built.submit();
  } catch (e) {
    // The node's own reason is on the cause; the message is Mesh's summary.
    return String((e as Error & { cause?: unknown }).cause ?? e);
  }
  throw new Error("the node accepted a batch that breaks a rule");
}

(canRun ? describe : describe.skip)("Points token on a Yaci devnet", () => {
  let ctx: Ctx;
  let stranger: MeshWallet;

  const points = (n: number | string, tag = CAMPAIGN) =>
    ctx.points.readHolding(customer(n), tag).then((p) => p?.points ?? null);

  /** A valid shape over two existing positions: customer 1 earns 10, customer 4 redeems 5. */
  async function baseShape(): Promise<BatchShape> {
    const actions = [action(customer(1), 10n), action(customer(4), -5n)];
    const positions = await ctx.points.readHoldings(actions);
    const batch = await ctx.points.buildBatchTx(actions, { ttlMs: TTL_MS });
    return ctx.points.shapeOf(batch.plan, positions);
  }

  const unit = (name: string) => ctx.points.unit(name);
  const withPoints = (value: BatchShape["outputs"][number]["value"], quantity: bigint) =>
    value.map((a) => (a.unit === unit(CAMPAIGN) ? { ...a, quantity: quantity.toString() } : a));

  beforeAll(async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const issuer = await fundedWallet(provider, ["10000", "10000", "10000", "10000", "10000", "10000", "10"]);
    stranger = await fundedWallet(provider, ["1000", "10"]);
    const network = await resolveNetwork(
      { network: "preview", networkId: 0, provider: { kind: "yaci", url: indexerUrl, adminUrl }, mnemonic: [] },
      provider,
    );
    const input = { provider, network, wallet: issuer };
    const balance = async () =>
      (await provider.fetchAddressUTxOs(await issuer.getChangeAddress())).reduce(
        (sum, u) => sum + BigInt(u.output.amount.find((a) => a.unit === "lovelace")!.quantity),
        0n,
      );
    const funded = await balance();
    const spent: Record<string, string> = {};
    let last = funded;
    const mark = async (step: string) => {
      const now = await balance();
      spent[step] = (last - now).toString();
      last = now;
    };

    const launch = await launchIssuerSettings(input);
    await launch.built.sign();
    await launch.built.submit();
    await waitForTx(provider, launch.built.txHash);

    await mark("settings");
    const { record } = await deployCore(input);
    await mark("core");
    let deployment: PointsDeployment = { core: record, settings: settingsRefFor(launch.deployment, 0) };
    let token = new PointsBatches({ ...input, deployment });
    ctx = { provider, network, issuer, points: token };

    for (const hash of [
      token.module.mintingLogicHash,
      token.module.thirdPartyLogicHash,
      token.module.transferLogicHash,
    ]) {
      await registerScriptStake(input, hash);
    }
    await mark("moduleStake");
    await send(ctx, await token.buildRegisterTx());
    expect(await token.registryNode()).toBeDefined();
    await mark("register");

    const referenceScripts: Partial<Record<BatchScript, OutRef>> = {};
    for (const name of BATCH_SCRIPTS) {
      const txHash = await send(ctx, await token.buildReferenceScriptTx(name));
      const stored = (await provider.fetchUTxOs(txHash)).find((u) => u.output.scriptRef);
      referenceScripts[name] = { txHash, outputIndex: stored!.input.outputIndex };
    }
    await mark("referenceScripts");
    spent.total = (funded - last).toString();
    console.log("[deploy-cost]", JSON.stringify(spent));
    deployment = { ...deployment, referenceScripts };
    token = new PointsBatches({ ...input, deployment });
    ctx = { ...ctx, points: token };
  }, 900_000);

  it("creates positions in one batch, with and without points", async () => {
    const batch = await sendBatch(ctx, [
      action(customer(1), 100n),
      action(customer(2), 50n),
      action(customer(3), 0n),
    ]);
    expect(batch.plan.joins).toHaveLength(3);
    expect(await points(1)).toBe(100n);
    expect(await points(2)).toBe(50n);
    expect(await points(3)).toBe(0n);
    const position = await ctx.points.readHolding(customer(3), CAMPAIGN);
    expect(position!.lovelace).toBe(POSITION_LOVELACE);
    expect(await points(9)).toBeNull();
  }, 300_000);

  it("mixes a join, earns and a redemption, one net change per position", async () => {
    const batch = await sendBatch(ctx, [
      action(customer(4), 10n),
      action(customer(1), 20n),
      action(customer(2), -20n),
      action(customer(1), 10n),
      action(customer(3), 5n),
      action(customer(1), 7n, OTHER_CAMPAIGN),
    ]);
    expect(batch.plan.joins.map((j) => j.owner).sort()).toEqual([customer(1), customer(4)].sort());
    expect(batch.plan.changes).toHaveLength(3);
    expect(batch.plan.changes.find((c) => c.owner === customer(1))!.eventIds).toHaveLength(2);
    expect(await points(1)).toBe(130n);
    expect(await points(2)).toBe(30n);
    expect(await points(3)).toBe(5n);
    expect(await points(4)).toBe(10n);
    expect(await points(1, OTHER_CAMPAIGN)).toBe(7n);

    // The batch names its events on chain: ids only.
    const metadata = JSON.stringify(await ctx.provider.get(`txs/${batch.built!.txHash}/metadata`));
    for (const id of [...batch.plan.joins, ...batch.plan.changes].flatMap((entry) => entry.eventIds)) {
      expect(metadata).toContain(`jp:evt:${id}`);
    }
  }, 300_000);

  it("keeps a position through a full redemption and tops it up again", async () => {
    await sendBatch(ctx, [action(customer(2), -30n)]);
    const emptied = await ctx.points.readHolding(customer(2), CAMPAIGN);
    expect(emptied!.points).toBe(0n);
    expect(emptied!.utxo.output.amount.map((a) => a.unit).sort()).toEqual(
      ["lovelace", unit(membershipName(CAMPAIGN))].sort(),
    );
    await sendBatch(ctx, [action(customer(2), 7n)]);
    expect(await points(2)).toBe(7n);
  }, 300_000);

  it("sends nothing for changes that cancel, and holds one back when the mint would be empty", async () => {
    const cancelled = await ctx.points.buildBatchTx([action(customer(1), 5n), action(customer(1), -5n)], {
      ttlMs: TTL_MS,
    });
    expect(cancelled.built).toBeNull();
    expect(cancelled.plan.unchanged).toHaveLength(2);

    const netZero = await ctx.points.buildBatchTx([action(customer(1), 5n), action(customer(4), -5n)], {
      ttlMs: TTL_MS,
    });
    expect(netZero.plan.changes).toHaveLength(1);
    expect(netZero.plan.deferred).toHaveLength(1);

    const overdrawn = await ctx.points.buildBatchTx([action(customer(4), -1000n)], { ttlMs: TTL_MS });
    expect(overdrawn.built).toBeNull();
    expect(overdrawn.plan.rejected).toEqual([
      { eventIds: [expect.any(String)], reason: "INSUFFICIENT_POINTS" },
    ]);

    const capped = await ctx.points.buildBatchTx(
      [action(customer(1), 1n), action(customer(2), 1n), action(customer(3), 1n)],
      { maxActions: 2, ttlMs: TTL_MS },
    );
    expect(capped.plan.changes).toHaveLength(2);
    expect(capped.plan.deferred).toHaveLength(1);
  }, 300_000);

  describe("the node refuses", () => {
    it("a net mint above the sum of the position changes", async () => {
      const shape = await baseShape();
      expect(shape.mint).toEqual({ [CAMPAIGN]: 5n });
      // 15 is the gross earn, 10 the earn alone. The surplus has nowhere to go
      // but an output that is not a position.
      for (const minted of [6n, 10n, 15n]) {
        expect(await nodeRejects(ctx, { ...shape, mint: { [CAMPAIGN]: minted } })).toMatch(NODE_SCRIPT_FAILURE);
      }
    }, 300_000);

    it("no transaction at all for a net mint below the sum", async () => {
      const shape = await baseShape();
      for (const minted of [4n, -5n]) {
        await expect(buildFixed(ctx, { ...shape, mint: { [CAMPAIGN]: minted } })).rejects.toThrow(/missing/);
      }
    }, 300_000);

    it("a mint with nothing to show for it", async () => {
      const shape = await baseShape();
      expect(
        await nodeRejects(ctx, { ...shape, mint: { ...shape.mint, [OTHER_CAMPAIGN]: 1n } }),
      ).toMatch(NODE_SCRIPT_FAILURE);
    }, 300_000);

    it("one output standing for two positions", async () => {
      const shape = await baseShape();
      const [first, second] = shape.outputs;
      const merged = withPoints(first!.value, 145n);
      expect(
        await nodeRejects(ctx, { ...shape, outputs: [{ ...first!, value: merged }], mint: { [CAMPAIGN]: 5n } }),
      ).toMatch(NODE_SCRIPT_FAILURE);
      expect(second).toBeDefined();
    }, 300_000);

    it("a position moved to another owner", async () => {
      const shape = await baseShape();
      const moved = shape.outputs.map((o, i) =>
        i === 0 ? { ...o, address: ctx.points.positionAddress(customer("thief")) } : o,
      );
      expect(await nodeRejects(ctx, { ...shape, outputs: moved })).toMatch(NODE_SCRIPT_FAILURE);
    }, 300_000);

    it("a spent position left unchanged", async () => {
      const shape = await baseShape();
      const spent = shape.spends[0]!;
      const unchanged = shape.outputs.map((o, i) => (i === 0 ? { ...o, value: spent.output.amount } : o));
      const held = BigInt(spent.output.amount.find((a) => a.unit === unit(CAMPAIGN))?.quantity ?? "0");
      const now = BigInt(shape.outputs[0]!.value.find((a) => a.unit === unit(CAMPAIGN))?.quantity ?? "0");
      const mint = { [CAMPAIGN]: shape.mint[CAMPAIGN]! - (now - held) };
      expect(await nodeRejects(ctx, { ...shape, outputs: unchanged, mint })).toMatch(NODE_SCRIPT_FAILURE);
    }, 300_000);

    it("a position that loses lovelace", async () => {
      const shape = await baseShape();
      const poorer = shape.outputs.map((o, i) =>
        i === 0
          ? {
              ...o,
              value: o.value.map((a) =>
                a.unit === "lovelace" ? { ...a, quantity: (BigInt(a.quantity) - 10_000n).toString() } : a,
              ),
            }
          : o,
      );
      expect(await nodeRejects(ctx, { ...shape, outputs: poorer })).toMatch(NODE_SCRIPT_FAILURE);
    }, 300_000);

    it("points leaving the PLB", async () => {
      const shape = await baseShape();
      const outside = {
        address: await ctx.issuer.getChangeAddress(),
        value: [
          { unit: "lovelace", quantity: "2000000" },
          { unit: unit(CAMPAIGN), quantity: "9" },
        ],
      };
      expect(
        await nodeRejects(ctx, {
          ...shape,
          outputs: [...shape.outputs, outside],
          mint: { [CAMPAIGN]: shape.mint[CAMPAIGN]! + 9n },
        }),
      ).toMatch(NODE_SCRIPT_FAILURE);
    }, 300_000);

    it("a join without its membership unit, or with two", async () => {
      const shape = await baseShape();
      const join = (membership: bigint) => ({
        address: ctx.points.positionAddress(customer("new")),
        value: [
          { unit: "lovelace", quantity: POSITION_LOVELACE.toString() },
          ...(membership > 0n ? [{ unit: unit(membershipName(CAMPAIGN)), quantity: membership.toString() }] : []),
          { unit: unit(CAMPAIGN), quantity: "9" },
        ],
      });
      for (const membership of [0n, 2n]) {
        const mint = { ...shape.mint, [CAMPAIGN]: shape.mint[CAMPAIGN]! + 9n };
        if (membership > 0n) mint[membershipName(CAMPAIGN)] = membership;
        expect(
          await nodeRejects(ctx, { ...shape, outputs: [...shape.outputs, join(membership)], mint }),
        ).toMatch(NODE_SCRIPT_FAILURE);
      }
    }, 300_000);

    it("joins out of order, or one customer joining twice", async () => {
      const shape = await baseShape();
      const join = (who: string) => ({
        address: ctx.points.positionAddress(customer(who)),
        value: [
          { unit: "lovelace", quantity: POSITION_LOVELACE.toString() },
          { unit: unit(membershipName(CAMPAIGN)), quantity: "1" },
        ],
      });
      const [low, high] = ["x", "y"].sort((a, b) => (customer(a) < customer(b) ? -1 : 1));
      const mint = { ...shape.mint, [membershipName(CAMPAIGN)]: 2n };
      for (const joins of [
        [join(high!), join(low!)],
        [join(low!), join(low!)],
      ]) {
        expect(await nodeRejects(ctx, { ...shape, outputs: [...shape.outputs, ...joins], mint })).toMatch(
          NODE_SCRIPT_FAILURE,
        );
      }
      // The same two joins in order are fine: the rejection above is the order.
      const built = await buildFixed(ctx, { ...shape, outputs: [...shape.outputs, join(low!), join(high!)], mint });
      await built.submit();
      await waitForTx(ctx.provider, built.txHash);
    }, 300_000);

    it("a second position for a customer who has one", async () => {
      const shape = await baseShape();
      const owner = customer(1);
      const duplicate = {
        address: ctx.points.positionAddress(owner),
        value: [
          { unit: "lovelace", quantity: POSITION_LOVELACE.toString() },
          { unit: unit(membershipName(CAMPAIGN)), quantity: "1" },
        ],
      };
      expect(
        await nodeRejects(ctx, {
          ...shape,
          outputs: [...shape.outputs, duplicate],
          mint: { ...shape.mint, [membershipName(CAMPAIGN)]: 1n },
        }),
      ).toMatch(NODE_SCRIPT_FAILURE);
    }, 300_000);

    it("a membership unit burned or stripped from its position", async () => {
      const shape = await baseShape();
      const stripped = shape.outputs.map((o, i) =>
        i === 0 ? { ...o, value: o.value.filter((a) => a.unit !== unit(membershipName(CAMPAIGN))) } : o,
      );
      expect(
        await nodeRejects(ctx, {
          ...shape,
          outputs: stripped,
          mint: { ...shape.mint, [membershipName(CAMPAIGN)]: -1n },
        }),
      ).toMatch(NODE_SCRIPT_FAILURE);
    }, 300_000);

    it("a batch the issuer did not sign", async () => {
      const shape = await baseShape();
      expect(await nodeRejects(ctx, shape, stranger)).toMatch(NODE_SCRIPT_FAILURE);
    }, 300_000);

    it("but accepts the same batch when it follows the rules", async () => {
      const shape = await baseShape();
      const built = await buildFixed(ctx, shape);
      await built.submit();
      await waitForTx(ctx.provider, built.txHash);
      expect(await points(4)).not.toBeNull();
    }, 300_000);
  });

  (measureFile ? it : it.skip)(
    "measures batch fees by size",
    async () => {
      const rows: Record<string, unknown>[] = [];
      const measure = async (kind: string, n: number, actions: BatchAction[], submit: boolean) => {
        const batch = await ctx.points.buildBatchTx(actions, { maxActions: n, ttlMs: TTL_MS });
        const built = batch.built!;
        await built.sign();
        const row = {
          kind,
          n,
          fee: Number(built.fee),
          bytes: built.tx.length / 2,
          mem: Number(built.exUnits.mem),
          steps: Number(built.exUnits.steps),
          submitted: submit,
        };
        if (submit) {
          await built.submit();
          await waitForTx(ctx.provider, built.txHash);
        }
        rows.push(row);
        console.log("[measure]", JSON.stringify(row));
        return row;
      };
      const tryMeasure = async (kind: string, n: number, actions: BatchAction[]) => {
        try {
          return await measure(kind, n, actions, false);
        } catch (e) {
          console.log("[measure]", kind, n, "does not fit:", String((e as Error).message).slice(0, 300));
          return null;
        }
      };
      const largest = async (kind: string, make: (n: number) => BatchAction[], low: number, high: number) => {
        // `low` fits and `high` does not.
        while (high - low > 1) {
          const mid = Math.floor((low + high) / 2);
          if (await tryMeasure(kind, mid, make(mid))) low = mid;
          else high = mid;
        }
        return low;
      };

      const POOL = 100;
      const member = (i: number) => customer(`m${i}`);
      const joins = (from: number, n: number) =>
        Array.from({ length: n }, (_, i) => action(member(from + i), 100n));
      const earns = (n: number) => Array.from({ length: n }, (_, i) => action(member(i), 3n));
      const mixed = (n: number) =>
        Array.from({ length: n }, (_, i) => action(member(i), i % 2 === 0 ? 4n : -2n));

      // Joins: measure the sizes asked for, then fill the pool of positions.
      for (const n of [1, 10, 25]) await measure("join", n, joins(1000 + n * 100, n), false);
      let joinMax = 25;
      for (const n of [40, 60, 80, 100, 130, 160]) {
        if (!(await tryMeasure("join", n, joins(5000, n)))) {
          joinMax = await largest("join", (k) => joins(5000, k), joinMax, n);
          break;
        }
        joinMax = n;
      }
      const step = Math.min(joinMax, 40);
      for (let from = 0; from < POOL; from += step) {
        await measure("join", Math.min(step, POOL - from), joins(from, Math.min(step, POOL - from)), true);
      }

      for (const [kind, make] of [
        ["earn", earns],
        ["mixed", mixed],
      ] as const) {
        let max = 0;
        for (const n of [1, 10, 20, 25, 30, 35, 40, 50, 60, 80, 100]) {
          if (!(await tryMeasure(kind, n, make(n)))) {
            max = await largest(kind, make, max, n);
            break;
          }
          max = n;
        }
        // The largest batch is sent, to show the node takes it.
        await measure(kind, max, make(max), true);
        rows.push({ kind, max });
      }

      mkdirSync(dirname(measureFile), { recursive: true });
      writeFileSync(measureFile, `${JSON.stringify(rows, null, 2)}\n`);
    },
    1_800_000,
  );
});
