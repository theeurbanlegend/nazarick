import { getBundledValidators, hasBundledBlueprint } from "./contract.js";
import {
  createGiftCardContractFromEnv,
  createWalletFromEnv,
  DEPLOYMENT_FILE,
  type GiftCardEnv,
  ledgerDeploymentFile,
  loadDeployment,
  loadEnv,
  loadLedgerDeployment,
  resolveNetwork,
  saveDeployment,
  saveLedgerDeployment,
  topupOnDevnet,
  waitForTx,
  waitUntil,
} from "./node.js";
import { buildInitTx, launchIssuerSettings, LedgerCheckpoints } from "./ledger-chain.js";
import { chainTime, launchSettings, settingsRefFor } from "./settings.js";

// Runnable entry point for `just dev` / `npm start` and the Settings and gift
// card commands. It submits real transactions when the blueprint is bundled and
// the required environment variables are present, and degrades to guidance
// otherwise. The blueprint is bundled from ../blueprint/plutus.json before this
// runs (the npm "pre" hooks call scripts/bundle-blueprint.mjs).
//
//   npm start                                 # status: blueprint + env + settings
//   npx tsx src/cli.ts settings-init [delayMs] # launch the Settings instance
//   npx tsx src/cli.ts pause | unpause         # propose + apply the pause flag
//   npx tsx src/cli.ts create <name> <lovelace>
//   npx tsx src/cli.ts redeem <createTxHash>
//   npx tsx src/cli.ts ledger-deploy [delayMs]  # issuer Settings, init, reference script
//   npx tsx src/cli.ts ledger-status            # the deployed ledger's on-chain header

async function printStatus(): Promise<void> {
  if (!hasBundledBlueprint()) {
    console.log("No blueprint bundled.");
    console.log(
      "Build the on-chain component first:  just -f ../on-chain/Justfile build",
    );
    return;
  }

  const { giftCard, redeem } = getBundledValidators();
  console.log("Bundled on-chain blueprint:");
  console.log(`  gift_card (mint):  ${giftCard.length} hex chars`);
  console.log(`  redeem    (spend): ${redeem.length} hex chars`);
  console.log("");

  const env = loadEnv();
  if (!env.ok) {
    console.log("To submit transactions, set the following (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
    return;
  }

  const deployment = loadDeployment();
  if (deployment === null) {
    console.log("Environment ready. No Settings instance yet; launch one with:");
    console.log("  npx tsx src/cli.ts settings-init");
    return;
  }
  const { settings } = await createGiftCardContractFromEnv({ env: env.env, deployment });
  try {
    const state = await settings.read();
    console.log(`Settings: pause_protocol = ${state.paused}`);
    if (state.pending) {
      const at = new Date(state.pending.applyAfter).toISOString();
      console.log(`  pending: pause_protocol = ${state.pending.paused} (apply after ${at})`);
    }
  } catch (err) {
    console.log(err instanceof Error ? err.message : String(err));
  }
}

function requireEnv(): GiftCardEnv {
  if (!hasBundledBlueprint()) {
    throw new Error(
      "No blueprint bundled. Build on-chain first: " +
        "just -f ../on-chain/Justfile build",
    );
  }
  const env = loadEnv();
  if (!env.ok) {
    throw new Error(
      `Missing required configuration: ${env.missing.join(", ")}. ` +
        "See .env.example.",
    );
  }
  return env.env;
}

async function connect() {
  const env = requireEnv();
  const deployment = loadDeployment();
  if (deployment === null) {
    throw new Error(
      `No Settings instance (${DEPLOYMENT_FILE} missing). Launch one first: ` +
        "npx tsx src/cli.ts settings-init",
    );
  }
  return createGiftCardContractFromEnv({ env, deployment });
}

async function settingsInit(applyDelay: number): Promise<void> {
  const env = requireEnv();
  const { wallet, provider } = await createWalletFromEnv(env);

  // On a local devnet, top the wallet up from the faucet so a fresh wallet has
  // funds + collateral. Amount is in ADA. No-op (and not needed) on Blockfrost.
  const address = await wallet.getChangeAddress();
  if (await topupOnDevnet(provider, address, "10000")) {
    console.log(`Funded ${address.slice(0, 20)}… from the devnet faucet.`);
  }

  const { built, deployment } = await launchSettings({
    provider,
    wallet,
    network: await resolveNetwork(env, provider),
    applyDelay,
  });
  await built.sign();
  await built.submit();
  const { txHash } = built;
  await waitForTx(provider, txHash, address);
  saveDeployment(deployment);

  console.log("Settings launched with pause_protocol = false.");
  console.log(`  tx: ${txHash}`);
  console.log(`  saved to ${DEPLOYMENT_FILE}; gift cards are bound to it.`);
}

async function setPaused(paused: boolean): Promise<void> {
  const { settings, provider, wallet } = await connect();
  const address = await wallet.getChangeAddress();

  // The settings validator rejects a proposal that doesn't change the value.
  const state = await settings.read();
  if (state.paused === paused && state.pending === null) {
    console.log(`Already pause_protocol = ${paused}; nothing to do.`);
    return;
  }

  let applyAfter: number;
  if (state.pending?.paused === paused) {
    applyAfter = state.pending.applyAfter;
    console.log(`pause_protocol = ${paused} is already proposed; applying it.`);
  } else {
    const proposal = await settings.proposePaused(paused);
    await proposal.built.sign();
    await proposal.built.submit();
    const proposeTx = proposal.built.txHash;
    console.log(`Proposed pause_protocol = ${paused}.`);
    console.log(`  tx: ${proposeTx}`);
    await waitForTx(provider, proposeTx, address);
    applyAfter = proposal.applyAfter;
  }

  console.log(`Waiting until ${new Date(applyAfter).toISOString()} to apply it…`);
  await waitUntil(provider, applyAfter);

  const apply = await settings.apply();
  await apply.sign();
  await apply.submit();
  const applyTx = apply.txHash;
  await waitForTx(provider, applyTx, address);
  console.log(`Applied: pause_protocol = ${paused}.`);
  console.log(`  tx: ${applyTx}`);
}

async function create(tokenName: string, lovelace: string): Promise<void> {
  const { contract, wallet, provider } = await connect();

  const address = await wallet.getChangeAddress();
  const topped = await topupOnDevnet(provider, address, "10000"); // 10,000 ADA
  if (topped) console.log(`Funded ${address.slice(0, 20)}… from the devnet faucet.`);

  const built = await contract.createGiftCard(tokenName, { lovelace: BigInt(lovelace) });
  await built.sign(); // the wallet signs
  await built.submit();
  const { txHash } = built;
  await waitForTx(provider, txHash, address);

  console.log(`Gift card "${tokenName}" created.`);
  console.log(`  tx: ${txHash}`);
  console.log("Redeem it with:");
  console.log(`  npx tsx src/cli.ts redeem ${txHash}`);
}

async function redeem(createTxHash: string): Promise<void> {
  const { contract, provider, wallet } = await connect();

  const giftCardUtxo = await contract.getGiftCardUtxo(createTxHash);
  if (giftCardUtxo === undefined) {
    throw new Error(
      `No gift-card UTxO (output with an inline datum) found in tx ${createTxHash}.`,
    );
  }

  const built = await contract.redeemGiftCard(giftCardUtxo);
  await built.sign();
  await built.submit();
  const { txHash } = built;
  await waitForTx(provider, txHash, await wallet.getChangeAddress());

  console.log("Gift card redeemed; assets released to your wallet.");
  console.log(`  tx: ${txHash}`);
}

/**
 * Deploys the checkpoint ledger in three transactions (spec §7): the issuer's
 * Settings, the init, and the reference script. Each step is recorded as soon
 * as it lands, and a step already recorded is skipped, so a failed run resumes.
 */
async function ledgerDeploy(applyDelay: number): Promise<void> {
  const env = requireEnv();
  const { wallet, provider } = await createWalletFromEnv(env);
  const network = await resolveNetwork(env, provider);
  const address = await wallet.getChangeAddress();
  const path = ledgerDeploymentFile(env);
  if (await topupOnDevnet(provider, address, "10000")) {
    console.log(`Funded ${address.slice(0, 20)}… from the devnet faucet.`);
  }

  let record = loadLedgerDeployment(path);
  if (record === null) {
    const launch = await launchIssuerSettings({ provider, wallet, network, applyDelay });
    await launch.built.sign();
    await launch.built.submit();
    await waitForTx(provider, launch.built.txHash, address);
    record = { network: env.network, settings: launch.deployment, txs: { settings: launch.built.txHash } };
    saveLedgerDeployment(record, path);
    console.log(`Issuer Settings launched: ${launch.built.txHash}`);
  }
  const networkId = env.networkId;
  const settings = settingsRefFor(record.settings, networkId);

  if (record.ledger === undefined) {
    const init = await buildInitTx({ provider, network, wallet, settings, postedAt: await chainTime(provider) });
    await init.built.sign();
    await init.built.submit();
    await waitForTx(provider, init.built.txHash, address);
    record = {
      ...record,
      ledger: init.deployment,
      policyId: init.script.policyId,
      scriptAddress: init.script.address,
      txs: { ...record.txs, init: init.built.txHash },
    };
    saveLedgerDeployment(record, path);
    console.log(`Ledger initialised: ${init.built.txHash}`);
  }

  if (record.ledger!.referenceScript === undefined) {
    const ledger = new LedgerCheckpoints({ provider, network, wallet, deployment: record.ledger! });
    const built = await ledger.buildReferenceScriptTx();
    await built.sign();
    await built.submit();
    await waitForTx(provider, built.txHash, address);
    const index = (await provider.fetchUTxOs(built.txHash)).find((u) => u.output.scriptRef)!.input.outputIndex;
    record = {
      ...record,
      ledger: { ...record.ledger!, referenceScript: { txHash: built.txHash, outputIndex: index } },
      txs: { ...record.txs, referenceScript: built.txHash },
    };
    saveLedgerDeployment(record, path);
    console.log(`Reference script stored: ${built.txHash}#${index}`);
  }

  console.log("");
  console.log(`Ledger deployed on ${env.network}; recorded in ${path}.`);
  console.log(`  thread policy id: ${record.policyId}`);
  console.log(`  state address:    ${record.scriptAddress}`);
  console.log(`  Settings NFT:     ${settings.policyId}${settings.tokenName} at ${settings.address}`);
  console.log(`  issuer key hash:  ${record.settings.authKeyHash}`);
}

async function ledgerStatus(): Promise<void> {
  const env = requireEnv();
  const record = loadLedgerDeployment(ledgerDeploymentFile(env));
  if (record?.ledger === undefined) {
    throw new Error("No ledger deployed on this network. Run: npx tsx src/cli.ts ledger-deploy");
  }
  const { wallet, provider } = await createWalletFromEnv(env);
  const network = await resolveNetwork(env, provider);
  const ledger = new LedgerCheckpoints({ provider, network, wallet, deployment: record.ledger });
  const { utxo, header } = await ledger.readState();
  console.log(`State UTxO: ${utxo.input.txHash}#${utxo.input.outputIndex}`);
  console.log(JSON.stringify(header, null, 2));
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);

  switch (command) {
    case undefined:
    case "status":
      await printStatus();
      break;
    case "settings-init": {
      const delay = Number(args[0] ?? "0");
      if (!Number.isSafeInteger(delay) || delay < 0) {
        throw new Error("usage: settings-init [applyDelayMs]");
      }
      await settingsInit(delay);
      break;
    }
    case "pause":
      await setPaused(true);
      break;
    case "unpause":
      await setPaused(false);
      break;
    case "create":
      if (args.length < 2) {
        throw new Error("usage: create <tokenName> <lovelace>");
      }
      await create(args[0]!, args[1]!);
      break;
    case "redeem":
      if (args.length < 1) {
        throw new Error("usage: redeem <createTxHash>");
      }
      await redeem(args[0]!);
      break;
    case "ledger-deploy": {
      const delay = Number(args[0] ?? "0");
      if (!Number.isSafeInteger(delay) || delay < 0) {
        throw new Error("usage: ledger-deploy [applyDelayMs]");
      }
      await ledgerDeploy(delay);
      break;
    }
    case "ledger-status":
      await ledgerStatus();
      break;
    default:
      throw new Error(
        `Unknown command "${command}". ` +
          "Use: status | settings-init | pause | unpause | create | redeem | ledger-deploy | ledger-status",
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
