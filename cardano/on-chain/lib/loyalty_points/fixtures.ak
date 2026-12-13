//// Transaction fixtures for the loyalty_points tests. Hashes are arbitrary
//// distinct 28-byte values.

use aiken/collection/list
use cardano/address.{Address, Credential, Inline, Script, VerificationKey}
use cardano/assets.{Assets, add, from_lovelace, zero}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/event_triggered/types as registry_types
use contracts_library/settings/types.{SettingsDatum} as settings_types
use loyalty_points/positions.{membership_name, position_datum}
use loyalty_points/types.{LoyaltySettings, MintParams, ThirdPartyParams}

pub const registry_cs =
  #"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"

pub const plb = #"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"

pub const transfer_hash =
  #"cccccccccccccccccccccccccccccccccccccccccccccccccccccccc"

pub const third_party_hash =
  #"dddddddddddddddddddddddddddddddddddddddddddddddddddddddd"

pub const mint_logic_hash =
  #"eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"

pub const policy = #"ffffffffffffffffffffffffffffffffffffffffffffffffffffffff"

pub const settings_policy =
  #"11111111111111111111111111111111111111111111111111111111"

pub const settings_token_name = "loyalty"

pub const issuer = #"99999999999999999999999999999999999999999999999999999999"

pub const other_key =
  #"98989898989898989898989898989898989898989898989898989898"

pub const alice = #"a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1"

pub const bob = #"b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2"

pub const tag_a = #"0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a"

pub const tag_b = #"0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b"

pub const min_ada = 1_200_000

pub const mint_params =
  MintParams {
    registry_node_cs: registry_cs,
    plb,
    transfer_logic: transfer_hash,
    third_party_logic: third_party_hash,
    settings_policy,
    settings_token_name,
  }

pub const third_party_params =
  ThirdPartyParams {
    registry_node_cs: registry_cs,
    settings_policy,
    settings_token_name,
  }

pub const mint_account: Credential = Script(mint_logic_hash)

pub const third_party_account: Credential = Script(third_party_hash)

pub fn node(transfer: Credential) -> registry_types.RegistryNode {
  registry_types.RegistryNode {
    key: policy,
    next: #"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
    minting_logic_script: mint_account,
    transfer_logic_script: transfer,
    third_party_logic_script: third_party_account,
    unfracking_logic_script: VerificationKey(#""),
    global_state_cs: #"",
  }
}

pub fn node_output(n: registry_types.RegistryNode) -> Output {
  Output {
    address: address.from_script(registry_cs),
    value: from_lovelace(2_000_000) |> add(registry_cs, policy, 1),
    datum: InlineDatum(n),
    reference_script: None,
  }
}

fn ref(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"0000000000000000000000000000000000000000000000000000000000000000",
    output_index: index,
  }
}

pub fn settings_input(key: ByteArray) -> Input {
  let current: Data = LoyaltySettings { issuer: key }
  Input {
    output_reference: ref(90),
    output: Output {
      address: address.from_script(settings_policy),
      value: from_lovelace(2_000_000)
        |> add(settings_policy, settings_token_name, 1),
      datum: InlineDatum(
        SettingsDatum { current, next: None, next_apply: None },
      ),
      reference_script: None,
    },
  }
}

pub fn plb_address(owner: ByteArray) -> Address {
  Address {
    payment_credential: Script(plb),
    stake_credential: Some(Inline(VerificationKey(owner))),
  }
}

/// A well-formed position: one membership unit plus `points` of `tag`.
pub fn position(owner: ByteArray, tag: ByteArray, points: Int) -> Output {
  let base = from_lovelace(min_ada) |> add(policy, membership_name(tag), 1)
  Output {
    address: plb_address(owner),
    value: if points == 0 {
      base
    } else {
      base |> add(policy, tag, points)
    },
    datum: InlineDatum(position_datum()),
    reference_script: None,
  }
}

pub fn spend(outputs: List<Output>) -> List<Input> {
  list.indexed_map(
    outputs,
    fn(i, output) { Input { output_reference: ref(i), output } },
  )
}

pub fn fee_input() -> Input {
  Input {
    output_reference: ref(80),
    output: Output {
      address: address.from_verification_key(issuer),
      value: from_lovelace(50_000_000),
      datum: NoDatum,
      reference_script: None,
    },
  }
}

pub fn minted(entries: List<(ByteArray, Int)>) -> Assets {
  list.foldl(entries, zero, fn((name, q), acc) { add(acc, policy, name, q) })
}

pub fn node_input() -> Input {
  Input {
    output_reference: ref(91),
    output: node_output(node(Script(transfer_hash))),
  }
}

/// An issuer-signed transaction referencing the registry node and Settings.
pub fn tx(
  positions_in: List<Output>,
  outputs: List<Output>,
  mint: Assets,
) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [fee_input(), ..spend(positions_in)],
    reference_inputs: [node_input(), settings_input(issuer)],
    outputs,
    mint,
    extra_signatories: [issuer],
  }
}
