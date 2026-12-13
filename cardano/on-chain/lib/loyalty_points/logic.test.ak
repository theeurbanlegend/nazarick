// Allowed shapes pass; forbidden movements fail
// (cardano/spec/loyalty-points.md §7).

use aiken/crypto.{VerificationKeyHash}
use cardano/address.{Script}
use cardano/assets.{add, from_lovelace, zero}
use cardano/transaction.{InlineDatum, Output, Transaction}
use loyalty_points/fixtures.{
  alice, bob, issuer, min_ada, mint_account, mint_params, minted, node,
  node_input, node_output, other_key, policy, position, registry_cs,
  settings_input, tag_a, tag_b, third_party_account, third_party_params,
  transfer_hash, tx,
}
use loyalty_points/logic.{validate_mint, validate_third_party}
use loyalty_points/positions.{membership_name}
use loyalty_points/types.{Batch, Earn, Redeem, Register}

fn earn(t: Transaction) -> Bool {
  validate_mint(Earn, mint_account, t, mint_params)
}

fn redeem(t: Transaction) -> Bool {
  validate_mint(Redeem, mint_account, t, mint_params)
}

fn batch(t: Transaction) -> Bool {
  validate_mint(Batch, mint_account, t, mint_params)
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

// ------------------------------------------------------- Mixed batches (T4)

// Alice earns 5 and Bob redeems 3 of the same campaign: the ledger nets the
// mint field to +2.
test batch_nets_an_earn_and_a_redemption_of_one_campaign() {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 15), position(bob, tag_a, 1)],
      minted([(tag_a, 2)]),
    ),
  )
}

test batch_nets_to_a_burn() {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 11), position(bob, tag_a, 0)],
      minted([(tag_a, -3)]),
    ),
  )
}

test batch_mixes_a_join_earns_and_a_redemption() {
  batch(
    tx(
      [
        position(alice, tag_a, 10),
        position(bob, tag_a, 6),
        position(alice, tag_b, 2),
      ],
      [
        position(alice, tag_a, 12),
        position(bob, tag_a, 3),
        position(alice, tag_b, 5),
        position(other_key, tag_a, 4),
        position(bob, tag_b, 0),
      ],
      minted(
        [
          (tag_a, 3),
          (membership_name(tag_a), 1),
          (tag_b, 3),
          (membership_name(tag_b), 1),
        ],
      ),
    ),
  )
}

// One campaign nets to zero while a join still mints: the third-party logic
// sees a mint of the policy.
test batch_netting_to_zero_beside_a_join() {
  let t = tx(
    [position(alice, tag_a, 10), position(bob, tag_a, 4)],
    [
      position(alice, tag_a, 13),
      position(bob, tag_a, 1),
      position(alice, tag_b, 0),
    ],
    minted([(membership_name(tag_b), 1)]),
  )
  batch(t) && third_party(t)
}

test batch_without_issuer_signature() fail {
  batch(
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

// The net is right for an earn of 5 and a redemption of 3, but the mint
// claims the gross earn.
test batch_mints_the_gross_earn_instead_of_the_net() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 15), position(bob, tag_a, 1)],
      minted([(tag_a, 5)]),
    ),
  )
}

test batch_mints_less_than_the_position_changes() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 15), position(bob, tag_a, 1)],
      minted([(tag_a, 1)]),
    ),
  )
}

test batch_changes_positions_without_a_mint() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 15), position(bob, tag_a, 1)],
      zero,
    ),
  )
}

// Netting must not cross campaigns: +3 of one and -3 of another is not zero.
test batch_nets_across_two_campaigns() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(alice, tag_b, 4)],
      [position(alice, tag_a, 13), position(alice, tag_b, 1)],
      zero,
    ),
  )
}

// Double satisfaction: two spent positions, one output standing for both.
test batch_one_output_for_two_positions() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 16)],
      minted([(tag_a, 2)]),
    ),
  )
}

test batch_spent_position_has_no_output() fail {
  batch(
    tx(
      [
        position(alice, tag_a, 10),
        position(bob, tag_a, 4),
        position(other_key, tag_a, 2),
      ],
      [position(alice, tag_a, 12), position(bob, tag_a, 5)],
      minted([(tag_a, 1)]),
    ),
  )
}

test batch_position_split_across_two_outputs() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [
        position(alice, tag_a, 6),
        position(alice, tag_a, 6),
        position(bob, tag_a, 5),
      ],
      minted([(tag_a, 3)]),
    ),
  )
}

// Each owner keeps the right total, but the outputs are swapped: every
// position must continue under its own owner.
test batch_moves_a_position_to_another_owner() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(other_key, tag_a, 12), position(bob, tag_a, 5)],
      minted([(tag_a, 3)]),
    ),
  )
}

// A position touched without a change is not an action.
test batch_spends_a_position_unchanged() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 10), position(bob, tag_a, 6)],
      minted([(tag_a, 2)]),
    ),
  )
}

test batch_position_loses_lovelace() fail {
  let drained = Output {
    ..position(bob, tag_a, 1),
    value: from_lovelace(min_ada - 1)
      |> add(policy, membership_name(tag_a), 1)
      |> add(policy, tag_a, 1),
  }
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 15), drained],
      minted([(tag_a, 2)]),
    ),
  )
}

test batch_sends_points_outside_the_plb() fail {
  let stray = Output {
    address: address.from_verification_key(other_key),
    value: from_lovelace(min_ada) |> add(policy, tag_a, 3),
    datum: InlineDatum(Void),
    reference_script: None,
  }
  batch(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 12), stray],
      minted([(tag_a, 5)]),
    ),
  )
}

// Membership token: exactly one per join, none for an existing position, and
// never burned.
test batch_join_mints_two_membership_units() fail {
  batch(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 12), position(bob, tag_a, 0)],
      minted([(tag_a, 2), (membership_name(tag_a), 2)]),
    ),
  )
}

test batch_join_without_a_membership_mint() fail {
  batch(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 12), position(bob, tag_a, 3)],
      minted([(tag_a, 5)]),
    ),
  )
}

test batch_mints_membership_for_an_existing_position() fail {
  batch(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 12)],
      minted([(tag_a, 2), (membership_name(tag_a), 1)]),
    ),
  )
}

test batch_burns_a_membership_with_its_position() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 12)],
      minted([(tag_a, -2), (membership_name(tag_a), -1)]),
    ),
  )
}

test batch_redemption_strips_the_membership() fail {
  let stripped = Output {
    ..position(bob, tag_a, 1),
    value: from_lovelace(min_ada) |> add(policy, tag_a, 1),
  }
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 4)],
      [position(alice, tag_a, 12), stripped],
      minted([(tag_a, -1), (membership_name(tag_a), -1)]),
    ),
  )
}

test batch_joins_beside_the_same_customers_position() fail {
  batch(
    tx(
      [position(alice, tag_a, 10)],
      [position(alice, tag_a, 12), position(alice, tag_a, 0)],
      minted([(tag_a, 2), (membership_name(tag_a), 1)]),
    ),
  )
}

// Joins may come before the continued positions as well as after them.
test batch_joins_before_the_continued_positions() {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 6)],
      [
        position(other_key, tag_a, 4),
        position(alice, tag_a, 12),
        position(bob, tag_a, 3),
      ],
      minted([(tag_a, 3), (membership_name(tag_a), 1)]),
    ),
  )
}

// Continued positions are matched in the order they are spent.
test batch_continues_positions_out_of_order() fail {
  batch(
    tx(
      [position(alice, tag_a, 10), position(bob, tag_a, 6)],
      [position(bob, tag_a, 3), position(alice, tag_a, 12)],
      minted([(tag_a, -1)]),
    ),
  )
}

// Ascending joins are what makes a customer joining twice impossible to miss.
test batch_joins_out_of_order() fail {
  batch(
    tx(
      [],
      [position(bob, tag_a, 1), position(other_key, tag_a, 1)],
      minted([(tag_a, 2), (membership_name(tag_a), 2)]),
    ),
  )
}

test batch_joins_one_customer_twice() fail {
  batch(
    tx(
      [],
      [position(bob, tag_a, 1), position(bob, tag_a, 2)],
      minted([(tag_a, 3), (membership_name(tag_a), 2)]),
    ),
  )
}

test batch_joins_one_customer_twice_around_another() fail {
  batch(
    tx(
      [],
      [
        position(other_key, tag_a, 1),
        position(bob, tag_a, 1),
        position(other_key, tag_a, 1),
      ],
      minted([(tag_a, 3), (membership_name(tag_a), 3)]),
    ),
  )
}

test batch_joins_one_customer_in_two_campaigns() {
  batch(
    tx(
      [],
      [position(bob, tag_a, 1), position(bob, tag_b, 2)],
      minted(
        [
          (tag_a, 1),
          (membership_name(tag_a), 1),
          (tag_b, 2),
          (membership_name(tag_b), 1),
        ],
      ),
    ),
  )
}

test batch_with_no_positions() fail {
  batch(tx([], [], zero))
}
