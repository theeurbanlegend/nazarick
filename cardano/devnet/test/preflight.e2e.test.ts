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
 * PREFLIGHT (throwaway): devnet experiments before writing the CIP-113
 * loyalty-points validators. Each section records its observations into
 * RESULTS (written to cip113-spike/preflight-results.json). Experiments whose
 * outcome is the observation do not fail the test on an unexpected outcome.
 */

import { readFileSync, writeFileSync } from "node:fs";

import {
  applyScript,
  baseSpendRedeemer,
  credentialToData,
  issuanceLogicRedeemer,
  issuanceMintRedeemer,
  applyParts,
  launchParts,
  proposalTiming,
  proposeParts,
  plbAddress,
  type RegistryNode,
  registryInsertRedeemer,
  registryNodeToData,
  SETTINGS_TOKEN_NAME,
  scriptAddressOf,
  scriptHashOf,
  settingsScriptAddress,
  settingsTypedScript,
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
  resolveTxHash,
  spend,
  type UTxO,
  withdrawal,
} from "@meshsdk/core";
import { blake2b } from "@meshsdk/core-cst";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { type Deployment, deployCore } from "../src/cip113/deploy";
import {
  type Account,
  buildWith,
  chainNowMs,
  fundedAccount,
  makeProvider,
  REACHABLE,
  registerScriptStakeCredential,
  registerStakeCredential,
  STORE_URL,
  waitForTx,
  waitUntilChainTimeMs,
} from "../src/devnet";

const SPIKE_DIR = process.env.PREFLIGHT_RESULTS_DIR ?? "./results";
const SETTINGS_LOGIC_BLUEPRINT = `${SPIKE_DIR}/aiken-settings-logic/plutus.json`;
const MIN_ADA = 2_000_000n;
const TOKEN = Buffer.from("PTS").toString("hex");
const POSITION_DATUM = mConStr0([]);
const POSITION_DATUM_CBOR = "d87980";

// biome-ignore lint/suspicious/noExplicitAny: spike results bag
const RESULTS: Record<string, any> = {};
const log = (...a: unknown[]) => console.log("[preflight]", ...a);
const errMsg = (e: unknown) =>
  String((e as Error)?.message ?? e)
    .replace(/\s+/g, " ")
    .slice(0, 900);

function placeholder(customerId: string): string {
  return blake2b.hash(
    Buffer.from(`spike-salt${customerId}`).toString("hex") as never,
    28,
  ) as unknown as string;
}

interface Module {
  name: string;
  /** Withdraw-0 parts that satisfy minting_logic (+ any ref input it needs). */
  mintLogicParts: () => PartEntry[];
  mintLogicHash: string;
  tpLogic: NativeScript;
  tpLogicHash: string;
  xferLogicHash: string;
  issuanceMint: PlutusScript;
  cipPolicy: string;
  unit: string;
}

describe.skipIf(!REACHABLE)("CIP-113 preflight", () => {
  let provider: ReturnType<typeof makeProvider>;
  let d: Deployment;
  let issuer: Account;
  let params: { key_deposit: string; coins_per_utxo_size: string; min_fee_a: number; min_fee_b: number };
  let native: Module;
  const nodes: { key: string; datum: RegistryNode; utxo: UTxO }[] = [];
  const fees = { T1: [] as bigint[], T2: [] as bigint[], T3: [] as bigint[] };

  // ------------------------------------------------------------ helpers

  /** Mesh's shared provider cache keeps address queries ~10 s; read past it. */
  function clearCache(): void {
    CachedFetcher.wrap(provider).clearVolatile();
  }

  async function addrUtxos(address: string): Promise<UTxO[]> {
    clearCache();
    return provider.fetchAddressUTxOs(address);
  }

  async function submitOnly(who: Account, parts: PartEntry[], utxos?: UTxO[]): Promise<{ hash: string; tx: string }> {
    const tx = await buildWith(provider, who, parts, utxos);
    const signed = await who.wallet.signTx(tx, true);
    try {
      const hash = await provider.submitTx(signed);
      return { hash, tx: signed };
    } finally {
      clearCache();
    }
  }

  async function submit(who: Account, parts: PartEntry[], utxos?: UTxO[]): Promise<string> {
    const { hash } = await submitOnly(who, parts, utxos);
    await waitForTx(provider, hash);
    return hash;
  }

  async function feeOf(hash: string): Promise<bigint> {
    for (let i = 0; i < 20; i++) {
      const res = await fetch(`${STORE_URL}txs/${hash}`);
      if (res.ok) {
        const j = (await res.json()) as { fees?: string | number };
        if (j.fees !== undefined) return BigInt(j.fees);
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error(`no fee for ${hash}`);
  }

  async function balanceOf(address: string): Promise<bigint> {
    const utxos = await addrUtxos(address);
    return utxos.reduce(
      (s, u) => s + BigInt(u.output.amount.find((a) => a.unit === "lovelace")?.quantity ?? "0"),
      0n,
    );
  }

  async function outputHolding(txHash: string, u: string): Promise<UTxO> {
    const outs = await provider.fetchUTxOs(txHash);
    const f = outs.find((o) => o.output.amount.some((a) => a.unit === u));
    if (!f) throw new Error(`no output holding ${u} in ${txHash}`);
    return f;
  }

  function qty(u: UTxO, unitId: string): bigint {
    return BigInt(u.output.amount.find((a) => a.unit === unitId)?.quantity ?? "0");
  }

  function lovelaceOf(u: UTxO): bigint {
    return qty(u, "lovelace");
  }

  const nodeOf = (m: Module) => {
    const n = nodes.find((x) => x.key === m.cipPolicy);
    if (!n) throw new Error("module not registered");
    return n.utxo;
  };

  function wdrlIdx(hashes: string[]): number {
    const keys: WithdrawalKey[] = [...new Set(hashes)].map((hash) => ({ hash, isScript: true }));
    return withdrawalIndexOf(keys, { hash: d.core.programmableLogicGlobalHash, isScript: true });
  }

  function issuanceParts(m: Module, delta: bigint): PartEntry[] {
    const node = nodeOf(m);
    return [
      mint.plutus({
        script: m.issuanceMint,
        redeemer: { data: (tx) => issuanceMintRedeemer(tx.referenceInput(d.refs.protocolParams)) },
        assets: { [TOKEN]: delta },
      }),
      m.mintLogicParts(),
      withdrawal.plutus({
        script: d.core.issuanceLogic,
        redeemer: {
          data: (tx) =>
            issuanceLogicRedeemer([{ policy: m.cipPolicy, index: tx.referenceInput(node), proof: "ref" }]),
        },
        amount: 0n,
      }),
    ].flat();
  }

  /** T1: mint `amount` into a fresh PLB position owned by `owner`. */
  function t1Parts(m: Module, owner: string, amount: bigint, signer: string, lovelace: bigint | null = MIN_ADA): PartEntry[] {
    const value: Asset[] = [{ unit: m.unit, quantity: amount.toString() }];
    if (lovelace !== null) value.unshift({ unit: "lovelace", quantity: lovelace.toString() });
    return [
      guard.pubKey({ keyHash: signer }),
      issuanceParts(m, amount),
      output({ address: plbAddress(d, owner), value, datum: { type: "inline", data: POSITION_DATUM } }),
      referenceInput({ utxo: d.refs.protocolParams }),
      referenceInput({ utxo: nodeOf(m) }),
    ].flat();
  }

  /** T2/T3: third-party spend of `position`, mint/burn `delta`, re-create in place. */
  function tpParts(m: Module, position: UTxO, delta: bigint, withMint = true): PartEntry[] {
    const node = nodeOf(m);
    const remaining = qty(position, m.unit) + delta;
    const hashes = [d.core.programmableLogicGlobalHash, d.core.thirdPartyHash, m.tpLogicHash];
    if (withMint) hashes.push(m.mintLogicHash, d.core.issuanceLogicHash);
    const idx = wdrlIdx(hashes);
    const value: Asset[] = position.output.amount
      .filter((a) => a.unit !== m.unit)
      .concat(remaining > 0n ? [{ unit: m.unit, quantity: remaining.toString() }] : []);
    return [
      guard.pubKey({ keyHash: issuer.keyHash }),
      spend.plutus({
        utxo: position,
        script: d.core.programmableLogicBase,
        redeemer: { data: (tx) => baseSpendRedeemer(tx.referenceInput(d.refs.protocolParams), idx) },
      }),
      withdrawal.plutus({ script: d.core.programmableLogicGlobal, redeemer: { data: thirdPartyAct() }, amount: 0n }),
      withdrawal.plutus({
        script: d.core.thirdParty,
        redeemer: { data: (tx) => thirdPartyRedeemer(tx.referenceInput(node), tx.output("paired")) },
        amount: 0n,
      }),
      withdrawal.native({ script: m.tpLogic, amount: 0n }),
      withMint ? issuanceParts(m, delta) : [],
      output({ label: "paired", address: position.output.address, value, datum: { type: "inline", data: POSITION_DATUM } }),
      referenceInput({ utxo: d.refs.protocolParams }),
      referenceInput({ utxo: node }),
    ].flat();
  }

  /** Registry insert for module `m` (issuer-authorised by its minting logic). */
  async function registerModule(m: Module, extraParts: PartEntry[] = []): Promise<string> {
    const covering = nodes
      .filter((n) => n.key < m.cipPolicy)
      .sort((a, b) => (a.key < b.key ? -1 : 1))
      .at(-1)!;
    const newNode: RegistryNode = {
      key: m.cipPolicy,
      next: covering.datum.next,
      mintingLogic: { kind: "script", hash: m.mintLogicHash },
      transferLogic: { kind: "script", hash: m.xferLogicHash },
      thirdPartyLogic: { kind: "script", hash: m.tpLogicHash },
      unfrackingLogic: { kind: "key", hash: "" },
      globalStateCs: "",
    };
    const coveringDatum = { ...covering.datum, next: m.cipPolicy };
    const nodeAddr = scriptAddressOf(d.core.registryNodeCs, 0);
    const hash = await submit(issuer, [
      guard.pubKey({ keyHash: issuer.keyHash }),
      spend.plutus({ utxo: covering.utxo, script: d.core.registry, redeemer: { data: mConStr0([]) } }),
      mint.plutus({
        script: d.core.registry,
        redeemer: { data: registryInsertRedeemer(m.cipPolicy, { kind: "script", hash: m.mintLogicHash }) },
        assets: { [m.cipPolicy]: 1n },
      }),
      m.mintLogicParts(),
      [coveringDatum, newNode].map((n) =>
        output({
          address: nodeAddr,
          value: [
            { unit: "lovelace", quantity: MIN_ADA.toString() },
            { unit: d.core.registryNodeCs + n.key, quantity: "1" },
          ],
          datum: { type: "inline", data: registryNodeToData(n) },
        }),
      ),
      referenceInput({ utxo: d.refs.cborHex }),
      extraParts,
    ].flat());
    covering.utxo = await outputHolding(hash, d.core.registryNodeCs + covering.key);
    covering.datum = coveringDatum;
    nodes.push({ key: m.cipPolicy, datum: newNode, utxo: await outputHolding(hash, d.core.registryNodeCs + m.cipPolicy) });
    return hash;
  }

  function moduleWith(name: string, mintLogicHash: string, mintLogicParts: () => PartEntry[]): Module {
    const tpLogic: NativeScript = { type: "all", scripts: [{ type: "sig", keyHash: issuer.keyHash }] };
    const xferLogic: NativeScript = { type: "all", scripts: [] };
    const issuanceMint = applyScript(d.issuanceMintCode, [
      credentialToData({ kind: "script", hash: mintLogicHash }),
      d.core.paramsPolicy,
    ]);
    const cipPolicy = scriptHashOf(issuanceMint);
    return {
      name,
      mintLogicParts,
      mintLogicHash,
      tpLogic,
      tpLogicHash: resolveNativeScriptHash(tpLogic),
      xferLogicHash: resolveNativeScriptHash(xferLogic),
      issuanceMint,
      cipPolicy,
      unit: cipPolicy + TOKEN,
    };
  }

  /** Min-UTxO estimate for a reference-script UTxO holding `scriptBytes`. */
  function refScriptUtxoEstimate(scriptBytes: number): bigint {
    // 160-byte ledger overhead + address (~57) + value (~10) + script ref wrapper (~8) + script
    return BigInt(params.coins_per_utxo_size) * BigInt(160 + 57 + 10 + 8 + scriptBytes);
  }

  // ------------------------------------------------------------ setup

  beforeAll(async () => {
    provider = makeProvider();
    params = (await (await fetch(`${STORE_URL}epochs/latest/parameters`)).json()) as typeof params;
    RESULTS.params = {
      key_deposit: params.key_deposit,
      coins_per_utxo_size: params.coins_per_utxo_size,
      min_fee_a: params.min_fee_a,
      min_fee_b: params.min_fee_b,
    };

    // ---- Section 5: core deployment cost
    const topups = [20_000, 20_000, 20_000, 20_000, 20_000, 20_000, 20_000, 20_000];
    const corePayer = await fundedAccount(provider, topups);
    const before = await balanceOf(corePayer.address);
    d = await deployCore(provider, corePayer);
    const after = await balanceOf(corePayer.address);
    const coreScripts = {
      programmableLogicBase: d.core.programmableLogicBase,
      programmableLogicGlobal: d.core.programmableLogicGlobal,
      transfer: d.core.transfer,
      thirdParty: d.core.thirdParty,
      issuanceLogic: d.core.issuanceLogic,
      registry: d.core.registry,
      protocolParams: d.core.protocolParams,
      issuanceCborHexMint: d.core.issuanceCborHexMint,
      upgradeMultisig: d.core.upgradeMultisig,
      alwaysFail: d.core.alwaysFail,
    };
    const sizes = Object.fromEntries(
      Object.entries(coreScripts).map(([k, s]) => [k, s.code.length / 2]),
    );
    const refEst = Object.values(sizes).reduce((s, b) => s + refScriptUtxoEstimate(b), 0n);
    RESULTS.coreDeploy = {
      payerSpent_lovelace: (before - after).toString(),
      note: "harness deploy: 6 legacy stake regs (deposits) + 4 genesis txs (locked: registry origin 2 ADA, IssuanceCborHex template 15 ADA, multisig config 2 ADA, params 2 ADA) + fees. Scripts are attached inline per tx; the harness creates NO reference-script UTxOs.",
      stakeDeposits_lovelace: (6n * BigInt(params.key_deposit)).toString(),
      scriptBytes: sizes,
      refScriptUtxos_estimate_lovelace: refEst.toString(),
    };
    RESULTS.coreHashes = {
      plb: d.core.programmableLogicBaseCred.hash,
      plg: d.core.programmableLogicGlobalHash,
      transfer: d.core.transferHash,
      thirdParty: d.core.thirdPartyHash,
      issuanceLogic: d.core.issuanceLogicHash,
      registryNodeCs: d.core.registryNodeCs,
      paramsPolicy: d.core.paramsPolicy,
    };
    log("core deploy", RESULTS.coreDeploy, RESULTS.coreHashes);
    nodes.push({
      key: "",
      datum: {
        key: "",
        next: "ff".repeat(30),
        mintingLogic: { kind: "key", hash: "" },
        transferLogic: { kind: "key", hash: "" },
        thirdPartyLogic: { kind: "key", hash: "" },
        unfrackingLogic: { kind: "key", hash: "" },
        globalStateCs: "",
      },
      utxo: d.refs.originNode,
    });

    // ---- Native-script module (as in the spike)
    issuer = await fundedAccount(provider, [10_000, 10_000, 10_000]);
    const mintLogic: NativeScript = { type: "sig", keyHash: issuer.keyHash };
    native = moduleWith("native", resolveNativeScriptHash(mintLogic), () => [
      withdrawal.native({ script: mintLogic, amount: 0n }),
    ]);
    const iBefore = await balanceOf(issuer.address);
    for (const h of [native.mintLogicHash, native.tpLogicHash, native.xferLogicHash]) {
      await registerStakeCredential(provider, issuer, h);
    }
    const iMid = await balanceOf(issuer.address);
    const regHash = await registerModule(native);
    const iAfter = await balanceOf(issuer.address);
    RESULTS.moduleRegistration = {
      registryInsertTx: regHash,
      registryInsertFee: (await feeOf(regHash)).toString(),
      registryInsert_totalSpent_lovelace: (iMid - iAfter).toString(),
      registryInsert_note: "includes the new node's 2 ADA (covering node is re-emitted with its own 2 ADA)",
      stakeRegs_totalSpent_lovelace: (iBefore - iMid).toString(),
      stakeDepositPerScript: params.key_deposit,
      stakeDepositsForThree: (3n * BigInt(params.key_deposit)).toString(),
    };
    log("module registration", RESULTS.moduleRegistration);
    RESULTS.section3 = {
      distinctCredentials: {
        minting_logic: native.mintLogicHash,
        transfer_logic: native.xferLogicHash,
        third_party_logic: native.tpLogicHash,
      },
      registryAccepted: regHash,
    };
  }, 900_000);

  afterAll(() => {
    writeFileSync(`${SPIKE_DIR}/preflight-results.json`, JSON.stringify(RESULTS, null, 2));
  });

  // ------------------------------------------------------------ 1. shells

  describe("1. reusing an empty position", () => {
    let shell: UTxO;

    it("1a. T1 then full T3 leaves a token-less shell", async () => {
      const owner = placeholder("shell-customer");
      const h1 = await submit(issuer, t1Parts(native, owner, 500n, issuer.keyHash));
      fees.T1.push(await feeOf(h1));
      const pos = await outputHolding(h1, native.unit);
      const h3 = await submit(issuer, tpParts(native, pos, -500n));
      fees.T3.push(await feeOf(h3));
      const outs = await provider.fetchUTxOs(h3);
      shell = outs.find((o) => o.output.address === pos.output.address)!;
      RESULTS.s1a = {
        mint: h1,
        burnAll: h3,
        shellRef: `${h3}#${shell.input.outputIndex}`,
        shellAmount: shell.output.amount,
        shellLovelace: lovelaceOf(shell).toString(),
      };
      log("1a", RESULTS.s1a);
      expect(qty(shell, native.unit)).toBe(0n);
    }, 300_000);

    it("1b. T2 (third-party + positive mint) on the shell", async () => {
      try {
        const h = await submit(issuer, tpParts(native, shell, 250n));
        const after = await outputHolding(h, native.unit);
        RESULTS.s1b = { ok: true, tx: h, newQty: qty(after, native.unit).toString(), address: after.output.address };
        shell = after; // consumed
      } catch (e) {
        RESULTS.s1b = { ok: false, error: errMsg(e) };
      }
      log("1b", RESULTS.s1b);
    }, 300_000);

    it("1c. third-party spend of a shell with no mint, lovelace to issuer", async () => {
      // Make a fresh shell (1b may have consumed the first one).
      const owner = placeholder("shell-customer-2");
      const h1 = await submit(issuer, t1Parts(native, owner, 10n, issuer.keyHash));
      const pos = await outputHolding(h1, native.unit);
      const h3 = await submit(issuer, tpParts(native, pos, -10n));
      const s = (await provider.fetchUTxOs(h3)).find((o) => o.output.address === pos.output.address)!;
      const node = nodeOf(native);
      const attempts: Record<string, unknown> = {};

      // (i) no paired PLB output at all; lovelace to the issuer.
      try {
        const idx = wdrlIdx([d.core.programmableLogicGlobalHash, d.core.thirdPartyHash, native.tpLogicHash]);
        const h = await submit(issuer, [
          guard.pubKey({ keyHash: issuer.keyHash }),
          spend.plutus({
            utxo: s,
            script: d.core.programmableLogicBase,
            redeemer: { data: (tx) => baseSpendRedeemer(tx.referenceInput(d.refs.protocolParams), idx) },
          }),
          withdrawal.plutus({ script: d.core.programmableLogicGlobal, redeemer: { data: thirdPartyAct() }, amount: 0n }),
          withdrawal.plutus({
            script: d.core.thirdParty,
            redeemer: { data: (tx) => thirdPartyRedeemer(tx.referenceInput(node), tx.output("sweep")) },
            amount: 0n,
          }),
          withdrawal.native({ script: native.tpLogic, amount: 0n }),
          output({ label: "sweep", address: issuer.address, value: s.output.amount }),
          referenceInput({ utxo: d.refs.protocolParams }),
          referenceInput({ utxo: node }),
        ]);
        attempts.noPairedOutput = { ok: true, tx: h };
      } catch (e) {
        attempts.noPairedOutput = { ok: false, error: errMsg(e) };
      }

      // (ii)/(iii) paired PLB output kept: less lovelace (1.5 ADA, above min-ADA), or identical (no-op).
      for (const [name, lovelace] of [["pairedLessLovelace_1_5ADA", 1_500_000n], ["pairedIdenticalNoOp", lovelaceOf(s)]] as const) {
        try {
          const idx = wdrlIdx([d.core.programmableLogicGlobalHash, d.core.thirdPartyHash, native.tpLogicHash]);
          const h = await submit(issuer, [
            guard.pubKey({ keyHash: issuer.keyHash }),
            spend.plutus({
              utxo: s,
              script: d.core.programmableLogicBase,
              redeemer: { data: (tx) => baseSpendRedeemer(tx.referenceInput(d.refs.protocolParams), idx) },
            }),
            withdrawal.plutus({ script: d.core.programmableLogicGlobal, redeemer: { data: thirdPartyAct() }, amount: 0n }),
            withdrawal.plutus({
              script: d.core.thirdParty,
              redeemer: { data: (tx) => thirdPartyRedeemer(tx.referenceInput(node), tx.output("paired")) },
              amount: 0n,
            }),
            withdrawal.native({ script: native.tpLogic, amount: 0n }),
            output({
              label: "paired",
              address: s.output.address,
              value: [{ unit: "lovelace", quantity: lovelace.toString() }],
              datum: { type: "inline", data: POSITION_DATUM },
            }),
            referenceInput({ utxo: d.refs.protocolParams }),
            referenceInput({ utxo: node }),
          ]);
          attempts[name] = { ok: true, tx: h };
        } catch (e) {
          attempts[name] = { ok: false, error: errMsg(e) };
        }
      }
      RESULTS.s1c = { shell: `${h3}#${s.input.outputIndex}`, shellLovelace: lovelaceOf(s).toString(), attempts };
      log("1c", RESULTS.s1c);
    }, 300_000);
  });

  // ------------------------------------------------------------ 2. contention

  describe("2. contention", () => {
    async function splitIssuer(n: number, ada: bigint): Promise<string> {
      const outs = Array.from({ length: n }, () =>
        output({ address: issuer.address, value: [{ unit: "lovelace", quantity: (ada * 1_000_000n).toString() }] }),
      );
      return submit(issuer, outs);
    }

    async function position(customer: string, amount = 100n): Promise<UTxO> {
      const h = await submit(issuer, t1Parts(native, placeholder(customer), amount, issuer.keyHash));
      fees.T1.push(await feeOf(h));
      return outputHolding(h, native.unit);
    }

    it("2a. same position, two quick earns", async () => {
      const pos = await position("contention-a");
      await splitIssuer(4, 50n);
      const wallet = (await addrUtxos(issuer.address))
        .filter((u) => u.output.amount.length === 1)
        .sort((a, b) => Number(lovelaceOf(b) - lovelaceOf(a)));
      const [ua, ub, uc] = wallet;
      const r: Record<string, unknown> = {};

      const A = await submitOnly(issuer, tpParts(native, pos, 10n), [ua]);
      r.earnA = A.hash;
      // B from the indexer's view (position still unspent there), distinct fee UTxO.
      const stillThere = (await addrUtxos(pos.output.address)).some(
        (u) => u.input.txHash === pos.input.txHash && u.input.outputIndex === pos.input.outputIndex,
      );
      r.indexerStillShowsOldPosition = stillThere;
      try {
        const B = await submitOnly(issuer, tpParts(native, pos, 20n), [ub]);
        r.earnB_fromIndexer = { ok: true, tx: B.hash };
      } catch (e) {
        r.earnB_fromIndexer = { ok: false, error: errMsg(e) };
      }

      // B chained on A's unconfirmed paired output (#0 of A).
      const chained: UTxO = {
        input: { txHash: A.hash, outputIndex: 0 },
        output: {
          address: pos.output.address,
          amount: [
            { unit: "lovelace", quantity: lovelaceOf(pos).toString() },
            { unit: native.unit, quantity: (qty(pos, native.unit) + 10n).toString() },
          ],
          plutusData: POSITION_DATUM_CBOR,
        },
      };
      try {
        const Bc = await submitOnly(issuer, tpParts(native, chained, 20n), [uc]);
        r.earnB_chained = { ok: true, tx: Bc.hash, submittedBeforeAConfirmed: true };
        await waitForTx(provider, A.hash);
        await waitForTx(provider, Bc.hash);
        const final = await outputHolding(Bc.hash, native.unit);
        r.earnB_chained_finalQty = qty(final, native.unit).toString();
      } catch (e) {
        r.earnB_chained = { ok: false, error: errMsg(e) };
        await waitForTx(provider, A.hash);
      }
      const aOuts = await provider.fetchUTxOs(A.hash).catch(() => []);
      r.earnA_pairedOutputIndex = aOuts.find((o) => o.output.amount.some((a) => a.unit === native.unit))?.input.outputIndex;
      RESULTS.s2a = r;
      log("2a", r);
    }, 400_000);

    it("2b. issuer fee funds: one UTxO, then ~10 x 10 ADA, then sequential throughput", async () => {
      const px = await position("fees-x");
      const py = await position("fees-y");
      const r: Record<string, unknown> = {};

      // Consolidate the issuer into exactly one UTxO.
      const all = await addrUtxos(issuer.address);
      let consolidate: string;
      try {
        consolidate = await submit(issuer, all.map((u) => spend.pubKey({ utxo: u })), all);
      } catch (e) {
        r.consolidateSpendsOnlyError = errMsg(e);
        // Fallback: pay everything but 5 ADA to a throwaway account, then back in one output.
        const tmp = await fundedAccount(provider, [5]);
        const total = all.reduce((s, u) => s + lovelaceOf(u), 0n);
        await submit(issuer, [
          all.map((u) => spend.pubKey({ utxo: u })),
          output({ address: tmp.address, value: [{ unit: "lovelace", quantity: (total - 3_000_000n).toString() }] }),
        ].flat(), all);
        const tu = await addrUtxos(tmp.address);
        const tt = tu.reduce((s, u) => s + lovelaceOf(u), 0n);
        consolidate = await submit(tmp, [
          tu.map((u) => spend.pubKey({ utxo: u })),
          output({ address: issuer.address, value: [{ unit: "lovelace", quantity: (tt - 2_000_000n).toString() }] }),
        ].flat(), tu);
      }
      const one = await addrUtxos(issuer.address);
      r.consolidateTx = consolidate;
      r.issuerUtxoCount = one.length;
      const X = await submitOnly(issuer, tpParts(native, px, 5n)).catch((e) => ({ hash: `ERR ${errMsg(e)}`, tx: "" }));
      r.oneUtxo_earnX = X.hash;
      try {
        const Y = await submitOnly(issuer, tpParts(native, py, 5n));
        r.oneUtxo_earnY = { ok: true, tx: Y.hash };
      } catch (e) {
        r.oneUtxo_earnY = { ok: false, error: errMsg(e) };
      }
      if (!X.hash.startsWith("ERR")) await waitForTx(provider, X.hash);
      let curX = (await addrUtxos(px.output.address)).find((u) => qty(u, native.unit) > 0n)!;
      let curY = (await addrUtxos(py.output.address)).find((u) => qty(u, native.unit) > 0n)!;
      await new Promise((res) => setTimeout(res, 3000));

      // Split into ~10 x 10 ADA.
      r.splitTx = await splitIssuer(10, 10n);
      const utxos = await addrUtxos(issuer.address);
      r.issuerUtxoCountAfterSplit = utxos.length;

      // (i) naive: both builds select from the full wallet.
      try {
        const X2 = await submitOnly(issuer, tpParts(native, curX, 5n));
        r.split_naive_earnX = { ok: true, tx: X2.hash };
        try {
          const Y2 = await submitOnly(issuer, tpParts(native, curY, 5n));
          r.split_naive_earnY = { ok: true, tx: Y2.hash };
          await waitForTx(provider, Y2.hash);
        } catch (e) {
          r.split_naive_earnY = { ok: false, error: errMsg(e) };
        }
        await waitForTx(provider, X2.hash);
      } catch (e) {
        r.split_naive_earnX = { ok: false, error: errMsg(e) };
      }
      curX = (await addrUtxos(px.output.address)).find((u) => qty(u, native.unit) > 0n)!;
      curY = (await addrUtxos(py.output.address)).find((u) => qty(u, native.unit) > 0n)!;

      // (ii) partitioned: each build gets its own 10 ADA UTxO.
      const tens = (await addrUtxos(issuer.address)).filter(
        (u) => u.output.amount.length === 1 && lovelaceOf(u) === 10_000_000n,
      );
      try {
        const X3 = await submitOnly(issuer, tpParts(native, curX, 5n), [tens[0]]);
        const Y3 = await submitOnly(issuer, tpParts(native, curY, 5n), [tens[1]]);
        await waitForTx(provider, X3.hash);
        await waitForTx(provider, Y3.hash);
        r.split_partitioned = { ok: true, txs: [X3.hash, Y3.hash] };
      } catch (e) {
        r.split_partitioned = { ok: false, error: errMsg(e) };
      }

      // (iii) sequential throughput: 10 earns, submit then wait, on one position.
      let cur = (await addrUtxos(px.output.address)).find((u) => qty(u, native.unit) > 0n)!;
      const t0 = Date.now();
      const seq: string[] = [];
      for (let i = 0; i < 10; i++) {
        const h = await submit(issuer, tpParts(native, cur, 1n));
        seq.push(h);
        cur = await outputHolding(h, native.unit);
      }
      const secs = (Date.now() - t0) / 1000;
      r.sequential = { n: 10, seconds: secs, txPerMinute: +(600 / secs).toFixed(1), txs: seq };
      for (const h of seq.slice(0, 5)) fees.T2.push(await feeOf(h));
      RESULTS.s2b = r;
      log("2b", r);
    }, 900_000);
  });

  // ------------------------------------------------------------ 4. settings

  describe("4. issuer key from Settings", () => {
    it("4. Plutus minting_logic reads the issuer key from a Settings ref input", async () => {
      const r: Record<string, unknown> = {};
      // Launch Settings holding Constr0[issuerKeyHash].
      const seed = (await addrUtxos(issuer.address)).find((u) => u.output.amount.length === 1)!;
      const auth = { kind: "key", hash: issuer.keyHash } as const;
      const settingsScript = settingsTypedScript({
        seedUtxo: { txHash: seed.input.txHash, outputIndex: seed.input.outputIndex },
        proposeAuth: auth,
        applyAuth: auth,
        applyDelay: 0,
        settingsTokenName: SETTINGS_TOKEN_NAME,
      });
      const settingsPolicy = scriptHashOf(settingsScript);
      const launch = await submit(
        issuer,
        launchParts({
          script: settingsScript,
          seedUtxo: seed,
          datum: { current: mConStr0([issuer.keyHash]), next: null, nextApply: null },
          applyAuth: auth,
          networkId: 0,
        }),
      );
      const settingsUtxo = await outputHolding(launch, settingsPolicy + SETTINGS_TOKEN_NAME);
      r.settingsLaunchTx = launch;
      r.settingsPolicy = settingsPolicy;
      r.settingsAddress = settingsScriptAddress(settingsScript, 0);

      // Apply our Aiken withdraw-0 (settings policy + token name).
      const bp = JSON.parse(readFileSync(SETTINGS_LOGIC_BLUEPRINT, "utf8")) as {
        validators: { title: string; compiledCode: string }[];
      };
      const code = bp.validators.find((v) => v.title.endsWith(".withdraw"))!.compiledCode;
      const logic = applyScript(code, [settingsPolicy, SETTINGS_TOKEN_NAME]);
      const logicHash = scriptHashOf(logic);
      r.settingsLogicHash = logicHash;
      r.settingsLogicBytes = logic.code.length / 2;

      const mod = moduleWith("settings", logicHash, () => [
        withdrawal.plutus({ script: logic, redeemer: { data: mConStr0([]) }, amount: 0n }),
        referenceInput({ utxo: settingsUtxo }),
      ]);
      // Conway reg_cert: runs the script's `publish` (accept_registration).
      const b0 = await balanceOf(issuer.address);
      await registerScriptStakeCredential(provider, issuer, logic);
      r.registerViaPublish_spent = (b0 - (await balanceOf(issuer.address))).toString();
      for (const h of [mod.tpLogicHash, mod.xferLogicHash]) {
        // already registered by the native module (same native scripts) -> skip
        if (h !== native.tpLogicHash && h !== native.xferLogicHash) await registerStakeCredential(provider, issuer, h);
      }
      r.registryInsertTx = await registerModule(mod);
      r.cipPolicy = mod.cipPolicy;

      // T1 via Settings.
      try {
        const h = await submit(issuer, t1Parts(mod, placeholder("settings-customer"), 100n, issuer.keyHash));
        const feeSettings = await feeOf(h);
        const feeNative = [...fees.T1].sort((a, b) => Number(a - b))[Math.floor(fees.T1.length / 2)];
        r.t1 = { ok: true, tx: h, fee: feeSettings.toString(), nativeT1MedianFee: feeNative?.toString(), extraFee: feeNative ? (feeSettings - feeNative).toString() : null };
      } catch (e) {
        r.t1 = { ok: false, error: errMsg(e) };
      }

      // Negative: a different key signs (and pays).
      const other = await fundedAccount(provider, [1_000]);
      try {
        const h = await submit(other, t1Parts(mod, placeholder("settings-customer-x"), 100n, other.keyHash));
        r.t1_otherKey = { ok: true, tx: h, UNEXPECTED: true };
      } catch (e) {
        r.t1_otherKey = { ok: false, error: errMsg(e) };
      }
      // Rotation: propose + apply a new issuer key (applyDelay 0), then mint with it.
      try {
        const issuer2 = await fundedAccount(provider, [1_000]);
        const ttlMs = 10_000;
        const validFrom = await chainNowMs();
        const datum0 = { current: mConStr0([issuer.keyHash]), next: null, nextApply: null };
        const { nextApply } = proposalTiming({ validFrom, applyDelay: 0, ttlMs });
        const ph = await submit(
          issuer,
          proposeParts({
            script: settingsScript,
            settingsUtxo,
            datum: datum0,
            newValue: mConStr0([issuer2.keyHash]),
            validFrom,
            proposeAuth: auth,
            applyDelay: 0,
            ttlMs,
          }),
        );
        const proposed = await outputHolding(ph, settingsPolicy + SETTINGS_TOKEN_NAME);
        await waitUntilChainTimeMs(nextApply);
        const ah = await submit(
          issuer,
          applyParts({
            script: settingsScript,
            settingsUtxo: proposed,
            datum: { current: datum0.current, next: mConStr0([issuer2.keyHash]), nextApply },
            validFrom: await chainNowMs(),
            applyAuth: auth,
          }),
        );
        const rotated = await outputHolding(ah, settingsPolicy + SETTINGS_TOKEN_NAME);
        const rotatedMod: Module = {
          ...mod,
          mintLogicParts: () => [
            withdrawal.plutus({ script: logic, redeemer: { data: mConStr0([]) }, amount: 0n }),
            referenceInput({ utxo: rotated }),
          ],
        };
        const rot: Record<string, unknown> = { proposeTx: ph, applyTx: ah, newIssuer: issuer2.keyHash };
        try {
          rot.mintByNewKey = { ok: true, tx: await submit(issuer2, t1Parts(rotatedMod, placeholder("rot-1"), 7n, issuer2.keyHash)) };
        } catch (e) {
          rot.mintByNewKey = { ok: false, error: errMsg(e) };
        }
        try {
          rot.mintByOldKey = { ok: true, UNEXPECTED: true, tx: await submit(issuer, t1Parts(rotatedMod, placeholder("rot-2"), 7n, issuer.keyHash)) };
        } catch (e) {
          rot.mintByOldKey = { ok: false, error: errMsg(e) };
        }
        r.rotation = rot;
      } catch (e) {
        r.rotation = { ok: false, error: errMsg(e) };
      }
      RESULTS.s4 = r;
      log("4", r);
      expect((r.t1 as { ok: boolean }).ok).toBe(true);
    }, 600_000);
  });

  // ------------------------------------------------------------ 5. costs

  describe("5. cost inputs", () => {
    it("5. per-action fees (median of >=3) and min-ADA per position", async () => {
      // Top up T3 samples to 3.
      while (fees.T3.length < 3) {
        const h1 = await submit(issuer, t1Parts(native, placeholder(`t3-${fees.T3.length}`), 40n, issuer.keyHash));
        fees.T1.push(await feeOf(h1));
        const pos = await outputHolding(h1, native.unit);
        const h3 = await submit(issuer, tpParts(native, pos, -15n));
        fees.T3.push(await feeOf(h3));
      }
      const med = (xs: bigint[]) => {
        const s = [...xs].sort((a, b) => Number(a - b));
        return s[Math.floor(s.length / 2)]?.toString();
      };
      const r: Record<string, unknown> = {
        feeSamples: {
          T1: fees.T1.map(String),
          T2: fees.T2.map(String),
          T3: fees.T3.map(String),
        },
        medianFee: { T1: med(fees.T1), T2: med(fees.T2), T3: med(fees.T3) },
      };
      // Min-ADA probe: let the builder size the position output (no lovelace given).
      try {
        const h = await submit(issuer, t1Parts(native, placeholder("minada"), 1_000_000n, issuer.keyHash, null));
        const pos = await outputHolding(h, native.unit);
        r.minAdaProbe = { tx: h, builderChosenLovelace: lovelaceOf(pos).toString() };
      } catch (e) {
        r.minAdaProbe = { error: errMsg(e) };
      }
      // Ledger-side check: 1 ADA position output.
      try {
        const h = await submit(issuer, t1Parts(native, placeholder("minada-1"), 1_000_000n, issuer.keyHash, 1_000_000n));
        r.oneAdaPosition = { ok: true, tx: h };
      } catch (e) {
        r.oneAdaPosition = { ok: false, error: errMsg(e) };
      }
      RESULTS.s5 = r;
      log("5", r);
      void resolveTxHash;
    }, 600_000);
  });
});
