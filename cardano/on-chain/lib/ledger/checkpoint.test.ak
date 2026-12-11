// One passing test per allowed transition and one failing test per rule
// (cardano/spec/ledger-checkpoints.md §5). Hashes are arbitrary 28-byte values.

use aiken/cbor
use aiken/crypto.{blake2b_256}
use aiken/interval
use cardano/address.{Address}
use cardano/assets.{add, from_lovelace, zero}
use cardano/transaction.{
  DatumHash, InlineDatum, Input, NoDatum, Output, OutputReference, Transaction,
  placeholder,
}
use contracts_library/settings/types.{SettingsDatum} as settings_types
use ledger/checkpoint.{validate_advance, validate_init}
use ledger/types.{
  CheckpointHeader, IssuerSettings, empty_root, state_token_name,
}

const own = #"c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0c0"

const settings_policy =
  #"11111111111111111111111111111111111111111111111111111111"

const settings_token_name = "checkpoint"

const issuer = #"99999999999999999999999999999999999999999999999999999999"

const other_key = #"98989898989898989898989898989898989898989898989898989898"

const root_a =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

const root_b =
  #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

const locked = 2_000_000

fn ref(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"0101010101010101010101010101010101010101010101010101010101010101",
    output_index: index,
  }
}

const seed =
  OutputReference {
    transaction_id: #"5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed5eed",
    output_index: 0,
  }

fn script_address() -> Address {
  address.from_script(own)
}

fn settings_input(key: ByteArray, with_nft: Bool) -> Input {
  let current: Data = IssuerSettings { issuer: key }
  let value = from_lovelace(2_000_000)
  Input {
    output_reference: ref(90),
    output: Output {
      address: address.from_script(settings_policy),
      value: if with_nft {
        value |> add(settings_policy, settings_token_name, 1)
      } else {
        value
      },
      datum: InlineDatum(
        SettingsDatum { current, next: None, next_apply: None },
      ),
      reference_script: None,
    },
  }
}

fn state(header: CheckpointHeader) -> Output {
  Output {
    address: script_address(),
    value: from_lovelace(locked) |> add(own, state_token_name, 1),
    datum: InlineDatum(header),
    reference_script: None,
  }
}

fn genesis(posted_at: Int) -> CheckpointHeader {
  CheckpointHeader {
    epoch: 0,
    prev_header_hash: empty_root,
    state_root: empty_root,
    events_root: empty_root,
    attestations_root: empty_root,
    posted_at,
  }
}

fn hash_of(header: CheckpointHeader) -> ByteArray {
  let data: Data = header
  blake2b_256(cbor.serialise(data))
}

fn next(old: CheckpointHeader, posted_at: Int) -> CheckpointHeader {
  CheckpointHeader {
    epoch: old.epoch + 1,
    prev_header_hash: hash_of(old),
    state_root: root_a,
    events_root: root_b,
    attestations_root: empty_root,
    posted_at,
  }
}

fn fee_input() -> Input {
  Input {
    output_reference: seed,
    output: Output {
      address: address.from_verification_key(issuer),
      value: from_lovelace(50_000_000),
      datum: NoDatum,
      reference_script: None,
    },
  }
}

fn base(inputs: List<Input>, outputs: List<Output>) -> Transaction {
  Transaction {
    ..placeholder,
    inputs,
    reference_inputs: [settings_input(issuer, True)],
    outputs,
    validity_range: interval.between(1_000, 2_000),
    extra_signatories: [issuer],
  }
}

fn init(t: Transaction) -> Bool {
  validate_init(t, own, seed, settings_policy, settings_token_name)
}

fn init_tx(outputs: List<Output>) -> Transaction {
  Transaction {
    ..base([fee_input()], outputs),
    mint: zero |> add(own, state_token_name, 1),
  }
}

// The state at epoch 3, posted at 500, spent at index 0.
const old_header =
  CheckpointHeader {
    epoch: 3,
    prev_header_hash: root_a,
    state_root: root_a,
    events_root: root_b,
    attestations_root: empty_root,
    posted_at: 500,
  }

fn state_input() -> Input {
  Input { output_reference: ref(0), output: state(old_header) }
}

fn advance(t: Transaction) -> Bool {
  validate_advance(t, ref(0), settings_policy, settings_token_name)
}

fn advance_tx(outputs: List<Output>) -> Transaction {
  base([state_input(), fee_input()], outputs)
}

// ------------------------------------------------------------------- Init

test init_locks_the_genesis_header() {
  init(init_tx([state(genesis(1_500))]))
}

test init_without_spending_the_seed() fail {
  let t = init_tx([state(genesis(1_500))])
  init(
    Transaction {
      ..t,
      inputs: [Input { ..fee_input(), output_reference: ref(7) }],
    },
  )
}

test init_minting_two_tokens() fail {
  let s = state(genesis(1_500))
  init(
    Transaction {
      ..init_tx(
        [Output { ..s, value: s.value |> add(own, state_token_name, 1) }],
      ),
      mint: zero |> add(own, state_token_name, 2),
    },
  )
}

test init_with_a_non_genesis_header() fail {
  init(init_tx([state(CheckpointHeader { ..genesis(1_500), epoch: 1 })]))
}

test init_not_signed_by_the_issuer() fail {
  init(
    Transaction {
      ..init_tx([state(genesis(1_500))]),
      extra_signatories: [other_key],
    },
  )
}

test init_sends_the_token_elsewhere() fail {
  let s = state(genesis(1_500))
  init(
    init_tx([Output { ..s, address: address.from_verification_key(issuer) }]),
  )
}

// ---------------------------------------------------------------- Advance

test advance_one_epoch() {
  advance(advance_tx([state(next(old_header, 1_500))]))
}

test advance_adds_lovelace() {
  let s = state(next(old_header, 1_500))
  advance(
    advance_tx([Output { ..s, value: s.value |> add("", "", 1_000_000) }]),
  )
}

// R1 issuer

test advance_not_signed_by_the_issuer() fail {
  advance(
    Transaction {
      ..advance_tx([state(next(old_header, 1_500))]),
      extra_signatories: [],
    },
  )
}

test advance_signed_by_another_key() fail {
  advance(
    Transaction {
      ..advance_tx([state(next(old_header, 1_500))]),
      extra_signatories: [other_key],
    },
  )
}

test advance_without_settings_reference() fail {
  advance(
    Transaction {
      ..advance_tx([state(next(old_header, 1_500))]),
      reference_inputs: [],
    },
  )
}

test advance_with_fake_settings_without_nft() fail {
  advance(
    Transaction {
      ..advance_tx([state(next(old_header, 1_500))]),
      reference_inputs: [settings_input(other_key, False)],
      extra_signatories: [other_key],
    },
  )
}

// R2 own input is the state

test spending_a_junk_utxo_at_the_script() fail {
  let junk = Input {
    output_reference: ref(0),
    output: Output { ..state(old_header), value: from_lovelace(locked) },
  }
  advance(base([junk, fee_input()], [state(next(old_header, 1_500))]))
}

test two_script_inputs() fail {
  let junk = Input {
    output_reference: ref(5),
    output: Output { ..state(old_header), value: from_lovelace(locked) },
  }
  advance(
    base([state_input(), junk, fee_input()], [state(next(old_header, 1_500))]),
  )
}

// R3 continuing output

test thread_token_sent_elsewhere() fail {
  let s = state(next(old_header, 1_500))
  advance(
    advance_tx([Output { ..s, address: address.from_verification_key(issuer) }]),
  )
}

test two_continuing_outputs() fail {
  advance(
    advance_tx(
      [
        state(next(old_header, 1_500)),
        Output {
          ..state(next(old_header, 1_500)),
          value: from_lovelace(locked),
        },
      ],
    ),
  )
}

test extra_tokens_in_the_state_output() fail {
  let s = state(next(old_header, 1_500))
  advance(
    advance_tx(
      [Output { ..s, value: s.value |> add(settings_policy, "junk", 1) }],
    ),
  )
}

test state_lovelace_decreased() fail {
  let s = state(next(old_header, 1_500))
  advance(advance_tx([Output { ..s, value: s.value |> add("", "", -500_000) }]))
}

// R4 inline datum

test datum_hash_instead_of_inline() fail {
  let s = state(next(old_header, 1_500))
  advance(advance_tx([Output { ..s, datum: DatumHash(root_a) }]))
}

// R5 epoch

test epoch_skips_ahead() fail {
  advance(
    advance_tx(
      [state(CheckpointHeader { ..next(old_header, 1_500), epoch: 5 })],
    ),
  )
}

test epoch_unchanged() fail {
  advance(
    advance_tx(
      [state(CheckpointHeader { ..next(old_header, 1_500), epoch: 3 })],
    ),
  )
}

// R6 hash link

test wrong_prev_header_hash() fail {
  advance(
    advance_tx(
      [
        state(
          CheckpointHeader {
            ..next(old_header, 1_500),
            prev_header_hash: root_b,
          },
        ),
      ],
    ),
  )
}

// R7 time

test posted_at_outside_the_validity_range() fail {
  advance(advance_tx([state(next(old_header, 2_500))]))
}

test posted_at_not_after_the_previous() fail {
  advance(
    Transaction {
      ..advance_tx([state(next(old_header, 500))]),
      validity_range: interval.between(400, 2_000),
    },
  )
}

// R8 token supply

test advance_mints_a_second_thread_token() fail {
  let s = state(next(old_header, 1_500))
  advance(
    Transaction {
      ..advance_tx([s]),
      mint: zero |> add(own, state_token_name, 1),
    },
  )
}

test advance_burns_the_thread_token() fail {
  let s = state(next(old_header, 1_500))
  advance(
    Transaction {
      ..advance_tx([Output { ..s, value: from_lovelace(locked) }]),
      mint: zero |> add(own, state_token_name, -1),
    },
  )
}
