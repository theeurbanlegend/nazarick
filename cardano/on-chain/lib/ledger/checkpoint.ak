//// Rules of the ledger checkpoint validator (cardano/spec/ledger-checkpoints.md
//// §3). One script serves as both the thread-token policy and the state
//// address, so neither needs the other's hash as a parameter.

use aiken/cbor
use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{blake2b_256}
use aiken/interval
use cardano/address.{Script}
use cardano/assets.{
  AssetName, PolicyId, ada_policy_id, lovelace_of, policies, quantity_of, tokens,
}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction,
}
use contracts_library/settings/utils.{get_settings_datum}
use ledger/types.{
  CheckpointHeader, IssuerSettings, empty_root, state_token_name,
}

/// R1: signed by the issuer key held in the Settings UTxO, which is found among
/// the reference inputs by its NFT, so a look-alike UTxO without it is ignored.
pub fn signed_by_issuer(
  tx: Transaction,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> Bool {
  let datum = get_settings_datum(tx, settings_policy, settings_token_name)
  expect IssuerSettings { issuer }: IssuerSettings = datum.current
  list.has(tx.extra_signatories, issuer)
}

fn at_script(output: Output, own: PolicyId) -> Bool {
  output.address.payment_credential == Script(own)
}

/// R3 + R4: the one output at the script address holds the thread token and
/// only ADA besides it, with an inline header.
fn state_output(tx: Transaction, own: PolicyId) -> (Output, CheckpointHeader) {
  expect [output] = list.filter(tx.outputs, fn(o) { at_script(o, own) })
  expect policies(output.value) == [ada_policy_id, own]
  expect dict.to_pairs(tokens(output.value, own)) == [Pair(state_token_name, 1)]
  expect InlineDatum(data) = output.datum
  expect header: CheckpointHeader = data
  (output, header)
}

/// R7: the header's time lies inside the transaction's validity range.
fn posted_in_range(tx: Transaction, header: CheckpointHeader) -> Bool {
  interval.contains(tx.validity_range, header.posted_at)
}

/// Init: the one-shot mint of the thread token, locked with the genesis header.
pub fn validate_init(
  tx: Transaction,
  own: PolicyId,
  seed: OutputReference,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> Bool {
  let (_, genesis) = state_output(tx, own)
  and {
    list.any(tx.inputs, fn(input) { input.output_reference == seed }),
    dict.to_pairs(tokens(tx.mint, own)) == [Pair(state_token_name, 1)],
    signed_by_issuer(tx, settings_policy, settings_token_name),
    genesis.epoch == 0,
    genesis.prev_header_hash == empty_root,
    genesis.state_root == empty_root,
    genesis.events_root == empty_root,
    genesis.attestations_root == empty_root,
    posted_in_range(tx, genesis),
  }
}

/// Advance: R1–R8 for a spend of the state UTxO.
pub fn validate_advance(
  tx: Transaction,
  own_ref: OutputReference,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> Bool {
  expect Some(own_input) = list.find(
    tx.inputs,
    fn(input) { input.output_reference == own_ref },
  )
  expect Script(own) = own_input.output.address.payment_credential
  // R2: the spent UTxO is the state, and it is the only script input.
  expect quantity_of(own_input.output.value, own, state_token_name) == 1
  expect [_] = list.filter(
    tx.inputs,
    fn(input) { at_script(input.output, own) },
  )
  expect InlineDatum(old_data) = own_input.output.datum
  expect old: CheckpointHeader = old_data
  let (output, new) = state_output(tx, own)
  and {
    signed_by_issuer(tx, settings_policy, settings_token_name),
    lovelace_of(output.value) >= lovelace_of(own_input.output.value),
    new.epoch == old.epoch + 1,
    new.prev_header_hash == blake2b_256(cbor.serialise(old_data)),
    posted_in_range(tx, new),
    new.posted_at > old.posted_at,
    // R8: the supply never changes after init.
    dict.is_empty(tokens(tx.mint, own)),
  }
}
