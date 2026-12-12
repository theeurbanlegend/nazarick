// Allowed shapes pass; forbidden movements fail
// (cardano/spec/loyalty-points.md §7).

use aiken/crypto.{VerificationKeyHash}
use cardano/address.{Script}
use cardano/assets.{add, from_lovelace, zero}
use cardano/transaction.{InlineDatum, Output, Transaction}
use loyalty_points/fixtures.{
  alice, bob, issuer, mint_account, mint_params, minted, node, node_input,
  node_output, other_key, policy, position, registry_cs, settings_input, tag_a,
  tag_b, third_party_account, third_party_params, transfer_hash, tx,
}
use loyalty_points/logic.{validate_mint, validate_third_party}
use loyalty_points/positions.{membership_name}
use loyalty_points/types.{Earn, Redeem, Register}

fn earn(t: Transaction) -> Bool {
  validate_mint(Earn, mint_account, t, mint_params)
}

fn redeem(t: Transaction) -> Bool {
  validate_mint(Redeem, mint_account, t, mint_params)
}

fn third_party(t: Transaction) -> Bool {
  validate_third_party(third_party_account, t, third_party_params)
}

fn signed_by(t: Transaction, key: VerificationKeyHash) -> Transaction {
  Transaction { ..t, extra_signatories: [key] }
}

// ---------------------------------------------------------------- Earn (T1/T2)

test t1_join_mints_membership_and_points() {
  earn(
    tx(
      [],
      [position(alice, tag_a, 10)],
      minted([(tag_a, 10), (membership_name(tag_a), 1)]),
    ),
  )
}

test t1_join_without_points() {
  earn(
    tx([], [position(alice, tag_a, 0)], minted([(membership_name(tag_a), 1)])),
  )
}

test t2_top_up_existing_position() {
  earn(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 15)],
      minted([(tag_a, 5)]),
    ),
  )
}

test t2_top_up_after_full_redemption() {
  earn(
    tx(
      [position(alice, tag_a, 0)],
      [position(alice, tag_a, 4)],
      minted([(tag_a, 4)]),
    ),
  )
}

test earn_batch_mixes_joins_top_ups_and_campaigns() {
  earn(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_b, 1)],
      [
        position(alice, tag_a, 15),
        position(bob, tag_b, 3),
        position(bob, tag_a, 2),
        position(alice, tag_b, 7),
      ],
      minted(
        [
          (tag_a, 7),
          (membership_name(tag_a), 1),
          (tag_b, 9),
          (membership_name(tag_b), 1),
        ],
      ),
    ),
  )
}

test third_party_accepts_issuer_with_mint() {
  third_party(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 15)],
      minted([(tag_a, 5)]),
    ),
  )
}

// -------------------------------------------------------------- Redeem (T3)

test t3_partial_redemption() {
  redeem(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 4)],
      minted([(tag_a, -6)]),
    ),
  )
}

test t3_full_redemption_keeps_the_membership() {
  redeem(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 0)],
      minted([(tag_a, -10)]),
    ),
  )
}

// ------------------------------------------------------------ Register (T0)

fn register_tx(transfer: ByteArray, mint: assets.Assets) -> Transaction {
  Transaction {
    ..tx([], [node_output(node(Script(transfer)))], mint),
    reference_inputs: [settings_input(issuer)],
  }
}

test t0_register_with_pinned_stance() {
  validate_mint(
    Register,
    mint_account,
    register_tx(transfer_hash, zero |> add(registry_cs, policy, 1)),
    mint_params,
  )
}

test t0_register_with_other_transfer_logic() fail {
  validate_mint(
    Register,
    mint_account,
    register_tx(other_key, zero |> add(registry_cs, policy, 1)),
    mint_params,
  )
}

test t0_register_minting_points() fail {
  validate_mint(
    Register,
    mint_account,
    register_tx(
      transfer_hash,
      zero |> add(registry_cs, policy, 1) |> add(policy, tag_a, 5),
    ),
    mint_params,
  )
}

// --------------------------------------------------------- Authorisation

test earn_without_issuer_signature() fail {
  earn(
    signed_by(
      tx(
        [],
        [position(alice, tag_a, 10)],
        minted([(tag_a, 10), (membership_name(tag_a), 1)]),
      ),
      other_key,
    ),
  )
}

test redeem_without_issuer_signature() fail {
  redeem(
    signed_by(
      tx(
        [position(alice, tag_a, 10)],
        [position(alice, tag_a, 4)],
        minted([(tag_a, -6)]),
      ),
      other_key,
    ),
  )
}

test third_party_without_issuer_signature() fail {
  third_party(
    signed_by(
      tx(
        [position(alice, tag_a, 10)],
        [position(alice, tag_a, 15)],
        minted([(tag_a, 5)]),
      ),
      other_key,
    ),
  )
}

test earn_signed_by_rotated_out_key() fail {
  let t = tx(
    [],
    [position(alice, tag_a, 10)],
    minted([(tag_a, 10), (membership_name(tag_a), 1)]),
  )
  earn(
    Transaction {
      ..t,
      reference_inputs: [node_input(), settings_input(other_key)],
    },
  )
}

test earn_without_settings_reference() fail {
  let t = tx(
    [],
    [position(alice, tag_a, 10)],
    minted([(tag_a, 10), (membership_name(tag_a), 1)]),
  )
  earn(Transaction { ..t, reference_inputs: [] })
}

// ------------------------------------------------- Third party without mint

test third_party_spend_without_mint() fail {
  third_party(
    tx([position(alice, tag_a, 10)], [position(alice, tag_a, 10)], zero),
  )
}

test third_party_sweeps_position_lovelace() fail {
  third_party(tx([position(alice, tag_a, 0)], [], zero))
}

// --------------------------------------------------------- Owner change (I2)

test earn_moves_position_to_new_owner() fail {
  earn(
    tx(
      [position(alice, tag_a, 10)],
      [position(bob, tag_a, 12)],
      minted([(tag_a, 2)]),
    ),
  )
}

test redeem_moves_position_to_new_owner() fail {
  redeem(
    tx(
      [position(alice, tag_a, 10)],
      [position(bob, tag_a, 4)],
      minted([(tag_a, -6)]),
    ),
  )
}

// ----------------------------------------------------- Quantities (I4)

test points_added_without_mint() fail {
  earn(tx([position(alice, tag_a, 10)], [position(alice, tag_a, 15)], zero))
}

test points_added_beyond_mint() fail {
  earn(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 15)],
      minted([(tag_a, 3)]),
    ),
  )
}

test burn_larger_than_position_decrease() fail {
  redeem(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 6)],
      minted([(tag_a, -6)]),
    ),
  )
}

test redeem_that_increases_points() fail {
  redeem(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 12)],
      minted([(tag_a, 2)]),
    ),
  )
}

test earn_that_decreases_points() fail {
  earn(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 8)],
      minted([(tag_a, -2)]),
    ),
  )
}

test position_loses_lovelace() fail {
  let shrunk = position(alice, tag_a, 15)
  earn(
    tx(
      [position(alice, tag_a, 10)],
      [Output { ..shrunk, value: shrunk.value |> add("", "", -200_000) }],
      minted([(tag_a, 5)]),
    ),
  )
}

// ------------------------------------------------ Custody at the PLB (I6)

test points_sent_outside_the_plb() fail {
  let p = position(alice, tag_a, 10)
  earn(
    tx(
      [],
      [Output { ..p, address: address.from_verification_key(alice) }],
      minted([(tag_a, 10), (membership_name(tag_a), 1)]),
    ),
  )
}

test position_with_other_datum() fail {
  let p = position(alice, tag_a, 10)
  earn(
    tx(
      [],
      [Output { ..p, datum: InlineDatum(42) }],
      minted([(tag_a, 10), (membership_name(tag_a), 1)]),
    ),
  )
}

// ------------------------------------------------------- Membership (§7a)

test membership_burned_with_position() fail {
  redeem(
    tx(
      [position(alice, tag_a, 10)],
      [],
      minted([(tag_a, -10), (membership_name(tag_a), -1)]),
    ),
  )
}

test points_without_membership() fail {
  let p = position(alice, tag_a, 4)
  redeem(
    tx(
      [position(alice, tag_a, 10)],
      [Output { ..p, value: from_lovelace(1_200_000) |> add(policy, tag_a, 4) }],
      minted([(tag_a, -6), (membership_name(tag_a), -1)]),
    ),
  )
}

test join_mints_two_membership_units() fail {
  let p = position(alice, tag_a, 10)
  earn(
    tx(
      [],
      [Output { ..p, value: p.value |> add(policy, membership_name(tag_a), 1) }],
      minted([(tag_a, 10), (membership_name(tag_a), 2)]),
    ),
  )
}

test join_beside_an_existing_position() fail {
  earn(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 12), position(alice, tag_a, 0)],
      minted([(tag_a, 2), (membership_name(tag_a), 1)]),
    ),
  )
}

test position_mixing_two_campaigns() fail {
  let p = position(alice, tag_a, 10)
  earn(
    tx(
      [],
      [Output { ..p, value: p.value |> add(policy, tag_b, 3) }],
      minted([(tag_a, 10), (membership_name(tag_a), 1), (tag_b, 3)]),
    ),
  )
}

// ----------------------------------- One action per position, batches (§7c)

test two_positions_spent_in_one_redemption() fail {
  redeem(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 10)],
      [position(alice, tag_a, 4), position(bob, tag_a, 10)],
      minted([(tag_a, -6)]),
    ),
  )
}

test same_owner_positions_combined_into_one_output() fail {
  earn(
    tx(
      [position(alice, tag_a, 10), position(alice, tag_a, 5)],
      [position(alice, tag_a, 17)],
      minted([(tag_a, 2)]),
    ),
  )
}

test join_split_across_two_outputs() fail {
  earn(
    tx(
      [],
      [position(alice, tag_a, 6), position(alice, tag_a, 4)],
      minted([(tag_a, 10), (membership_name(tag_a), 2)]),
    ),
  )
}

test batch_with_owners_swapped() fail {
  earn(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 5)],
      [position(bob, tag_a, 12), position(alice, tag_a, 7)],
      minted([(tag_a, 4)]),
    ),
  )
}

test batch_credits_one_customer_from_another() fail {
  earn(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 5)],
      [position(alice, tag_a, 10), position(bob, tag_a, 10)],
      minted([(tag_a, 5)]),
    ),
  )
}

test batch_total_matches_but_a_position_decreases() fail {
  earn(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 5)],
      [position(alice, tag_a, 6), position(bob, tag_a, 14)],
      minted([(tag_a, 5)]),
    ),
  )
}

test spent_position_missing_from_batch_outputs() fail {
  earn(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 5)],
      [position(alice, tag_a, 12)],
      minted([(tag_a, 2), (tag_a, -5)]),
    ),
  )
}
