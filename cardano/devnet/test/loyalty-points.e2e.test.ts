// DRAFT: template for the C2 devnet end-to-end test (cardano/spec/loyalty-points.md).
// Not run by `just test` yet; it is wired in at milestone C2.
//
// It proves, against IOG's CIP-113 core on a Yaci devnet, that the issuer alone
// can mint into a keyless placeholder position, top it up and burn from it
// through the third-party path, while a holder (transfer-path) spend fails.
// The logic scripts below are signature-only native scripts; the real
// loyalty_points validators replace them at C1.
//
// Dependencies: the contracts-library MeshJS e2e harness, which is not part of
// the published @contracts-library/meshjs package:
//   - ../src/cip113/deploy  (deployCore: the CIP-113 core bootstrap)
//   - ../src/devnet         (fundedAccount, buildWith, signAndSubmit, waitForTx, ...)
// Source: github.com/input-output-hk/contracts-library, offchain/meshjs/e2e/src,
// commit 34747a1 (Apache-2.0). At C2 these files are vendored next to this test
// (with attribution) and the imports below point at the vendored copies.

/**
 * SPIKE (throwaway): can an issuer alone, holding one key, mint CIP-113
 * programmable tokens into a PLB position owned by a keyless placeholder stake
 * credential, and later burn part of that position through the third-party
 * path, re-creating the remainder under the same placeholder?
 *
 * Module wiring (custom, minimal): the registry node's logic credentials are
 * NATIVE scripts (script credentials, run as withdraw-0s):
 *   - minting_logic     = sig(issuer)
 *   - third_party_logic = all[sig(issuer)]   (distinct hash, same rule)
 *   - transfer_logic    = all[]              (always true: isolates the core's
 *                                             owner check on the transfer path)
 *   - unfracking_logic  = empty vkey (forbidden), global_state_cs = ""
 */

import {
  baseSpendRedeemer,
  credentialToData,
  applyScript,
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
  transferAct,
  transferRedeemer,
  type WithdrawalKey,
  withdrawalIndexOf,
} from "@contracts-library/meshjs";
import {
  type Asset,
  guard,
  mConStr0,
  mint,
  type NativeScript,
  output,
  type PartEntry,
  referenceInput,
  resolveNativeScriptHash,
  spend,
  type UTxO,
  withdrawal,
} from "@meshsdk/core";
import { blake2b } from "@meshsdk/core-cst";
import { beforeAll, describe, expect, it } from "vitest";

import { type Deployment, deployCore } from "../src/cip113/deploy";
import {
  type Account,
  buildWith,
  fundedAccount,
  makeProvider,
  REACHABLE,
  registerStakeCredential,
  signAndSubmit,
  waitForTx,
} from "../src/devnet";

const N = 1000n;
const M = 300n;
const MIN_ADA = 2_000_000n;
const TOKEN = Buffer.from("PTS").toString("hex");
const POSITION_DATUM = mConStr0([]);

const PLACEHOLDER = blake2b.hash(
  Buffer.from("spike-salt" + "customer-1").toString("hex") as never,
  28,
) as unknown as string;

const log = (...a: unknown[]) => console.log("[spike]", ...a);

describe.skipIf(!REACHABLE)("CIP-113 placeholder-owner spike", () => {
  let provider: ReturnType<typeof makeProvider>;
  let d: Deployment;
  let issuer: Account;
  let mintLogic: NativeScript;
  let tpLogic: NativeScript;
  let xferLogic: NativeScript;
  let mintLogicHash: string;
  let tpLogicHash: string;
  let xferLogicHash: string;
  let issuanceMint: ReturnType<typeof applyScript>;
  let cipPolicy: string;
  let node: UTxO;
  let unit: string;

  const w0native = (script: NativeScript): PartEntry =>
    withdrawal.native({ script, amount: 0n });

  const w0 = (
    script: ReturnType<typeof applyScript>,
    data: Parameters<typeof withdrawal.plutus>[0]["redeemer"]["data"],
  ): PartEntry => withdrawal.plutus({ script, redeemer: { data }, amount: 0n });

  async function submit(who: Account, parts: PartEntry[]): Promise<string> {
    const tx = await buildWith(provider, who, parts);
    const hash = await signAndSubmit(who, tx);
    await waitForTx(provider, hash);
    return hash;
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

  function wdrlIdx(hashes: string[]): number {
    const keys: WithdrawalKey[] = hashes.map((hash) => ({ hash, isScript: true }));
    return withdrawalIndexOf(keys, {
      hash: d.core.programmableLogicGlobalHash,
      isScript: true,
    });
  }

  /** Mint `amount` to the PLB position owned by `ownerStakeHash` (issuer signs). */
  function mintParts(ownerStakeHash: string, amount: bigint): PartEntry[] {
    return [
      guard.pubKey({ keyHash: issuer.keyHash }),
      mint.plutus({
        script: issuanceMint,
        redeemer: {
          data: (tx) => issuanceMintRedeemer(tx.referenceInput(d.refs.protocolParams)),
        },
        assets: { [TOKEN]: amount },
      }),
      w0native(mintLogic),
      w0(d.core.issuanceLogic, (tx) =>
        issuanceLogicRedeemer([
          { policy: cipPolicy, index: tx.referenceInput(node), proof: "ref" },
        ]),
      ),
      output({
        address: plbAddress(d, ownerStakeHash),
        value: [
          { unit: "lovelace", quantity: MIN_ADA.toString() },
          { unit, quantity: amount.toString() },
        ],
        datum: { type: "inline", data: POSITION_DATUM },
      }),
      referenceInput({ utxo: d.refs.protocolParams }),
      referenceInput({ utxo: node }),
    ];
  }

  /** Third-party burn of `burn` from `position`, remainder re-created in place. */
  function thirdPartyBurnParts(position: UTxO, burn: bigint): PartEntry[] {
    return thirdPartyDeltaParts(position, -burn);
  }

  /** Third-party spend of `position`, mint/burn `delta`, re-create in place. */
  function thirdPartyDeltaParts(position: UTxO, delta: bigint): PartEntry[] {
    const burn = -delta;
    const remaining = qty(position, unit) - burn;
    const idx = wdrlIdx([
      d.core.programmableLogicGlobalHash,
      d.core.thirdPartyHash,
      tpLogicHash,
      mintLogicHash,
      d.core.issuanceLogicHash,
    ]);
    log("third-party burn wdrl_idx (PLG position in sorted withdrawals) =", idx);
    const value: Asset[] = position.output.amount
      .filter((a) => a.unit !== unit)
      .concat(remaining > 0n ? [{ unit, quantity: remaining.toString() }] : []);
    return [
      guard.pubKey({ keyHash: issuer.keyHash }),
      spend.plutus({
        utxo: position,
        script: d.core.programmableLogicBase,
        redeemer: {
          data: (tx) =>
            baseSpendRedeemer(tx.referenceInput(d.refs.protocolParams), idx),
        },
      }),
      w0(d.core.programmableLogicGlobal, thirdPartyAct()),
      w0(d.core.thirdParty, (tx) =>
        thirdPartyRedeemer(tx.referenceInput(node), tx.output("paired")),
      ),
      w0native(tpLogic),
      mint.plutus({
        script: issuanceMint,
        redeemer: {
          data: (tx) => issuanceMintRedeemer(tx.referenceInput(d.refs.protocolParams)),
        },
        assets: { [TOKEN]: -burn },
      }),
      w0native(mintLogic),
      w0(d.core.issuanceLogic, (tx) =>
        issuanceLogicRedeemer([
          { policy: cipPolicy, index: tx.referenceInput(node), proof: "ref" },
        ]),
      ),
      output({
        label: "paired",
        address: position.output.address,
        value,
        datum: { type: "inline", data: POSITION_DATUM },
      }),
      referenceInput({ utxo: d.refs.protocolParams }),
      referenceInput({ utxo: node }),
    ];
  }

  /** Transfer-path spend of `position` (owner path), moving it to `to`. */
  function transferPathParts(
    position: UTxO,
    to: string,
    ownerKeyHash: string,
  ): PartEntry[] {
    const idx = wdrlIdx([
      d.core.programmableLogicGlobalHash,
      d.core.transferHash,
      xferLogicHash,
    ]);
    return [
      guard.pubKey({ keyHash: ownerKeyHash }),
      spend.plutus({
        utxo: position,
        script: d.core.programmableLogicBase,
        redeemer: {
          data: (tx) =>
            baseSpendRedeemer(tx.referenceInput(d.refs.protocolParams), idx),
        },
      }),
      w0(d.core.programmableLogicGlobal, transferAct()),
      w0(d.core.transfer, (tx) =>
        transferRedeemer([{ nodeIdx: tx.referenceInput(node) }]),
      ),
      w0native(xferLogic),
      output({
        address: to,
        value: position.output.amount,
        datum: { type: "inline", data: POSITION_DATUM },
      }),
      referenceInput({ utxo: d.refs.protocolParams }),
      referenceInput({ utxo: node }),
    ];
  }

  beforeAll(async () => {
    provider = makeProvider();
    const corePayer = await fundedAccount(
      provider,
      [20_000, 20_000, 20_000, 20_000, 20_000, 20_000, 20_000, 20_000],
    );
    d = await deployCore(provider, corePayer);
    log("core deployed", {
      plb: d.core.programmableLogicBaseCred.hash,
      plg: d.core.programmableLogicGlobalHash,
      transfer: d.core.transferHash,
      thirdParty: d.core.thirdPartyHash,
      issuanceLogic: d.core.issuanceLogicHash,
      paramsPolicy: d.core.paramsPolicy,
      registryNodeCs: d.core.registryNodeCs,
    });

    issuer = await fundedAccount(provider);
    mintLogic = { type: "sig", keyHash: issuer.keyHash };
    tpLogic = { type: "all", scripts: [{ type: "sig", keyHash: issuer.keyHash }] };
    xferLogic = { type: "all", scripts: [] };
    mintLogicHash = resolveNativeScriptHash(mintLogic);
    tpLogicHash = resolveNativeScriptHash(tpLogic);
    xferLogicHash = resolveNativeScriptHash(xferLogic);
    for (const h of [mintLogicHash, tpLogicHash, xferLogicHash]) {
      await registerStakeCredential(provider, issuer, h);
    }

    issuanceMint = applyScript(d.issuanceMintCode, [
      credentialToData({ kind: "script", hash: mintLogicHash }),
      d.core.paramsPolicy,
    ]);
    cipPolicy = scriptHashOf(issuanceMint);
    unit = cipPolicy + TOKEN;
    log("module", {
      issuer: issuer.keyHash,
      mintLogicHash,
      tpLogicHash,
      xferLogicHash,
      cipPolicy,
      placeholder: PLACEHOLDER,
    });

    // Registry insert (covering = origin node).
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
    const regHash = await submit(issuer, [
      guard.pubKey({ keyHash: issuer.keyHash }),
      spend.plutus({
        utxo: d.refs.originNode,
        script: d.core.registry,
        redeemer: { data: mConStr0([]) },
      }),
      mint.plutus({
        script: d.core.registry,
        redeemer: {
          data: registryInsertRedeemer(cipPolicy, {
            kind: "script",
            hash: mintLogicHash,
          }),
        },
        assets: { [cipPolicy]: 1n },
      }),
      w0native(mintLogic),
      [{ ...origin, next: cipPolicy }, newNode].map((n) =>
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
    ]);
    log("registry insert tx", regHash);
    node = await outputHolding(regHash, d.core.registryNodeCs + cipPolicy);
  }, 900_000);

  let position: UTxO;

  it("(a) issuer alone mints N to PLB + placeholder", async () => {
    const placeholderPlb = plbAddress(d, PLACEHOLDER);
    const hash = await submit(issuer, mintParts(PLACEHOLDER, N));
    log("MINT tx", hash, "->", placeholderPlb);
    position = await outputHolding(hash, unit);
    expect(position.output.address).toBe(placeholderPlb);
    expect(qty(position, unit)).toBe(N);
  }, 300_000);

  it("(b) issuer alone burns M via third-party, N-M re-created under placeholder", async () => {
    const hash = await submit(issuer, thirdPartyBurnParts(position, M));
    log("BURN tx", hash);
    const after = await outputHolding(hash, unit);
    expect(after.output.address).toBe(position.output.address);
    expect(qty(after, unit)).toBe(N - M);
    const atPlb = await provider.fetchAddressUTxOs(position.output.address);
    log(
      "placeholder PLB UTxOs after burn:",
      atPlb.map((u) => ({ ref: `${u.input.txHash}#${u.input.outputIndex}`, amount: u.output.amount })),
    );
    position = after;
  }, 300_000);

  it("(b2) issuer alone earns +200 on the existing position via third-party (T2)", async () => {
    const hash = await submit(issuer, thirdPartyDeltaParts(position, 200n));
    log("EARN (third-party, +200) tx", hash);
    const after = await outputHolding(hash, unit);
    expect(after.output.address).toBe(position.output.address);
    expect(qty(after, unit)).toBe(N - M + 200n);
    // burn it back so the rest of the spike sees N - M
    const hash2 = await submit(issuer, thirdPartyBurnParts(after, 200n));
    log("BURN back 200 tx", hash2);
    position = await outputHolding(hash2, unit);
    expect(qty(position, unit)).toBe(N - M);
  }, 300_000);

  it("(c) transfer-path spend of the placeholder position is rejected", async () => {
    // The only key we have is the issuer's; the placeholder has no key.
    let err: unknown;
    try {
      await submit(
        issuer,
        transferPathParts(position, plbAddress(d, issuer.keyHash), PLACEHOLDER),
      );
    } catch (e) {
      err = e;
    }
    log("transfer-path attempt (placeholder as required signer) error:", String((err as Error)?.message ?? err).slice(0, 1500));
    expect(err).toBeDefined();

    // Variant without declaring the placeholder as required signer.
    let err2: unknown;
    try {
      const parts = transferPathParts(position, plbAddress(d, issuer.keyHash), issuer.keyHash);
      await submit(issuer, parts);
    } catch (e) {
      err2 = e;
    }
    log("transfer-path attempt (issuer signs only) error:", String((err2 as Error)?.message ?? err2).slice(0, 1500));
    expect(err2).toBeDefined();
  }, 300_000);

  it("(d) control: the same transfer-path shape succeeds for a keyed owner", async () => {
    const holder = await fundedAccount(provider);
    const mintHash = await submit(issuer, mintParts(holder.keyHash, 50n));
    const held = await outputHolding(mintHash, unit);
    const hash = await submit(
      holder,
      transferPathParts(held, plbAddress(d, issuer.keyHash), holder.keyHash),
    );
    log("CONTROL transfer-path tx", hash);
    const moved = await outputHolding(hash, unit);
    expect(moved.output.address).toBe(plbAddress(d, issuer.keyHash));
  }, 300_000);

  it("(e) the placeholder position is still intact after the rejected attempts", async () => {
    const utxos = await provider.fetchAddressUTxOs(position.output.address);
    const total = utxos.reduce((s, u) => s + qty(u, unit), 0n);
    log("placeholder balance:", total.toString());
    expect(total).toBe(N - M);
  }, 60_000);

  it("(f) burning the whole remainder via third-party leaves a token-less shell", async () => {
    const [pos] = (await provider.fetchAddressUTxOs(position.output.address)).filter(
      (u) => qty(u, unit) > 0n,
    );
    const hash = await submit(issuer, thirdPartyBurnParts(pos, qty(pos, unit)));
    log("BURN-ALL tx", hash);
    const outs = await provider.fetchUTxOs(hash);
    const shell = outs.filter((o) => o.output.address === pos.output.address);
    log("shell outputs at placeholder PLB:", JSON.stringify(shell.map((o) => o.output.amount)));
    expect(shell.length).toBe(1);
    expect(qty(shell[0], unit)).toBe(0n);
  }, 300_000);
});
