//// The loyalty_points module's withdraw-0 logic (cardano/spec/loyalty-points.md
//// §6). The validators in validators/loyalty_points.ak only dispatch here.

use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use cardano/address.{Credential, Script, VerificationKey}
use cardano/assets.{PolicyId, quantity_of, tokens}
use cardano/transaction.{Transaction}
use contracts_library/event_triggered/registry
use contracts_library/event_triggered/types.{RegistryNode} as registry_types
use contracts_library/settings/utils.{get_settings_datum}
use loyalty_points/positions
use loyalty_points/types.{
  Batch, Earn, LoyaltySettings, MintAction, MintParams, Redeem, Register,
  ThirdPartyParams,
}

/// The issuer key held in the loyalty Settings UTxO, read by reference input,
/// so the key can be rotated without re-registering the token.
pub fn settings_issuer(
  tx: Transaction,
  settings_policy: PolicyId,
  settings_token_name: ByteArray,
) -> VerificationKeyHash {
  let datum = get_settings_datum(tx, settings_policy, settings_token_name)
  expect LoyaltySettings { issuer }: LoyaltySettings = datum.current
  issuer
}

fn signed_by_issuer(
  tx: Transaction,
  settings_policy: PolicyId,
  settings_token_name: ByteArray,
) -> Bool {
  list.has(
    tx.extra_signatories,
    settings_issuer(tx, settings_policy, settings_token_name),
  )
}

pub fn validate_mint(
  action: MintAction,
  account: Credential,
  tx: Transaction,
  p: MintParams,
) -> Bool {
  expect signed_by_issuer(tx, p.settings_policy, p.settings_token_name)
  when action is {
    Register -> validate_register(account, tx, p)
    Earn -> positions.valid_earn(tx, p.plb, governed(account, tx, p))
    Redeem -> positions.valid_redeem(tx, p.plb, governed(account, tx, p))
    Batch -> positions.valid_batch(tx, p.plb, governed(account, tx, p))
  }
}

/// The policy this minting logic governs, from the referenced registry node.
fn governed(account: Credential, tx: Transaction, p: MintParams) -> PolicyId {
  expect [(policy, _)] = registry.governing(
    registry.outputs_of(tx.reference_inputs),
    p.registry_node_cs,
    account,
  )
  policy
}

/// Registration (T0): the node is created here with the module's fixed stance,
/// and no point or membership token is minted in the same transaction.
fn validate_register(
  account: Credential,
  tx: Transaction,
  p: MintParams,
) -> Bool {
  expect [(policy, node)] = registry.governing(
    tx.outputs,
    p.registry_node_cs,
    account,
  )
  and {
    quantity_of(tx.mint, p.registry_node_cs, policy) == 1,
    pinned_stance(node, p),
    dict.is_empty(tokens(tx.mint, policy)),
    list.is_empty(
      registry.governing(
        registry.outputs_of(tx.inputs),
        p.registry_node_cs,
        account,
      ),
    ),
  }
}

fn pinned_stance(node: registry_types.RegistryNode, p: MintParams) -> Bool {
  and {
    node.transfer_logic_script == Script(p.transfer_logic),
    node.third_party_logic_script == Script(p.third_party_logic),
    // Unfracking is forbidden by the empty-key convention.
    node.unfracking_logic_script == VerificationKey(#""),
    node.global_state_cs == #"",
  }
}

/// Third-party logic (T2, T3). The core's issuance mint cannot run without the
/// minting logic, which checks every position in the transaction. So this only
/// requires the issuer and a mint of the governed policy: a third-party spend
/// with no mint (moving, sweeping or re-owning a position) always fails.
pub fn validate_third_party(
  account: Credential,
  tx: Transaction,
  p: ThirdPartyParams,
) -> Bool {
  expect [(policy, _)] = registry.governing_third_party(
    registry.outputs_of(tx.reference_inputs),
    p.registry_node_cs,
    account,
  )
  and {
    signed_by_issuer(tx, p.settings_policy, p.settings_token_name),
    !dict.is_empty(tokens(tx.mint, policy)),
  }
}
