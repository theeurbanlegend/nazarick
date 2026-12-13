// The loyalty_points CIP-113 module: the three logic scripts registered in the
// token's registry node (cardano/spec/loyalty-points.md §3.3). Each runs as a
// withdraw-0 and accepts only its own stake registration, so no certificate can
// ever deregister it (I7).

use cardano/address.{Credential, Script}
use cardano/certificate.{Certificate, RegisterCredential, UnregisterCredential}
use cardano/transaction.{Transaction, placeholder}
use contracts_library/withdraw_zero.{accept_registration}
use loyalty_points/fixtures.{
  mint_logic_hash, mint_params, third_party_hash, third_party_params,
  transfer_hash,
}
use loyalty_points/logic
use loyalty_points/types.{MintAction, MintParams, ThirdPartyParams}

validator minting_logic(p: MintParams) {
  withdraw(redeemer: MintAction, account: Credential, self: Transaction) {
    logic.validate_mint(redeemer, account, self, p)
  }

  publish(_redeemer: Data, certificate: Certificate, _self: Transaction) {
    accept_registration(certificate)
  }

  else(_) {
    fail
  }
}

validator third_party_logic(p: ThirdPartyParams) {
  withdraw(_redeemer: Data, account: Credential, self: Transaction) {
    logic.validate_third_party(account, self, p)
  }

  publish(_redeemer: Data, certificate: Certificate, _self: Transaction) {
    accept_registration(certificate)
  }

  else(_) {
    fail
  }
}

// Points are non-transferable: an owner-initiated movement always fails (I3).
validator transfer_logic {
  withdraw(_redeemer: Data, _account: Credential, _self: Transaction) {
    False
  }

  publish(_redeemer: Data, certificate: Certificate, _self: Transaction) {
    accept_registration(certificate)
  }

  else(_) {
    fail
  }
}

// ------------------------------------------------------------------- Tests

fn registration(hash: ByteArray) -> Certificate {
  RegisterCredential { credential: Script(hash), deposit: Never }
}

fn deregistration(hash: ByteArray) -> Certificate {
  UnregisterCredential { credential: Script(hash), refund: Never }
}

test minting_logic_accepts_registration() {
  minting_logic.publish(
    mint_params,
    Void,
    registration(mint_logic_hash),
    placeholder,
  )
}

test third_party_logic_accepts_registration() {
  third_party_logic.publish(
    third_party_params,
    Void,
    registration(third_party_hash),
    placeholder,
  )
}

test transfer_logic_accepts_registration() {
  transfer_logic.publish(Void, registration(transfer_hash), placeholder)
}

test minting_logic_refuses_deregistration() fail {
  minting_logic.publish(
    mint_params,
    Void,
    deregistration(mint_logic_hash),
    placeholder,
  )
}

test third_party_logic_refuses_deregistration() fail {
  third_party_logic.publish(
    third_party_params,
    Void,
    deregistration(third_party_hash),
    placeholder,
  )
}

test transfer_logic_refuses_deregistration() fail {
  transfer_logic.publish(Void, deregistration(transfer_hash), placeholder)
}

test owner_transfer_always_fails() fail {
  transfer_logic.withdraw(Void, Script(transfer_hash), placeholder)
}
