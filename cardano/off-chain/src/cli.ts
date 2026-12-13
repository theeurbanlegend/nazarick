import { bundledBlueprint, findValidator, hasBundledBlueprint } from "./chain.js";
import {
  type ChainEnv,
  createWalletFromEnv,
  loadEnv,
  loadTokenDeployment,
  resolveNetwork,
  saveTokenDeployment,
  tokenDeployed,
  tokenDeploymentFile,
  topupOnDevnet,
  waitForTx,
} from "./node.js";
import { deployCore, registerScriptStake } from "./cip113-core/deploy.js";
import { BATCH_SCRIPTS, PointsBatches } from "./points-chain.js";
import { launchIssuerSettings, settingsRefFor } from "./settings.js";

// Runnable entry point for `just dev` / `npm start` and the points commands. It
// submits real transactions when the blueprint is bundled and the required
// environment variables are present, and degrades to guidance otherwise. The
// blueprint is bundled from ../blueprint/plutus.json before this runs (the npm
// "pre" hooks call scripts/bundle-blueprint.mjs).
//
//   npm start                                     # status: blueprint, env, token
//   npx tsx src/cli.ts points-deploy              # issuer Settings, core, registration, reference scripts
//   npx tsx src/cli.ts points-status [owner tag]  # the deployed token, and one position

async function printStatus(): Promise<void> {
  if (!hasBundledBlueprint()) {
    console.log("No blueprint bundled.");
    console.log(
      "Build the on-chain component first:  just -f ../on-chain/Justfile build",
    );
    return;
  }

  const mintingLogic = findValidator(bundledBlueprint!, "minting_logic.withdraw");
  console.log("Bundled on-chain blueprint:");
  console.log(`  loyalty_points minting logic: ${mintingLogic.length} hex chars`);
  console.log("");

  const env = loadEnv();
  if (!env.ok) {
    console.log("To submit transactions, set the following (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
    return;
  }

  const path = tokenDeploymentFile(env.env);
  const record = loadTokenDeployment(path);
  if (!tokenDeployed(record)) {
    console.log(`Environment ready. No points token deployed on ${env.env.network} yet; deploy one with:`);
    console.log("  npx tsx src/cli.ts points-deploy");
    return;
  }
  console.log(`Points token on ${env.env.network} (${path}):`);
  console.log(`  points policy id: ${record.policyId}`);
  console.log("Read it on chain with:  npx tsx src/cli.ts points-status");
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
 * Deploys the points token (cardano/spec/loyalty-points.md §9): the CIP-113
 * core, the module's stake registrations and registry node, and the reference
 * scripts every batch reads, after launching the issuer's Settings. Each step
 * is recorded as soon as it lands, so a failed run resumes.
 */
async function pointsDeploy(): Promise<void> {
  const env = requireEnv();
  const { wallet, provider } = await createWalletFromEnv(env);
  const network = await resolveNetwork(env, provider);
  const address = await wallet.getChangeAddress();
  const path = tokenDeploymentFile(env);
  const input = { provider, wallet, network };
  for (let i = 0; i < 5; i++) {
    if (!(await topupOnDevnet(provider, address, "10000"))) break;
    await new Promise((r) => setTimeout(r, 3000));
  }

  let record = loadTokenDeployment(path);
  if (record === null) {
    const launch = await launchIssuerSettings(input);
    await launch.built.sign();
    await launch.built.submit();
    await waitForTx(provider, launch.built.txHash, address);
    console.log(`Issuer Settings launched: ${launch.built.txHash}`);
    record = { network: env.network, settings: launch.deployment };
    saveTokenDeployment(record, path);
  }
  const save = (changes: Partial<NonNullable<typeof record>>) => {
    record = { ...record!, ...changes };
    saveTokenDeployment(record, path);
  };

  // Steps already recorded are skipped, so this only checks a finished core.
  const deployed = await deployCore({
    ...input,
    record: record.core,
    onProgress: (core) => {
      save({ core });
      console.log(`Core: ${core.done.length} steps done`);
    },
  });
  save({ core: deployed.record });

  const settings = settingsRefFor(record.settings, env.networkId);
  const tokenOf = () =>
    new PointsBatches({
      ...input,
      deployment: { core: record!.core!, settings, referenceScripts: record!.referenceScripts },
    });
  let token = tokenOf();
  save({ policyId: token.module.policyId, plbHash: token.core.programmableLogicBaseCred.hash });

  for (const hash of [
    token.module.mintingLogicHash,
    token.module.thirdPartyLogicHash,
    token.module.transferLogicHash,
  ]) {
    if (record.stakeRegistered?.includes(hash)) continue;
    const txHash = await registerScriptStake(input, hash);
    save({ stakeRegistered: [...(record.stakeRegistered ?? []), hash] });
    console.log(`Logic script ${hash.slice(0, 12)}… registered: ${txHash ?? "already on chain"}`);
  }

  if (record.registerTx === undefined) {
    const existing = await token.registryNode();
    let txHash = existing?.input.txHash;
    if (txHash === undefined) {
      const built = await token.buildRegisterTx();
      await built.sign();
      await built.submit();
      await waitForTx(provider, built.txHash, address);
      txHash = built.txHash;
    }
    save({ registerTx: txHash });
    console.log(`Token registered: ${txHash}`);
  }

  for (const name of BATCH_SCRIPTS) {
    if (record.referenceScripts?.[name] !== undefined) continue;
    const built = await token.buildReferenceScriptTx(name);
    await built.sign();
    await built.submit();
    await waitForTx(provider, built.txHash, address);
    const index = (await provider.fetchUTxOs(built.txHash)).find((u) => u.output.scriptRef)!.input.outputIndex;
    save({ referenceScripts: { ...record.referenceScripts, [name]: { txHash: built.txHash, outputIndex: index } } });
    console.log(`Reference script ${name}: ${built.txHash}#${index}`);
  }
  token = tokenOf();

  console.log("");
  console.log(`Points token deployed on ${env.provider.kind === "yaci" ? "devnet" : env.network}; recorded in ${path}.`);
  console.log(`  points policy id: ${token.module.policyId}`);
  console.log(`  PLB script hash:  ${token.core.programmableLogicBaseCred.hash}`);
  console.log(`  Settings NFT:     ${settings.policyId}${settings.tokenName} at ${settings.address}`);
  console.log(`  issuer key hash:  ${record.settings.authKeyHash}`);
}

/** Prints the deployed token, and one position when given an owner and a campaign tag. */
async function pointsStatus(owner?: string, campaignTag?: string): Promise<void> {
  const env = requireEnv();
  const record = loadTokenDeployment(tokenDeploymentFile(env));
  if (!tokenDeployed(record)) {
    throw new Error("No points token deployed on this network. Run: npx tsx src/cli.ts points-deploy");
  }
  const { wallet, provider } = await createWalletFromEnv(env);
  const network = await resolveNetwork(env, provider);
  const token = new PointsBatches({
    provider,
    wallet,
    network,
    deployment: {
      core: record.core,
      settings: settingsRefFor(record.settings, env.networkId),
      referenceScripts: record.referenceScripts,
    },
  });
  console.log(`Points token on ${env.network}:`);
  console.log(`  points policy id: ${token.module.policyId}`);
  console.log(`  registry node:    ${(await token.registryNode())?.input.txHash ?? "missing"}`);
  if (owner !== undefined && campaignTag !== undefined) {
    const position = await token.readHolding(owner, campaignTag);
    console.log(
      position === null
        ? "  no position for that owner and campaign"
        : `  position: ${position.points} points at ${position.utxo.input.txHash}#${position.utxo.input.outputIndex}`,
    );
  }
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);

  switch (command) {
    case undefined:
    case "status":
      await printStatus();
      break;
    case "points-deploy":
      await pointsDeploy();
      break;
    case "points-status":
      await pointsStatus(args[0], args[1]);
      break;
    default:
      throw new Error(
        `Unknown command "${command}". Use: status | points-deploy | points-status`,
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
