// The ledger checkpoint validator (cardano/spec/ledger-checkpoints.md §3).
// Its mint handler is the one-shot thread-token policy; its spend handler
// guards the single state UTxO. Both share this script's hash, so the policy id
// and the state address need no parameter pointing at each other.

use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{OutputReference, Transaction}
use ledger/checkpoint as rules
use ledger/types.{CheckpointAction, CheckpointHeader}

validator checkpoint(
  seed: OutputReference,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) {
  mint(_redeemer: Data, own: PolicyId, self: Transaction) {
    rules.validate_init(self, own, seed, settings_policy, settings_token_name)
  }

  spend(
    _datum: Option<CheckpointHeader>,
    _redeemer: CheckpointAction,
    own_ref: OutputReference,
    self: Transaction,
  ) {
    rules.validate_advance(self, own_ref, settings_policy, settings_token_name)
  }

  else(_) {
    fail
  }
}
