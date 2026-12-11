use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use cardano/address.{Credential}
use cardano/assets.{AssetName, PolicyId}
use cardano/certificate.{Certificate}
use cardano/transaction.{Transaction}
use contracts_library/settings/utils.{get_settings_datum}
use contracts_library/withdraw_zero.{accept_registration}

/// The Settings `current` value: a single-field record, `Constr(0, [issuer])`.
pub type IssuerSettings {
  issuer: VerificationKeyHash,
}

/// minting_logic (withdraw-0): the issuer key hash is read from the Settings
/// UTxO (reference input holding the settings NFT) and must have signed.
validator issuer_from_settings(
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) {
  withdraw(_redeemer: Data, _account: Credential, self: Transaction) {
    let datum = get_settings_datum(self, settings_policy, settings_token_name)
    expect settings: IssuerSettings = datum.current
    list.has(self.extra_signatories, settings.issuer)
  }

  publish(_redeemer: Data, certificate: Certificate, _self: Transaction) {
    accept_registration(certificate)
  }

  else(_) {
    fail
  }
}
