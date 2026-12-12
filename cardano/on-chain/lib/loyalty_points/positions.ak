//// Position accounting for the loyalty_points module
//// (cardano/spec/loyalty-points.md §3.2, §5, §6).
////
//// A position is a PLB UTxO owned by one customer credential (its inline stake
//// credential) holding exactly one membership unit for one campaign, plus that
//// campaign's points. Asset names:
////   points      = campaign tag            (28 bytes)
////   membership  = campaign tag ‖ "m"      (29 bytes)

use aiken/collection/dict.{Dict}
use aiken/collection/dict/strategy
use aiken/collection/list
use aiken/crypto.{ScriptHash}
use aiken/primitive/bytearray
use cardano/address.{Inline, Script, VerificationKey}
use cardano/assets.{PolicyId, lovelace_of, tokens}
use cardano/transaction.{InlineDatum, Input, Output, Transaction}
use loyalty_points/types.{Position}

pub const tag_length = 28

pub const membership_suffix = #"6d"

pub fn membership_name(tag: ByteArray) -> ByteArray {
  bytearray.concat(tag, membership_suffix)
}

/// The position datum is unit: the owner credential is the only state.
pub fn position_datum() -> Data {
  let unit: Data = Void
  unit
}

/// Read an output as a position if it holds the policy. Any output holding the
/// policy that is not a well-formed position aborts the transaction, so tokens
/// can never leave the PLB, lose their membership unit or mix campaigns.
pub fn position(
  output: Output,
  plb: ScriptHash,
  policy: PolicyId,
) -> Option<Position> {
  let held = tokens(output.value, policy)
  if dict.is_empty(held) {
    None
  } else {
    expect Script(payment) = output.address.payment_credential
    expect payment == plb
    expect Some(Inline(owner)) = output.address.stake_credential
    expect InlineDatum(datum) = output.datum
    expect datum == position_datum()
    expect None = output.reference_script
    let (tag, points) = when dict.to_pairs(held) is {
      [Pair(member, 1)] -> (bytearray.take(member, tag_length), 0)
      // Dict keys are sorted, and a tag sorts before tag ‖ "m".
      [Pair(tag, points), Pair(member, 1)] -> {
        expect points > 0
        expect member == membership_name(tag)
        (tag, points)
      }
      _ -> fail @"a position holds one membership unit and one campaign"
    }
    expect bytearray.length(tag) == tag_length
    expect held |> dict.has_key(membership_name(tag))
    Some(Position { owner, tag, points, lovelace: lovelace_of(output.value) })
  }
}

pub fn input_positions(
  inputs: List<Input>,
  plb: ScriptHash,
  policy: PolicyId,
) -> List<Position> {
  list.filter_map(inputs, fn(input) { position(input.output, plb, policy) })
}

pub fn output_positions(
  outputs: List<Output>,
  plb: ScriptHash,
  policy: PolicyId,
) -> List<Position> {
  list.filter_map(outputs, fn(output) { position(output, plb, policy) })
}

pub fn same_key(a: Position, b: Position) -> Bool {
  a.owner == b.owner && a.tag == b.tag
}

/// At most one position per (owner, campaign) on each side of the
/// transaction. This is what stops one output satisfying two positions
/// (double satisfaction) and two actions on one position.
pub fn unique(positions: List<Position>) -> Bool {
  when positions is {
    [] -> True
    [p, ..rest] -> !list.any(rest, fn(q) { same_key(p, q) }) && unique(rest)
  }
}

fn add(minted: Dict<ByteArray, Int>, name: ByteArray, quantity: Int) {
  dict.insert_with(minted, name, quantity, strategy.sum())
}

fn same_mint(tx: Transaction, policy: PolicyId, expected: Dict<ByteArray, Int>) {
  let nonzero = dict.filter(expected, fn(_k, q) { q != 0 })
  dict.to_pairs(tokens(tx.mint, policy)) == dict.to_pairs(nonzero)
}

/// An earn batch (T1 + T2, spec §4):
///   - every spent position continues to exactly one output with the same
///     owner and campaign, more points and at least its lovelace;
///   - every other output position is a new join holding one fresh membership
///     unit;
///   - the mint equals the sum of the per-position increases, plus one
///     membership unit per join, and nothing else.
/// No position can decrease, so points cannot move between positions.
pub fn valid_earn(tx: Transaction, plb: ScriptHash, policy: PolicyId) -> Bool {
  let ins = input_positions(tx.inputs, plb, policy)
  let outs = output_positions(tx.outputs, plb, policy)
  expect unique(ins)
  expect unique(outs)
  expect
    list.all(
      ins,
      fn(i) {
        when list.find(outs, fn(o) { same_key(i, o) }) is {
          Some(o) -> o.points > i.points && o.lovelace >= i.lovelace
          None -> False
        }
      },
    )
  let expected = list.foldl(
    outs,
    dict.empty,
    fn(o, minted) {
      when list.find(ins, fn(i) { same_key(i, o) }) is {
        Some(i) -> add(minted, o.tag, o.points - i.points)
        None ->
          minted
            |> add(o.tag, o.points)
            |> add(membership_name(o.tag), 1)
      }
    },
  )
  !list.is_empty(outs) && same_mint(tx, policy, expected)
}

/// A redemption (T3, spec §4): exactly one position is spent and continues
/// with the same owner and campaign, fewer points (possibly none: the
/// membership unit keeps the position alive) and at least its lovelace. The
/// mint is exactly that decrease. Membership is never burned.
pub fn valid_redeem(tx: Transaction, plb: ScriptHash, policy: PolicyId) -> Bool {
  expect [i] = input_positions(tx.inputs, plb, policy)
  expect [o] = output_positions(tx.outputs, plb, policy)
  and {
    same_key(i, o),
    o.points < i.points,
    o.lovelace >= i.lovelace,
    same_mint(tx, policy, dict.empty |> add(o.tag, o.points - i.points)),
  }
}

/// A mixed batch (spec §4): joins, earns and redemptions in one transaction.
///   - every spent position continues to exactly one output with the same
///     owner and campaign, a different number of points and at least its
///     lovelace, and those outputs come in the order of the spent positions;
///   - every other output position is a new join holding one fresh membership
///     unit, for a customer whose position is not spent here, and the joins
///     come in strictly ascending order of owner and campaign;
///   - the mint equals the sum of the per-position changes, plus one
///     membership unit per join, and nothing else.
/// The ledger nets the mint field per asset, so an earn and a redemption of
/// the same campaign partly cancel there. The sum is taken over the positions
/// for that reason: the mint total alone would not bind any single position.
/// The two orderings let one pass over the outputs match every position, so
/// the cost of a batch grows with its size, not with its square.
pub fn valid_batch(tx: Transaction, plb: ScriptHash, policy: PolicyId) -> Bool {
  let ins = input_positions(tx.inputs, plb, policy)
  let outs = output_positions(tx.outputs, plb, policy)
  let expected = settle(ins, ins, outs, #"", dict.empty)
  !list.is_empty(outs) && same_mint(tx, policy, expected)
}

/// Owner hash then campaign tag: the order joins must follow.
fn order_key(p: Position) -> ByteArray {
  let owner = when p.owner is {
    VerificationKey(hash) -> hash
    Script(hash) -> hash
  }
  bytearray.concat(owner, p.tag)
}

/// Walks the output positions once. An output with the key of the next
/// unmatched spent position continues it, so no output can stand for two
/// positions; any other output is a join. Returns the mint the batch needs.
fn settle(
  spent: List<Position>,
  unmatched: List<Position>,
  outs: List<Position>,
  last_join: ByteArray,
  minted: Dict<ByteArray, Int>,
) -> Dict<ByteArray, Int> {
  when outs is {
    [] -> {
      expect [] = unmatched
      minted
    }
    [o, ..rest] -> {
      let continued = when unmatched is {
        [i, ..more] ->
          if same_key(i, o) {
            Some((i, more))
          } else {
            None
          }
        [] -> None
      }
      when continued is {
        Some((i, more)) -> {
          expect o.points != i.points && o.lovelace >= i.lovelace
          settle(
            spent,
            more,
            rest,
            last_join,
            add(minted, o.tag, o.points - i.points),
          )
        }
        None -> {
          let key = order_key(o)
          expect bytearray.compare(last_join, key) == Less
          expect !list.any(spent, fn(i) { same_key(i, o) })
          settle(
            spent,
            unmatched,
            rest,
            key,
            minted
              |> add(o.tag, o.points)
              |> add(membership_name(o.tag), 1),
          )
        }
      }
    }
  }
}
