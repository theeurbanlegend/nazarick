# CIP-113 core (vendored)

`blueprint.ts`, `data.ts`, `scripts.ts` and `template.ts` are copied unchanged
(apart from one import path) from
[input-output-hk/contracts-library](https://github.com/input-output-hk/contracts-library),
`offchain/meshjs/e2e/src/cip113/`, commit `34747a1`, Apache-2.0. They are not
part of the published `@contracts-library/meshjs` package, which exports the
redeemers and address helpers but not the deployment.

- `blueprint.ts` holds the compiled CIP-113 core validators, themselves from
  `cardano-foundation/cip113-programmable-tokens`.
- `deploy.ts` is ours: the library's `deploy.ts` bootstrap, rewritten on Mesh's
  transaction-parts builder so it runs against any network, not only a devnet.

Bump these together with `@contracts-library/meshjs`.
