// PRESERVED PREFLIGHT TEST, round 3 (cardano/spec/ledger-checkpoints.md §8; checklist §8).
// Measures the K1 checkpoint validator on a Yaci devnet: init, advance cost
// (inline and by reference script), the R1-R8 rejections by the node, the
// state_root read-back and a rebuilt checkpoint. Template for the K2 devnet test.
// Not run by `just test`.
//
// Dependencies: the contracts-library MeshJS e2e harness (../src/devnet:
// fundedAccount, buildWith, signAndSubmit, ...), from
// github.com/input-output-hk/contracts-library, offchain/meshjs/e2e/src, commit
// 34747a1 (Apache-2.0), plus the blueprint at cardano/blueprint/plutus.json.
// To re-run, copy this file into that harness's test/ folder. Results go to
// $PREFLIGHT_RESULTS_DIR (default: ./results).

/**
 * ROUND 3 (throwaway): K1 ledger-checkpoint validator on the devnet.
 * Spec: nazarick cardano/spec/ledger-checkpoints.md §3, §8. Blueprint copied to
 * cip113-spike/k1/plutus.json (checkpoint.checkpoint.{mint,spend}).
 * Results -> cip113-spike/checkpoint-results.json.
 */

import { readFileSync, writeFileSync } from "node:fs";

import {
  applyScript,
  launchParts,
  SETTINGS_TOKEN_NAME,
  scriptAddressOf,
  scriptHashOf,
  settingsDatumToData,
  settingsScriptAddress,
  settingsTypedScript,
} from "@contracts-library/meshjs";
import {
  CachedFetcher,
  customNetwork,
  deserializeDatum,
  guard,
  mConStr0,
  mint,
  output,
  type PartEntry,
  type PlutusScript,
  referenceInput,
  spend,
  TxBuilder,
  type UTxO,
  validity,
} from "@meshsdk/core";
import { blake2b, deserializeTx } from "@meshsdk/core-cst";
import { beforeAll, describe, expect, it } from "vitest";

import {
  type Account,
  chainNowMs,
  devnetSlotConfig,
  devnetTxBuilder,
  fundedAccount,
  makeProvider,
  NETWORK_ID,
  REACHABLE,
  STORE_URL,
  waitForTx,
} from "../src/devnet";

const SPIKE = process.env.PREFLIGHT_RESULTS_DIR ?? "./results";
const BLUEPRINT = `${SPIKE}/k1/plutus.json`;
const TREES = `${SPIKE}/mpf-trees/trees-results.json`;
const OUT = `${SPIKE}/checkpoint-results.json`;
const TOKEN = "6a702d7374617465"; // "jp-state"
const Z32 = "00".repeat(32);
const BIG_EU = { mem: 4_000_000, steps: 2_000_000_000 }; // fixed budget when evaluation is off

// biome-ignore lint/suspicious/noExplicitAny: results bag
const R: Record<string, any> = { rejections: {} };
const save = () => writeFileSync(OUT, JSON.stringify(R, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
const J = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
const log = (...a: unknown[]) => console.log("[ckpt]", ...a);
const errMsg = (e: unknown) => String((e as Error)?.message ?? e).replace(/\s+/g, " ").slice(0, 700);

interface Header {
  epoch: number;
  prev: string;
  stateRoot: string;
  eventsRoot: string;
  attRoot: string;
  postedAt: number;
}
const headerData = (h: Header) => mConStr0([h.epoch, h.prev, h.stateRoot, h.eventsRoot, h.attRoot, h.postedAt]);

// Plutus-canonical CBOR (what the serialise_data builtin produces): Constr fields as an
// indefinite list, bytes <= 64 definite, ints minimal.
function head(major: number, n: bigint): string {
  const m = major << 5;
  const hx = (v: bigint, bytes: number) => v.toString(16).padStart(bytes * 2, "0");
  if (n < 24n) return hx(BigInt(m) + n, 1);
  if (n < 0x100n) return hx(BigInt(m + 24), 1) + hx(n, 1);
  if (n < 0x10000n) return hx(BigInt(m + 25), 1) + hx(n, 2);
  if (n < 0x100000000n) return hx(BigInt(m + 26), 1) + hx(n, 4);
  return hx(BigInt(m + 27), 1) + hx(n, 8);
}
const cInt = (v: number) => (v >= 0 ? head(0, BigInt(v)) : head(1, BigInt(-1 - v)));
const cBytes = (hex: string) => head(2, BigInt(hex.length / 2)) + hex;
const canonicalHeaderCbor = (h: Header) =>
  `d8799f${cInt(h.epoch)}${cBytes(h.prev)}${cBytes(h.stateRoot)}${cBytes(h.eventsRoot)}${cBytes(h.attRoot)}${cInt(h.postedAt)}ff`;
const b2b256 = (hex: string) => blake2b.hash(hex as never, 32) as unknown as string;

function decodeHeader(cbor: string): Header {
  // biome-ignore lint/suspicious/noExplicitAny: mesh datum json
  const d = deserializeDatum(cbor) as any;
  const f = d.fields;
  return {
    epoch: Number(f[0].int),
    prev: f[1].bytes,
    stateRoot: f[2].bytes,
    eventsRoot: f[3].bytes,
    attRoot: f[4].bytes,
    postedAt: Number(f[5].int),
  };
}

/** Node error summary: the ledger failure chain plus the script's trace / CEK error, without the script bytes. */
function nodeErr(e: unknown) {
  const raw = String((e as Error)?.message ?? e).replace(/\\+/g, "\\").replace(/\\"/g, '"');
  const plain = raw.replace(/\\n/g, " ").replace(/\s+/g, " ");
  const failure = plain.match(/"error":\["?(Conway[A-Za-z]+Failure \((?:[A-Za-z]+ \(){0,4}[A-Za-z]+(?: \(IsValid True\))?)/)?.[1];
  const scriptPart = plain.replace(/Base64-encoded script bytes:.*?(?=The protocol version|Script debugging|The machine|$)/, "");
  const tail = scriptPart.match(/(The machine terminated.{0,240}|Script debugging logs:.{0,240}|Caused by:.{0,240})/g);
  const causedBy = [...plain.matchAll(/Caused by: (.*?) The protocol version/g)].map((m) => m[1]);
  const scriptInfo = [...plain.matchAll(/ScriptInfo: ([A-Za-z]+)/g)].map((m) => m[1]);
  return failure && causedBy.length
    ? { failure: `${failure} True) PlutusFailure`, scriptInfo, causedBy }
    : { failure: failure ?? plain.slice(0, 300), detail: tail ?? [plain.slice(-300)] };
}

const median = (xs: bigint[]) => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[xs.length >> 1];

describe.skipIf(!REACHABLE)("K1 checkpoint", () => {
  let provider: ReturnType<typeof makeProvider>;
  let issuer: Account;
  let other: Account;
  let settingsPolicy: string;
  let settingsUtxo: UTxO;
  let script: PlutusScript;
  let hash: string;
  let addr: string;
  let unit: string;
  let state: UTxO;
  let cur: Header;
  let refScriptUtxo: UTxO;
  let junk: UTxO;
  // biome-ignore lint/suspicious/noExplicitAny: trees json
  let trees: any;

  const clear = () => CachedFetcher.wrap(provider).clearVolatile();

  async function builder(evaluate: boolean): Promise<TxBuilder> {
    if (evaluate) return devnetTxBuilder(provider);
    const s = await devnetSlotConfig();
    return new TxBuilder({
      network: customNetwork({ networkId: NETWORK_ID, systemStart: s.zeroTime, slotLengthMs: s.slotLength, epochLength: s.epochLength }),
      provider,
      evaluator: null,
    });
  }

  async function build(who: Account, parts: PartEntry[], evaluate = true): Promise<string> {
    clear();
    const b = await builder(evaluate);
    const { tx } = await b.build(parts, { payer: { changeAddress: who.address, utxos: await who.wallet.getUtxos() } });
    return who.wallet.signTx(tx, true);
  }

  async function confirmed(h: string, timeoutMs = 90_000): Promise<void> {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const r = await fetch(`${STORE_URL}txs/${h}`);
      if (r.ok) return;
      await new Promise((x) => setTimeout(x, 200));
    }
    throw new Error(`not confirmed ${h}`);
  }

  async function submit(signed: string): Promise<{ hash: string; confirmMs: number }> {
    const t0 = Date.now();
    let h: string;
    try {
      h = await provider.submitTx(signed);
    } finally {
      clear();
    }
    await confirmed(h);
    const confirmMs = Date.now() - t0;
    await waitForTx(provider, h);
    clear();
    return { hash: h, confirmMs };
  }

  function analyze(signed: string) {
    const tx = deserializeTx(signed);
    const reds = tx.witnessSet().redeemers()?.values() ?? [];
    return {
      fee: BigInt(tx.body().fee().toString()),
      size: signed.length / 2,
      redeemers: reds.map((r) => ({
        tag: Number(r.tag()) === 0 ? "spend" : Number(r.tag()) === 1 ? "mint" : String(r.tag()),
        mem: Number(r.exUnits().mem()),
        steps: Number(r.exUnits().steps()),
      })),
    };
  }

  /** Validity window starting at a slot boundary a few seconds in the past; posted_at = its lower bound. */
  async function window(offsetFromMs = -3000, lenMs = 180_000) {
    const b = await devnetTxBuilder(provider);
    const now = await chainNowMs();
    const from = b.timeAt(b.slotAt(now + offsetFromMs, "down"));
    return { from, until: from + lenMs };
  }

  async function stateOut(txHash: string): Promise<UTxO> {
    const outs = await provider.fetchUTxOs(txHash);
    const f = outs.find((o) => o.output.amount.some((a) => a.unit === unit));
    if (!f) throw new Error(`no state output in ${txHash}`);
    return f;
  }

  const prevHashOf = (h: Header) => b2b256(canonicalHeaderCbor(h));

  interface AdvOpts {
    next?: Partial<Header>;
    from?: number;
    until?: number;
    viaRef?: boolean;
    settings?: UTxO | null;
    signer?: Account;
    to?: string; // where the token goes
    lovelace?: bigint;
    extraInputs?: UTxO[]; // more script inputs
    spendUtxo?: UTxO; // what is spent as "the state"
    mintQty?: bigint; // mint under the policy
    evaluate?: boolean;
    noToken?: boolean;
  }

  async function advanceParts(o: AdvOpts = {}): Promise<{ parts: PartEntry[]; next: Header }> {
    const w = o.from !== undefined ? { from: o.from, until: o.until ?? o.from + 180_000 } : await window();
    const next: Header = {
      epoch: cur.epoch + 1,
      prev: prevHashOf(cur),
      stateRoot: Z32,
      eventsRoot: Z32,
      attRoot: Z32,
      postedAt: w.from,
      ...o.next,
    };
    const eu = o.evaluate === false ? { exUnits: BIG_EU } : {};
    const scr = o.viaRef ? { reference: refScriptUtxo } : script;
    const spent = o.spendUtxo ?? state;
    const parts: PartEntry[] = [
      spend.plutus({ utxo: spent, script: scr, datum: "inline", redeemer: { data: mConStr0([]), ...eu } } as never),
      ...(o.extraInputs ?? []).map((u) =>
        spend.plutus({ utxo: u, script: scr, datum: "inline", redeemer: { data: mConStr0([]), ...eu } } as never),
      ),
      output({
        address: o.to ?? addr,
        value: o.noToken
          ? { lovelace: BigInt(spent.output.amount.find((a) => a.unit === "lovelace")!.quantity) }
          : {
              lovelace: o.lovelace ?? BigInt(state.output.amount.find((a) => a.unit === "lovelace")!.quantity),
              ...(1n + (o.mintQty ?? 0n) > 0n ? { [unit]: 1n + (o.mintQty ?? 0n) } : {}),
            },
        datum: { type: "inline", data: headerData(next) },
      }),
      validity({ from: w.from, until: w.until }),
    ];
    if (o.settings !== null) parts.push(referenceInput({ utxo: o.settings ?? settingsUtxo }));
    parts.push(guard.pubKey({ keyHash: (o.signer ?? issuer).keyHash }));
    if (o.mintQty) parts.push(mint.plutus({ script, redeemer: { data: mConStr0([]), ...eu }, assets: { [TOKEN]: o.mintQty } } as never));
    return { parts, next };
  }

  async function doAdvance(o: AdvOpts = {}, label = "") {
    const { parts, next } = await advanceParts(o);
    const signed = await build(o.signer ?? issuer, parts);
    const a = analyze(signed);
    const { hash: h, confirmMs } = await submit(signed);
    state = await stateOut(h);
    const onchain = decodeHeader(state.output.plutusData!);
    expect(onchain).toEqual(next);
    cur = next;
    log(`ADVANCE ${label} epoch=${next.epoch} fee=${a.fee} size=${a.size} eu=${J(a.redeemers)} confirmMs=${confirmMs}`);
    return { hash: h, ...a, confirmMs, datumCbor: state.output.plutusData };
  }

  /** Build without local evaluation and submit: the node must reject. */
  async function expectNodeReject(name: string, o: AdvOpts): Promise<void> {
    let err: unknown;
    let stage = "build";
    try {
      const { parts } = await advanceParts({ ...o, evaluate: false });
      const signed = await build(o.signer ?? issuer, parts, false);
      stage = "submit";
      const res = await submit(signed);
      R.rejections[name] = { rejected: false, hash: res.hash };
    } catch (e) {
      err = e;
      R.rejections[name] = stage === "submit" ? { rejected: true, stage, ...nodeErr(e) } : { rejected: true, stage, error: errMsg(e) };
    }
    log(`REJECT ${name}:`, J(R.rejections[name]).slice(0, 600));
    save();
    expect(err).toBeDefined();
    expect(stage).toBe("submit");
  }

  beforeAll(async () => {
    provider = makeProvider();
    issuer = await fundedAccount(provider, [20_000, 20_000, 20_000, 5_000, 5_000]);
    other = await fundedAccount(provider, [10_000, 10_000]);
    trees = JSON.parse(readFileSync(TREES, "utf8"));

    // ---- A2: Settings with current = Constr0[issuerKeyHash] (as round-1 §4)
    clear();
    const seed = (await provider.fetchAddressUTxOs(issuer.address)).find((u) => u.output.amount.length === 1)!;
    const auth = { kind: "key", hash: issuer.keyHash } as const;
    const settingsScript = settingsTypedScript({
      seedUtxo: { txHash: seed.input.txHash, outputIndex: seed.input.outputIndex },
      proposeAuth: auth,
      applyAuth: auth,
      applyDelay: 0,
      settingsTokenName: SETTINGS_TOKEN_NAME,
    });
    settingsPolicy = scriptHashOf(settingsScript);
    const launchSigned = await build(
      issuer,
      launchParts({
        script: settingsScript,
        seedUtxo: seed,
        datum: { current: mConStr0([issuer.keyHash]), next: null, nextApply: null },
        applyAuth: auth,
        networkId: 0,
      }),
    );
    const launch = await submit(launchSigned);
    settingsUtxo = (await provider.fetchUTxOs(launch.hash)).find((o) =>
      o.output.amount.some((a) => a.unit === settingsPolicy + SETTINGS_TOKEN_NAME),
    )!;
    R.settings = { launchTx: launch.hash, policy: settingsPolicy, address: settingsScriptAddress(settingsScript, 0) };
    log("settings launched", launch.hash, settingsPolicy);
    save();
  }, 600_000);

  it("8.1 init: mint the thread token and lock it with the genesis datum", async () => {
    const bp = JSON.parse(readFileSync(BLUEPRINT, "utf8")) as { validators: { title: string; compiledCode: string; hash: string }[] };
    const v = bp.validators.find((x) => x.title === "checkpoint.checkpoint.mint")!;
    const vs = bp.validators.find((x) => x.title === "checkpoint.checkpoint.spend")!;
    R.blueprint = { mintSpendSameHash: v.hash === vs.hash, unappliedBytes: v.compiledCode.length / 2 };

    clear();
    const seed = (await provider.fetchAddressUTxOs(issuer.address)).find((u) => u.output.amount.length === 1)!;
    script = applyScript(v.compiledCode, [mConStr0([seed.input.txHash, seed.input.outputIndex]), settingsPolicy, SETTINGS_TOKEN_NAME]);
    hash = scriptHashOf(script);
    addr = scriptAddressOf(hash, 0);
    unit = hash + TOKEN;
    R.script = { hash, address: addr, appliedBytes: script.code.length / 2 / 1 };

    const w = await window();
    const genesis: Header = { epoch: 0, prev: Z32, stateRoot: Z32, eventsRoot: Z32, attRoot: Z32, postedAt: w.from };
    const parts: PartEntry[] = [
      spend.pubKey({ utxo: seed }),
      mint.plutus({ script, redeemer: { data: mConStr0([]) }, assets: { [TOKEN]: 1n } }),
      output({ address: addr, value: { [unit]: 1n }, datum: { type: "inline", data: headerData(genesis) } }),
      referenceInput({ utxo: settingsUtxo }),
      guard.pubKey({ keyHash: issuer.keyHash }),
      validity({ from: w.from, until: w.until }),
    ];
    const signed = await build(issuer, parts);
    const a = analyze(signed);
    const res = await submit(signed);
    state = await stateOut(res.hash);
    cur = genesis;
    const onchain = decodeHeader(state.output.plutusData!);
    expect(onchain).toEqual(genesis);
    // encoding check: on-chain inline datum bytes vs Plutus-canonical re-serialisation
    R.encoding = {
      onchainDatumCbor: state.output.plutusData,
      canonicalCbor: canonicalHeaderCbor(genesis),
      identical: state.output.plutusData === canonicalHeaderCbor(genesis),
    };
    R.init = {
      hash: res.hash,
      fee: a.fee,
      size: a.size,
      exUnits: a.redeemers,
      lockedLovelace: state.output.amount.find((x) => x.unit === "lovelace")!.quantity,
      confirmMs: res.confirmMs,
      scriptBytesApplied: script.code.length / 2,
    };
    log("INIT", J(R.init), "encodingIdentical", R.encoding.identical);
    save();
  }, 300_000);

  it("8.1 advance 0->1->2->3 inline, then 3->4->5->6 via a reference script; roots from 10/1k/100k trees", async () => {
    const sizes = ["10", "1000", "100000"];
    R.advanceInline = [];
    for (const n of sizes) {
      const t = trees.sized[n];
      R.advanceInline.push({ leaves: n, ...(await doAdvance({ next: { stateRoot: t.stateRoot, eventsRoot: t.eventsRoot } }, `inline/${n}`)) });
      save();
    }
    // reference-script UTxO, parked at the checkpoint address (unspendable: no token, no valid datum path)
    const refSigned = await build(issuer, [output({ address: addr, value: {}, scriptRef: script })]);
    const ref = await submit(refSigned);
    refScriptUtxo = (await provider.fetchUTxOs(ref.hash)).find((o) => o.output.address === addr)!;
    R.refScript = {
      hash: ref.hash,
      deposit: refScriptUtxo.output.amount.find((x) => x.unit === "lovelace")!.quantity,
      fee: analyze(refSigned).fee,
    };
    log("REFSCRIPT", J(R.refScript));
    R.advanceRef = [];
    for (const n of sizes) {
      const t = trees.sized[n];
      R.advanceRef.push({ leaves: n, ...(await doAdvance({ viaRef: true, next: { stateRoot: t.stateRoot, eventsRoot: t.eventsRoot } }, `ref/${n}`)) });
      save();
    }
    R.summary = {
      inlineFeeMedian: median(R.advanceInline.map((x: { fee: bigint }) => x.fee)),
      refFeeMedian: median(R.advanceRef.map((x: { fee: bigint }) => x.fee)),
      inlineFees: R.advanceInline.map((x: { fee: bigint }) => x.fee),
      refFees: R.advanceRef.map((x: { fee: bigint }) => x.fee),
    };
    log("CHEAPEST_FEE", J(R.summary));
    save();
  }, 900_000);

  it("8.3 read state_root back from the devnet datum and verify an off-chain proof against it", async () => {
    const m = trees.main;
    await doAdvance({ viaRef: true, next: { stateRoot: m.stateRoot, eventsRoot: m.eventsRoot } }, "main-10k");
    clear();
    const live = (await provider.fetchAddressUTxOs(addr)).filter((u) => u.output.amount.some((a) => a.unit === unit));
    expect(live.length).toBe(1);
    const h = decodeHeader(live[0].output.plutusData!);
    const { verifyTwoLevel } = (await import(`${SPIKE}/mpf-trees/verify.mjs`)) as {
      verifyTwoLevel: (s: unknown, root: string) => boolean;
    };
    const ok = verifyTwoLevel(m.sample, h.stateRoot);
    const bad = verifyTwoLevel({ ...m.sample, balance: m.sample.balance + 1 }, h.stateRoot);
    R.readBack = { stateRootOnChain: h.stateRoot, matchesTree: h.stateRoot === m.stateRoot, proofVerifies: ok, wrongBalanceVerifies: bad, epoch: h.epoch };
    log("READBACK", J(R.readBack));
    save();
    expect(ok).toBe(true);
    expect(bad).toBe(false);
  }, 300_000);

  it("8.2 rejections (built without local evaluation, submitted to the node)", async () => {
    // junk UTxO at the script address carrying a well-formed header but no token
    const jSigned = await build(issuer, [
      output({ address: addr, value: { lovelace: 3_000_000n }, datum: { type: "inline", data: headerData(cur) } }),
    ]);
    const j = await submit(jSigned);
    junk = (await provider.fetchUTxOs(j.hash)).find((o) => o.output.address === addr)!;
    // fake Settings: same address and datum as the real one, no NFT
    const fSigned = await build(issuer, [
      output({
        address: settingsUtxo.output.address,
        value: { lovelace: 3_000_000n },
        datum: { type: "inline", data: settingsDatumToData({ current: mConStr0([issuer.keyHash]), next: null, nextApply: null } as never) },
      }),
    ]);
    const f = await submit(fSigned);
    const fake = (await provider.fetchUTxOs(f.hash)).find((o) => o.output.address === settingsUtxo.output.address)!;

    const w = await window();
    const cases: [string, AdvOpts][] = [
      ["notSignedByIssuer", { signer: other }],
      ["settingsRefMissing", { settings: null }],
      ["fakeSettingsNoNft", { settings: fake }],
      ["epochPlus2", { next: { epoch: cur.epoch + 2 } }],
      ["sameEpoch", { next: { epoch: cur.epoch } }],
      ["wrongPrevHash", { next: { prev: "11".repeat(32) } }],
      ["tokenSentElsewhere", { to: issuer.address, lovelace: 2_500_000n }],
      ["secondTokenMinted", { mintQty: 1n }],
      ["tokenBurned", { mintQty: -1n }],
      ["twoScriptInputs", { extraInputs: [junk] }],
      ["junkSpentAsState", { spendUtxo: junk, noToken: true }],
      ["postedAtOutsideValidity", { from: w.from, until: w.until, next: { postedAt: w.until + 60_000 } }],
      ["postedAtNotAfterPrevious", { from: w.from, until: w.until, next: { postedAt: cur.postedAt } }],
    ];
    // postedAtNotAfterPrevious: posted_at == old posted_at lies before the window, so also give a
    // variant whose window starts at old posted_at (in range, but not greater than old)
    for (const [name, o] of cases) await expectNodeReject(name, o);
    await expectNodeReject("postedAtEqualPrevious_inRange", {
      from: cur.postedAt,
      until: (await chainNowMs()) + 120_000,
      next: { postedAt: cur.postedAt },
    });
    // control: the same no-evaluation path with valid inputs is accepted (proves the rejections are the validator's)
    const { parts } = await advanceParts({ viaRef: true, evaluate: false });
    const ctlSigned = await build(issuer, parts, false);
    const ctl = await submit(ctlSigned);
    state = await stateOut(ctl.hash);
    cur = decodeHeader(state.output.plutusData!);
    R.rejectionControl = { hash: ctl.hash, accepted: true, epoch: cur.epoch };
    log("CONTROL accepted", ctl.hash);
    save();
  }, 900_000);

  it("8.4 confirmation time; rejected wrong-prev checkpoint rebuilt with the same epoch succeeds", async () => {
    let rejected: string | undefined;
    try {
      const { parts } = await advanceParts({ viaRef: true, evaluate: false, next: { prev: "22".repeat(32) } });
      await submit(await build(issuer, parts, false));
    } catch (e) {
      rejected = J(nodeErr(e));
    }
    expect(rejected).toBeDefined();
    const epochTried = cur.epoch + 1;
    const ok = await doAdvance({ viaRef: true }, "rebuilt");
    expect(cur.epoch).toBe(epochTried);
    const confirms = [
      ...R.advanceInline.map((x: { confirmMs: number }) => x.confirmMs),
      ...R.advanceRef.map((x: { confirmMs: number }) => x.confirmMs),
      ok.confirmMs,
    ];
    R.retry = { rejectedError: rejected, rebuiltHash: ok.hash, rebuiltEpoch: cur.epoch };
    R.confirmMs = { all: confirms, median: [...confirms].sort((a, b) => a - b)[confirms.length >> 1], max: Math.max(...confirms) };
    log("RETRY", J(R.retry), "CONFIRM", J(R.confirmMs));
    save();
  }, 300_000);
});
