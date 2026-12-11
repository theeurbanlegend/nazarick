// PRESERVED PREFLIGHT TEST (CIP-113 positions design, superseded 11 Dec 2026 by
// cardano/spec/ledger-checkpoints.md). Kept as the record behind the measurements
// in cardano/devnet/test/results/. Not run by `just test`.
//
// Dependencies: the contracts-library MeshJS e2e harness, which is not part of the
// published @contracts-library/meshjs package: ../src/cip113/deploy (deployCore)
// and ../src/devnet (fundedAccount, buildWith, signAndSubmit, ...). Source:
// github.com/input-output-hk/contracts-library, offchain/meshjs/e2e/src, commit
// 34747a1 (Apache-2.0). To re-run, copy this file into that harness's test/ folder.
// Results are written to $PREFLIGHT_RESULTS_DIR (default: ./results).

/**
 * PREFLIGHT ROUND 2 (throwaway): membership token + batching, CORE-ONLY lower
 * bound (module logic is native: minting_logic = sig(issuer),
 * third_party_logic = all[sig(issuer)], transfer_logic = all[]).
 *
 * Results are flushed to cip113-spike/preflight2-results.json after each test.
 */

import { writeFileSync } from "node:fs";

import {
  applyScript,
  baseSpendRedeemer,
  compareWithdrawalKeys,
  credentialToData,
  issuanceLogicRedeemer,
  issuanceMintRedeemer,
  plbAddress,
  type RegistryNode,
  registryInsertRedeemer,
  registryNodeToData,
  scriptAddressOf,
  scriptHashOf,
  thirdPartyAct,
  thirdPartyRedeemer,
  type WithdrawalKey,
  withdrawalIndexOf,
} from "@contracts-library/meshjs";
import {
  type Asset,
  CachedFetcher,
  guard,
  mConStr0,
  mint,
  type NativeScript,
  output,
  type PartEntry,
  type PlutusScript,
  referenceInput,
  resolveNativeScriptHash,
  spend,
  type UTxO,
  withdrawal,
} from "@meshsdk/core";
import { blake2b, deserializeTx } from "@meshsdk/core-cst";
import { beforeAll, describe, expect, it } from "vitest";

import { type Deployment, deployCore } from "../src/cip113/deploy";
import {
  type Account,
  buildWith,
  fundedAccount,
  makeProvider,
  REACHABLE,
  registerStakeCredential,
  STORE_URL,
  waitForTx,
} from "../src/devnet";

const SPIKE_DIR = process.env.PREFLIGHT_RESULTS_DIR ?? "./results";
const RESULTS_FILE = `${SPIKE_DIR}/preflight2-results.json`;
const POSITION_DATUM = mConStr0([]);

// biome-ignore lint/suspicious/noExplicitAny: spike results bag
const RESULTS: Record<string, any> = { label: "CORE-ONLY LOWER BOUND (native module logic)" };
const flush = () => writeFileSync(RESULTS_FILE, JSON.stringify(RESULTS, null, 2));
const log = (...a: unknown[]) => console.log("[pf2]", ...a);
const errMsg = (e: unknown) =>
  String((e as Error)?.message ?? e)
    .replace(/\s+/g, " ")
    .slice(0, 900);

const h224 = (s: string) =>
  blake2b.hash(Buffer.from(s).toString("hex") as never, 28) as unknown as string;
const placeholder = (customerId: string) => h224(`spike-salt${customerId}`);

/** Campaign tags (28 bytes each) and their asset names. */
const CAMPAIGNS = [h224("campaign-A"), h224("campaign-B")];
const pointsName = (tag: string) => tag;
const memberName = (tag: string) => `${tag}6d`;

interface Analysis {
  fee: string;
  sizeBytes: number;
  mem: string;
  steps: string;
  byScript: Record<string, { count: number; mem: string; steps: string }>;
}

describe.skipIf(!REACHABLE)("CIP-113 preflight round 2 (core-only lower bound)", () => {
  let provider: ReturnType<typeof makeProvider>;
  let d: Deployment;
  let issuer: Account;
  let limits: { max_tx_size: number; max_tx_ex_mem: string; max_tx_ex_steps: string; max_val_size: string };
  let mintLogic: NativeScript;
  let tpLogic: NativeScript;
  let mintLogicHash: string;
  let tpLogicHash: string;
  let xferLogicHash: string;
  let issuanceMint: PlutusScript;
  let cipPolicy: string;
  let node: UTxO;
  let custCounter = 0;

  /** Live positions: placeholder owner -> current UTxO. */
  const pool = new Map<string, UTxO>();

  // ------------------------------------------------------------ helpers

  const clearCache = () => CachedFetcher.wrap(provider).clearVolatile();

  async function addrUtxos(address: string): Promise<UTxO[]> {
    clearCache();
    return provider.fetchAddressUTxOs(address);
  }

  async function build(parts: PartEntry[]): Promise<string> {
    return buildWith(provider, issuer, parts);
  }

  async function sendSigned(tx: string): Promise<{ hash: string; signed: string }> {
    const signed = await issuer.wallet.signTx(tx, true);
    try {
      return { hash: await provider.submitTx(signed), signed };
    } finally {
      clearCache();
    }
  }

  async function submit(parts: PartEntry[]): Promise<{ hash: string; signed: string }> {
    const r = await sendSigned(await build(parts));
    await waitForTx(provider, r.hash);
    clearCache();
    return r;
  }

  function qty(u: UTxO, unit: string): bigint {
    return BigInt(u.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");
  }

  /** The withdrawal script credentials of a third-party batch, ledger-sorted. */
  function tpWithdrawals(): { hash: string; name: string }[] {
    const named = [
      { hash: d.core.programmableLogicGlobalHash, name: "PLG" },
      { hash: d.core.thirdPartyHash, name: "core_third_party" },
      { hash: tpLogicHash, name: "tp_logic(native)" },
      { hash: mintLogicHash, name: "mint_logic(native)" },
      { hash: d.core.issuanceLogicHash, name: "issuance_logic" },
    ];
    return named.sort((a, b) =>
      compareWithdrawalKeys({ hash: a.hash, isScript: true }, { hash: b.hash, isScript: true }),
    );
  }

  function analyze(signed: string, rewardNames: string[]): Analysis {
    const tx = deserializeTx(signed);
    const reds = tx.witnessSet().redeemers()?.values() ?? [];
    const by: Record<string, { count: number; mem: bigint; steps: bigint }> = {};
    let mem = 0n;
    let steps = 0n;
    for (const r of reds) {
      const tag = Number(r.tag());
      const idx = Number(r.index());
      const name =
        tag === 0 ? "PLB_spend" : tag === 1 ? "issuance_mint" : tag === 3 ? (rewardNames[idx] ?? `reward#${idx}`) : `tag${tag}#${idx}`;
      const eu = r.exUnits();
      const m = BigInt(eu.mem());
      const s = BigInt(eu.steps());
      by[name] ??= { count: 0, mem: 0n, steps: 0n };
      by[name].count++;
      by[name].mem += m;
      by[name].steps += s;
      mem += m;
      steps += s;
    }
    return {
      fee: tx.body().fee().toString(),
      sizeBytes: signed.length / 2,
      mem: mem.toString(),
      steps: steps.toString(),
      byScript: Object.fromEntries(
        Object.entries(by).map(([k, v]) => [k, { count: v.count, mem: v.mem.toString(), steps: v.steps.toString() }]),
      ),
    };
  }

  function issuanceParts(assets: Record<string, bigint>): PartEntry[] {
    return [
      mint.plutus({
        script: issuanceMint,
        redeemer: { data: (tx) => issuanceMintRedeemer(tx.referenceInput(d.refs.protocolParams)) },
        assets,
      }),
      withdrawal.native({ script: mintLogic, amount: 0n }),
      withdrawal.plutus({
        script: d.core.issuanceLogic,
        redeemer: {
          data: (tx) => issuanceLogicRedeemer([{ policy: cipPolicy, index: tx.referenceInput(node), proof: "ref" }]),
        },
        amount: 0n,
      }),
    ];
  }

  interface T1 {
    owner: string;
    campaign: string;
    points: bigint;
    lovelace?: bigint;
  }
  interface T2 {
    position: UTxO;
    /** Points delta on the position's campaign (negative = burn). */
    delta: bigint;
  }

  function campaignOf(u: UTxO): string {
    const a = u.output.amount.find((x) => x.unit.startsWith(cipPolicy) && x.unit.length === 56 + 56);
    const m = u.output.amount.find((x) => x.unit.startsWith(cipPolicy) && x.unit.length === 56 + 58);
    if (a) return a.unit.slice(56);
    if (m) return m.unit.slice(56, 56 + 56);
    throw new Error("position holds no campaign asset");
  }

  function t1Output(t: T1, label?: string): PartEntry {
    const value: Asset[] = [
      { unit: cipPolicy + memberName(t.campaign), quantity: "1" },
      { unit: cipPolicy + pointsName(t.campaign), quantity: t.points.toString() },
    ];
    if (t.lovelace !== undefined) value.unshift({ unit: "lovelace", quantity: t.lovelace.toString() });
    return output({
      label,
      address: plbAddress(d, t.owner),
      value,
      datum: { type: "inline", data: POSITION_DATUM },
    });
  }

  /**
   * One batch: T2 actions (third-party spends, paired outputs in ledger input
   * order) and T1 joins (new PLB outputs placed before / after / between the
   * paired block), one issuance mint, one core third-party withdrawal.
   */
  function batchParts(t2: T2[], t1: T1[], placement: "after" | "before" | "between" = "after"): PartEntry[] {
    const assets: Record<string, bigint> = {};
    const add = (name: string, q: bigint) => {
      assets[name] = (assets[name] ?? 0n) + q;
      if (assets[name] === 0n) delete assets[name];
    };
    for (const t of t1) {
      add(memberName(t.campaign), 1n);
      add(pointsName(t.campaign), t.points);
    }
    const sorted = [...t2].sort((a, b) => {
      const ha = a.position.input.txHash;
      const hb = b.position.input.txHash;
      if (ha !== hb) return ha < hb ? -1 : 1;
      return a.position.input.outputIndex - b.position.input.outputIndex;
    });
    const paired: PartEntry[] = sorted.map((t, i) => {
      const camp = campaignOf(t.position);
      const unit = cipPolicy + pointsName(camp);
      add(pointsName(camp), t.delta);
      const newQ = qty(t.position, unit) + t.delta;
      const value: Asset[] = t.position.output.amount
        .filter((a) => a.unit !== unit)
        .concat(newQ > 0n ? [{ unit, quantity: newQ.toString() }] : []);
      return output({
        label: `p${i}`,
        address: t.position.output.address,
        value,
        datum: { type: "inline", data: POSITION_DATUM },
      });
    });
    const joins = t1.map((t) => t1Output(t));
    let outs: PartEntry[];
    if (placement === "before") outs = [...joins, ...paired];
    else if (placement === "between") outs = [...paired.slice(0, 1), ...joins, ...paired.slice(1)];
    else outs = [...paired, ...joins];

    const parts: PartEntry[] = [guard.pubKey({ keyHash: issuer.keyHash })];
    if (sorted.length > 0) {
      const keys: WithdrawalKey[] = tpWithdrawals().map((w) => ({ hash: w.hash, isScript: true }));
      const idx = withdrawalIndexOf(keys, { hash: d.core.programmableLogicGlobalHash, isScript: true });
      for (const t of sorted) {
        parts.push(
          spend.plutus({
            utxo: t.position,
            script: d.core.programmableLogicBase,
            redeemer: { data: (tx) => baseSpendRedeemer(tx.referenceInput(d.refs.protocolParams), idx) },
          }),
        );
      }
      parts.push(
        withdrawal.plutus({ script: d.core.programmableLogicGlobal, redeemer: { data: thirdPartyAct() }, amount: 0n }),
        withdrawal.plutus({
          script: d.core.thirdParty,
          redeemer: { data: (tx) => thirdPartyRedeemer(tx.referenceInput(node), tx.output("p0")) },
          amount: 0n,
        }),
        withdrawal.native({ script: tpLogic, amount: 0n }),
      );
    }
    if (Object.keys(assets).length > 0) parts.push(...issuanceParts(assets));
    parts.push(...outs, referenceInput({ utxo: d.refs.protocolParams }), referenceInput({ utxo: node }));
    return parts;
  }

  /** Withdrawal names (ledger order) for a batch, for analyze(). */
  function rewardNamesFor(hasT2: boolean): string[] {
    if (hasT2) return tpWithdrawals().map((w) => w.name);
    return [
      { hash: mintLogicHash, name: "mint_logic(native)" },
      { hash: d.core.issuanceLogicHash, name: "issuance_logic" },
    ]
      .sort((a, b) => compareWithdrawalKeys({ hash: a.hash, isScript: true }, { hash: b.hash, isScript: true }))
      .map((w) => w.name);
  }

  /** After a confirmed batch, refresh pool entries from its outputs. */
  async function refreshPool(hash: string): Promise<void> {
    clearCache();
    const outs = await provider.fetchUTxOs(hash);
    const plb = d.core.programmableLogicBaseCred.hash;
    for (const o of outs) {
      if (!o.output.amount.some((a) => a.unit.startsWith(cipPolicy))) continue;
      for (const [owner] of pool) {
        if (o.output.address === plbAddress(d, owner)) pool.set(owner, o);
      }
      void plb;
    }
  }

  function newJoins(k: number, points = 100n): T1[] {
    return Array.from({ length: k }, () => {
      const id = `cust-${custCounter++}`;
      return { owner: placeholder(id), campaign: CAMPAIGNS[custCounter % 2], points };
    });
  }

  async function runBatch(t2: T2[], t1: T1[], placement: "after" | "before" | "between" = "after") {
    const t0 = Date.now();
    const tx = await build(batchParts(t2, t1, placement));
    const { hash, signed } = await sendSigned(tx);
    await waitForTx(provider, hash);
    for (const j of t1) pool.set(j.owner, undefined as unknown as UTxO);
    await refreshPool(hash);
    return { hash, a: analyze(signed, rewardNamesFor(t2.length > 0)), ms: Date.now() - t0 };
  }

  /** Make sure the pool holds at least `k` positions (T1-only batches of 25). */
  async function ensurePool(k: number): Promise<void> {
    while (pool.size < k) {
      const joins = newJoins(Math.min(25, k - pool.size));
      await runBatch([], joins);
    }
  }

  function poolPositions(k: number): UTxO[] {
    const all = [...pool.values()].filter(Boolean);
    if (all.length < k) throw new Error(`pool has ${all.length} < ${k}`);
    return all.slice(0, k);
  }

  const median = (xs: bigint[]) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[Math.floor(xs.length / 2)];

  /** Least-squares fee = F + m*n over (n, fee) points. */
  function fit(points: { n: number; fee: bigint }[]) {
    const N = points.length;
    const sx = points.reduce((s, p) => s + p.n, 0);
    const sy = points.reduce((s, p) => s + Number(p.fee), 0);
    const sxx = points.reduce((s, p) => s + p.n * p.n, 0);
    const sxy = points.reduce((s, p) => s + p.n * Number(p.fee), 0);
    const m = (N * sxy - sx * sy) / (N * sxx - sx * sx);
    const F = (sy - m * sx) / N;
    return { F: Math.round(F), m: Math.round(m) };
  }

  // ------------------------------------------------------------ setup

  beforeAll(async () => {
    provider = makeProvider();
    limits = (await (await fetch(`${STORE_URL}epochs/latest/parameters`)).json()) as typeof limits;
    RESULTS.protocolLimits = {
      max_tx_size: limits.max_tx_size,
      max_tx_ex_mem: limits.max_tx_ex_mem,
      max_tx_ex_steps: limits.max_tx_ex_steps,
      max_val_size: limits.max_val_size,
    };
    const corePayer = await fundedAccount(provider, [20_000, 20_000, 20_000, 20_000, 20_000, 20_000, 20_000, 20_000]);
    d = await deployCore(provider, corePayer);
    issuer = await fundedAccount(provider, [20_000, 20_000, 20_000, 20_000]);

    mintLogic = { type: "sig", keyHash: issuer.keyHash };
    tpLogic = { type: "all", scripts: [{ type: "sig", keyHash: issuer.keyHash }] };
    const xferLogic: NativeScript = { type: "all", scripts: [] };
    mintLogicHash = resolveNativeScriptHash(mintLogic);
    tpLogicHash = resolveNativeScriptHash(tpLogic);
    xferLogicHash = resolveNativeScriptHash(xferLogic);
    for (const h of [mintLogicHash, tpLogicHash, xferLogicHash]) await registerStakeCredential(provider, issuer, h);
    issuanceMint = applyScript(d.issuanceMintCode, [credentialToData({ kind: "script", hash: mintLogicHash }), d.core.paramsPolicy]);
    cipPolicy = scriptHashOf(issuanceMint);

    const origin: RegistryNode = {
      key: "",
      next: "ff".repeat(30),
      mintingLogic: { kind: "key", hash: "" },
      transferLogic: { kind: "key", hash: "" },
      thirdPartyLogic: { kind: "key", hash: "" },
      unfrackingLogic: { kind: "key", hash: "" },
      globalStateCs: "",
    };
    const newNode: RegistryNode = {
      key: cipPolicy,
      next: origin.next,
      mintingLogic: { kind: "script", hash: mintLogicHash },
      transferLogic: { kind: "script", hash: xferLogicHash },
      thirdPartyLogic: { kind: "script", hash: tpLogicHash },
      unfrackingLogic: { kind: "key", hash: "" },
      globalStateCs: "",
    };
    const nodeAddr = scriptAddressOf(d.core.registryNodeCs, 0);
    const { hash } = await submit([
      guard.pubKey({ keyHash: issuer.keyHash }),
      spend.plutus({ utxo: d.refs.originNode, script: d.core.registry, redeemer: { data: mConStr0([]) } }),
      mint.plutus({
        script: d.core.registry,
        redeemer: { data: registryInsertRedeemer(cipPolicy, { kind: "script", hash: mintLogicHash }) },
        assets: { [cipPolicy]: 1n },
      }),
      withdrawal.native({ script: mintLogic, amount: 0n }),
      ...[{ ...origin, next: cipPolicy }, newNode].map((n) =>
        output({
          address: nodeAddr,
          value: [
            { unit: "lovelace", quantity: "2000000" },
            { unit: d.core.registryNodeCs + n.key, quantity: "1" },
          ],
          datum: { type: "inline", data: registryNodeToData(n) },
        }),
      ),
      referenceInput({ utxo: d.refs.cborHex }),
    ]);
    clearCache();
    node = (await provider.fetchUTxOs(hash)).find((o) =>
      o.output.amount.some((a) => a.unit === d.core.registryNodeCs + cipPolicy),
    )!;
    RESULTS.setup = { cipPolicy, registryInsert: hash, campaigns: CAMPAIGNS, issuer: issuer.keyHash };
    log("setup", RESULTS.setup, RESULTS.protocolLimits);
    flush();
  }, 900_000);

  // ------------------------------------------------------------ 7b

  describe("7b. batch cost", () => {
    it("7b-placement: where can T1 outputs sit relative to the paired block", async () => {
      await ensurePool(6);
      const r: Record<string, unknown> = {};
      for (const placement of ["after", "before", "between"] as const) {
        const [a, b] = poolPositions(2);
        try {
          const res = await runBatch(
            [
              { position: a, delta: 5n },
              { position: b, delta: 5n },
            ],
            newJoins(1),
            placement,
          );
          r[placement] = { ok: true, tx: res.hash, fee: res.a.fee };
        } catch (e) {
          r[placement] = { ok: false, error: errMsg(e) };
          clearCache();
        }
      }
      RESULTS.s7b_placement = r;
      log("7b placement", r);
      flush();
    }, 600_000);

    async function series(kind: "allT2" | "mixed") {
      const rows: Record<string, unknown>[] = [];
      const medPoints: { n: number; fee: bigint }[] = [];
      const runOnce = async (n: number) => {
        const nT1 = kind === "mixed" ? Math.floor(n / 2) : 0;
        const nT2 = n - nT1;
        await ensurePool(nT2);
        const t2 = poolPositions(nT2).map((p) => ({ position: p, delta: 3n }));
        return runBatch(t2, newJoins(nT1));
      };
      for (const n of [1, 2, 5, 10, 20]) {
        const runs = [];
        for (let i = 0; i < 3; i++) runs.push(await runOnce(n));
        const fees = runs.map((x) => BigInt(x.a.fee));
        const mid = runs.find((x) => BigInt(x.a.fee) === median(fees))!;
        medPoints.push({ n, fee: median(fees) });
        rows.push({ n, medianFee: median(fees).toString(), fees: fees.map(String), sizeBytes: mid.a.sizeBytes, mem: mid.a.mem, steps: mid.a.steps, byScript: mid.a.byScript, tx: mid.hash });
        log(kind, n, median(fees).toString(), mid.a.sizeBytes, mid.a.mem, mid.a.steps);
        RESULTS[`s7b_${kind}`] = { rows };
        flush();
      }
      // Beyond 20: grow until a limit hits (build-only probe; submit successes).
      let lastOk = 20;
      let firstFail: { n: number; error: string } | null = null;
      for (const n of [30, 40, 50, 60, 80, 100, 130, 160, 200]) {
        try {
          const res = await runOnce(n);
          rows.push({ n, medianFee: res.a.fee, sizeBytes: res.a.sizeBytes, mem: res.a.mem, steps: res.a.steps, byScript: res.a.byScript, tx: res.hash, single: true });
          medPoints.push({ n, fee: BigInt(res.a.fee) });
          lastOk = n;
          log(kind, n, res.a.fee, res.a.sizeBytes, res.a.mem, res.a.steps);
        } catch (e) {
          firstFail = { n, error: errMsg(e) };
          clearCache();
          break;
        }
        RESULTS[`s7b_${kind}`] = { rows };
        flush();
      }
      // Bisect between lastOk and firstFail.
      if (firstFail) {
        let lo = lastOk;
        let hi = firstFail.n;
        let hiErr = firstFail.error;
        while (hi - lo > 1) {
          const mid = Math.floor((lo + hi) / 2);
          try {
            const res = await runOnce(mid);
            rows.push({ n: mid, medianFee: res.a.fee, sizeBytes: res.a.sizeBytes, mem: res.a.mem, steps: res.a.steps, byScript: res.a.byScript, tx: res.hash, single: true });
            medPoints.push({ n: mid, fee: BigInt(res.a.fee) });
            lo = mid;
          } catch (e) {
            hi = mid;
            hiErr = errMsg(e);
            clearCache();
          }
        }
        firstFail = { n: hi, error: hiErr };
      }
      const fitSmall = fit(medPoints.filter((p) => p.n <= 20));
      const fitAll = fit(medPoints);
      RESULTS[`s7b_${kind}`] = { rows, fit_n_le_20: fitSmall, fit_all: fitAll, largestOk: firstFail ? firstFail.n - 1 : lastOk, firstFail };
      log(kind, "fit", fitSmall, fitAll, "largest", RESULTS[`s7b_${kind}`].largestOk, firstFail);
      flush();
    }

    it("7b-allT2 series", async () => {
      await series("allT2");
    }, 1_800_000);

    it("7b-mixed series", async () => {
      await series("mixed");
    }, 1_800_000);
  });

  // ------------------------------------------------------------ 7a

  describe("7a. membership token", () => {
    it("7a: join with min lovelace, burn all points, re-earn", async () => {
      const r: Record<string, unknown> = {};
      const join: T1 = { owner: placeholder("member-1"), campaign: CAMPAIGNS[0], points: 500n };
      pool.set(join.owner, undefined as unknown as UTxO);
      const j = await runBatch([], [join]);
      const pos = pool.get(join.owner)!;
      r.t1 = { tx: j.hash, fee: j.a.fee, minLovelaceBothAssets: qty(pos, "lovelace").toString(), amount: pos.output.amount };

      const t3 = await runBatch([{ position: pos, delta: -500n }], []);
      const after = pool.get(join.owner)!;
      r.t3 = {
        tx: t3.hash,
        fee: t3.a.fee,
        remaining: after.output.amount,
        holdsMembershipOnly:
          qty(after, cipPolicy + memberName(join.campaign)) === 1n && qty(after, cipPolicy + pointsName(join.campaign)) === 0n,
      };
      try {
        const t2 = await runBatch([{ position: after, delta: 40n }], []);
        r.t2 = { ok: true, tx: t2.hash, fee: t2.a.fee, newPoints: qty(pool.get(join.owner)!, cipPolicy + pointsName(join.campaign)).toString() };
      } catch (e) {
        r.t2 = { ok: false, error: errMsg(e) };
      }
      // One standalone T3 (partial redeem) for its fee.
      try {
        const cur = pool.get(join.owner)!;
        const t3b = await runBatch([{ position: cur, delta: -10n }], []);
        r.t3_partial_alone = { tx: t3b.hash, fee: t3b.a.fee, mem: t3b.a.mem, steps: t3b.a.steps };
      } catch (e) {
        r.t3_partial_alone = { error: errMsg(e) };
      }
      RESULTS.s7a = r;
      log("7a", r);
      flush();
      expect((r.t2 as { ok: boolean }).ok).toBe(true);
    }, 600_000);
  });

  // ------------------------------------------------------------ 7d

  describe("7d. throughput and flush", () => {
    it("7d: batched queue (n=20) and flush then redeem", async () => {
      const r: Record<string, unknown> = {};
      await ensurePool(20);
      const t0 = Date.now();
      const batches: string[] = [];
      for (let i = 0; i < 5; i++) {
        const res = await runBatch(poolPositions(20).map((p) => ({ position: p, delta: 1n })), []);
        batches.push(res.hash);
      }
      const secs = (Date.now() - t0) / 1000;
      r.queue = { batches: 5, n: 20, seconds: secs, positionsPerMinute: +((100 * 60) / secs).toFixed(1), txs: batches };

      // Flush: queue earns for 6 customers, one batch, then T3 for one of them.
      const six = poolPositions(6);
      const owners = [...pool.entries()].filter(([, u]) => six.includes(u)).map(([o]) => o);
      const flushRes = await runBatch(six.map((p) => ({ position: p, delta: 25n })), []);
      const target = pool.get(owners[0])!;
      const camp = campaignOf(target);
      try {
        const red = await runBatch([{ position: target, delta: -20n }], []);
        r.flush = { ok: true, batch: flushRes.hash, redeem: red.hash, pointsAfter: qty(pool.get(owners[0])!, cipPolicy + pointsName(camp)).toString() };
      } catch (e) {
        r.flush = { ok: false, batch: flushRes.hash, error: errMsg(e) };
      }
      RESULTS.s7d = r;
      log("7d", r);
      flush();
    }, 900_000);
  });
});
