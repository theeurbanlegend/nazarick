//// Types for the ledger checkpoint validator (cardano/spec/ledger-checkpoints.md §3).

use aiken/crypto.{VerificationKeyHash}

/// The state UTxO's inline datum.
pub type CheckpointHeader {
  epoch: Int,
  prev_header_hash: ByteArray,
  state_root: ByteArray,
  events_root: ByteArray,
  attestations_root: ByteArray,
  posted_at: Int,
}

/// The `current` value of the checkpoint Settings UTxO (contracts-library
/// Settings). A single-field record encodes as `Constr(0, [_])`, the shape the
/// library's `settings_typed` validator requires.
pub type IssuerSettings {
  issuer: VerificationKeyHash,
}

pub type CheckpointAction {
  Advance
}

/// The thread token's asset name.
pub const state_token_name = "jp-state"

/// The root of an empty Merkle Patricia Forestry trie, and the genesis
/// `prev_header_hash`.
pub const empty_root =
  #"0000000000000000000000000000000000000000000000000000000000000000"
