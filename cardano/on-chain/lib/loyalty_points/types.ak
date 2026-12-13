//// Types shared by the loyalty_points CIP-113 module validators
//// (cardano/spec/loyalty-points.md §3).

use aiken/crypto.{ScriptHash, VerificationKeyHash}
use cardano/address.{Credential}
use cardano/assets.{AssetName, PolicyId}

/// The `current` value of the loyalty Settings UTxO (contracts-library
/// Settings). A single-field record encodes as `Constr(0, [_])`, the shape the
/// library's `settings_typed` validator requires.
pub type LoyaltySettings {
  LoyaltySettings { issuer: VerificationKeyHash }
}

/// Parameters of the minting logic. There is deliberately no policy id here:
/// the policy id is derived from this script's hash, so the script resolves it
/// at runtime from the registry node that names it.
pub type MintParams {
  MintParams {
    registry_node_cs: PolicyId,
    plb: ScriptHash,
    transfer_logic: ScriptHash,
    third_party_logic: ScriptHash,
    settings_policy: PolicyId,
    settings_token_name: AssetName,
  }
}

pub type ThirdPartyParams {
  ThirdPartyParams {
    registry_node_cs: PolicyId,
    settings_policy: PolicyId,
    settings_token_name: AssetName,
  }
}

/// Why the minting logic is running. Each mode is checked against the
/// transaction's shape, so the redeemer only selects which rules apply.
pub type MintAction {
  /// Inserting this module's registry node (T0). Nothing is minted.
  Register
  /// A batch of earns: new positions (join) and top-ups of existing ones.
  Earn
  /// One redemption: points burned from a single position.
  Redeem
  /// A mixed batch: joins, earns and redemptions across many positions.
  Batch
}

/// One customer's holding in one campaign, read from a PLB UTxO.
pub type Position {
  owner: Credential,
  tag: ByteArray,
  points: Int,
  lovelace: Int,
}
