import { bundledBlueprint, findValidator, hasBundledBlueprint } from "./chain.js";
import {
  type ChainEnv,
  createWalletFromEnv,
  ledgerDeploymentFile,
  loadEnv,
  loadLedgerDeployment,
  resolveNetwork,
  saveLedgerDeployment,
  topupOnDevnet,
  waitForTx,
} from "./node.js";
import { buildInitTx, launchIssuerSettings, LedgerCheckpoints } from "./ledger-chain.js";
import { chainTime, settingsRefFor } from "./settings.js";

// Runnable entry point for `just dev` / `npm start` and the ledger commands. It
// submits real transactions when the blueprint is bundled and the required
// environment variables are present, and degrades to guidance otherwise. The
// blueprint is bundled from ../blueprint/plutus.json before this runs (the npm
// "pre" hooks call scripts/bundle-blueprint.mjs).
//
//   npm start                                   # status: blueprint, env, ledger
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

  const checkpoint = findValidator(bundledBlueprint!, "checkpoint.mint");
  console.log("Bundled on-chain blueprint:");
  console.log(`  checkpoint (mint + spend): ${checkpoint.length} hex chars`);
  console.log("");

  const env = loadEnv();
  if (!env.ok) {
    console.log("To submit transactions, set the following (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
    return;
  }

  const path = ledgerDeploymentFile(env.env);
  const record = loadLedgerDeployment(path);
  if (record?.ledger === undefined) {
    console.log(`Environment ready. No ledger deployed on ${env.env.network} yet; deploy one with:`);
    console.log("  npx tsx src/cli.ts ledger-deploy");
    return;
  }
  console.log(`Ledger on ${env.env.network} (${path}):`);
  console.log(`  thread policy id: ${record.policyId}`);
  console.log(`  state address:    ${record.scriptAddress}`);
  console.log("Read its current header with:  npx tsx src/cli.ts ledger-status");
}

function requireEnv(): ChainEnv {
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
        `Unknown command "${command}". Use: status | ledger-deploy | ledger-status`,
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
