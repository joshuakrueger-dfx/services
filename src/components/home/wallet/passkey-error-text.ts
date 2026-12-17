import type { WalletSparkSendSwapErrorCode } from '@dfx.swiss/core';

// What the passkey wallet shows for a failure (M-14 of the passkey wallet gap analysis). The screen never shows the
// raw `message` of an error from wallet-api, @dfx.swiss/core or @dfx.swiss/wallet: it shows the text for the error's
// `code`, an app text the wallet threw itself, or the fallback below. A code without a text of its own stays out of
// the screen and is kept for the next diagnostic the person records (lastUnshownErrorCode).

export const PASSKEY_ERROR_FALLBACK = 'Something went wrong. Your bitcoin is safe. Please try again.';

export const PASSKEY_ERROR_UNREACHABLE =
  'The wallet service cannot be reached right now. Your bitcoin is safe. Check your connection and try again in a moment.';
export const PASSKEY_ERROR_SYNCING = 'The data is being updated. Please try again in a minute.';
export const PASSKEY_ERROR_UNAVAILABLE = 'This part of the wallet is not available right now. Please try again later.';
export const PASSKEY_ERROR_BUSY = 'Another payment of this wallet is being prepared. Please try again in a moment.';
export const PASSKEY_ERROR_SERVICE_BUSY = 'The wallet service is busy. Please try again in a moment.';
export const PASSKEY_ERROR_RATE_LIMITED = 'Too many attempts in a short time. Please wait a few minutes and try again.';
export const PASSKEY_ERROR_SESSION = 'Your wallet session has ended. Please log in again.';
export const PASSKEY_ERROR_NOT_CONFIRMED = 'The passkey was not confirmed. Please try again.';
// wallet-api could not verify the passkey's answer (400 ChallengeInvalid): a passkey with another key than the one
// registered for this credential, or a challenge that ran out or was used. Nothing was signed, sent or changed.
export const PASSKEY_ERROR_NOT_VERIFIED =
  'Your passkey could not be verified. Nothing was sent or changed. Please try again with the passkey of this wallet.';
export const PASSKEY_ERROR_REVOKED = 'This passkey was blocked. Log in with another passkey of this wallet.';
export const PASSKEY_ERROR_ALREADY_REGISTERED = 'This passkey is already registered.';
export const PASSKEY_ERROR_CROSS_DEVICE = 'Create the passkey on this device, not with a phone or another device.';
export const PASSKEY_ERROR_STORAGE =
  'This browser cannot store wallet data. Allow site data for this page and try again.';
export const PASSKEY_ERROR_WRONG_NETWORK = 'This address belongs to another Bitcoin network.';
export const PASSKEY_ERROR_DESTINATION = 'This is not a valid address. Check it and try again.';
export const PASSKEY_ERROR_OWN_ADDRESS = 'This is an address of your own wallet. Choose another address.';
export const PASSKEY_ERROR_FUNDS = 'Your balance is not enough for this (including the network fee).';
export const PASSKEY_ERROR_AMOUNT = 'Check the amount and try again.';
export const PASSKEY_ERROR_DUST = 'The amount is too small to send. Enter a larger amount.';
export const PASSKEY_ERROR_FEE_EXCEEDS = 'The network fee would be higher than the amount. Enter a larger amount.';
export const PASSKEY_ERROR_TOO_MANY_INPUTS =
  'This payment would combine too many small amounts. Send a smaller amount.';
export const PASSKEY_ERROR_EXPIRED = 'This payment has expired. Nothing was sent. Please start it again.';
export const PASSKEY_ERROR_REQUEST_EXPIRED = 'This request has expired. Please start again.';
export const PASSKEY_ERROR_NOT_SENT = 'The payment was not sent. Please start it again.';
export const PASSKEY_ERROR_OUTCOME_UNKNOWN =
  'It is not clear whether the payment was sent. Check the history before you send it again.';
export const PASSKEY_ERROR_CANCELLED = 'The payment was cancelled. Nothing was sent.';
export const PASSKEY_ERROR_INVOICE_OPEN = 'This invoice is already being paid.';
// A custom fee rate (switch walletCustomFee) that @dfx.swiss/wallet refuses before wallet-api is asked (not a whole
// number from 1 to 1000): the words of wallet-api's own refusal of a rate outside its bounds (FeeRateOutOfRange).
export const PASSKEY_ERROR_FEE_RATE =
  'This fee rate is not possible right now. Please enter a fee rate within the limits shown.';

// Texts other wallet modules already show; repeated here so this module imports nothing of the app (the modules
// that define them import passkey-host, which imports this one). A test pins each to its constant.
export const PASSKEY_ERROR_PRF = 'This passkey cannot hold a wallet on this device.';
export const PASSKEY_ERROR_SEED_MISMATCH =
  'This passkey does not match the addresses of this wallet. The wallet was not opened.';
export const PASSKEY_ERROR_DID_NOT_UNLOCK =
  'This passkey did not unlock the wallet. Please try again with the passkey of this wallet.';
export const PASSKEY_ERROR_UNKNOWN_PASSKEY = 'This passkey does not belong to a DFX wallet';
export const PASSKEY_ERROR_PLATFORM = 'This browser has no passkey support';
export const PASSKEY_ERROR_WRONG_HOST = 'The wallet is not available on this host.';
export const PASSKEY_ERROR_IN_APP = 'Open this page in your browser';
export const PASSKEY_ERROR_FRAMED =
  'The wallet does not open inside another page. Open it in its own tab to log in with your passkey.';
export const PASSKEY_ERROR_WALLET_NAME = 'This wallet name cannot be used. Please choose another name.';
export const PASSKEY_ERROR_PAYMENT_MISMATCH = 'The prepared payment does not match your request. Nothing was signed.';
export const PASSKEY_ERROR_PAYMENT_IN_FLIGHT =
  'Another payment from your account is still being sent. Please wait until it is sent or has failed.';
export const PASSKEY_ERROR_LOGIN_MISMATCH = 'The DFX login request does not match this wallet. Nothing was signed.';
// The refusals of a password wallet (passkey-password.ts passkeyPasswordError); the desk throws them for the words.
export const PASSKEY_ERROR_PASSWORD_WRONG = 'This password is not correct.';
export const PASSKEY_ERROR_PASSWORD_TOO_SHORT = 'The password needs at least {{min}} characters.';
export const PASSKEY_ERROR_PASSWORD_RATE_LIMITED = 'Too many attempts. Please wait a while and try again.';
// Cancel payment (feature walletBitcoinCancel): wallet-api's refusals of the cancellation and the device's own check.
export const PASSKEY_ERROR_CANCEL_NOT_POSSIBLE = 'This payment can no longer be cancelled.';
export const PASSKEY_ERROR_CANCEL_CONFIRMED = 'This payment is already confirmed and can no longer be cancelled.';
export const PASSKEY_ERROR_CANCEL_NOT_SENT_YET = 'This payment is still being sent. Please try again in a minute.';
export const PASSKEY_ERROR_CANCEL_PENDING = 'A cancellation of this payment is already being sent.';
export const PASSKEY_ERROR_CANCEL_DESCENDANTS =
  'Another payment already spends an output of this payment. Please wait until it is confirmed.';
export const PASSKEY_ERROR_CANCEL_TOO_SMALL =
  'This payment is too small to cancel: the network fee would take all of it.';
export const PASSKEY_ERROR_PAYMENT_CANCELLED = 'This payment was cancelled. The amount is back in your wallet.';
export const PASSKEY_ERROR_CANCEL_MISMATCH =
  'The prepared cancellation does not pay back to this wallet. Nothing was signed.';

// A payment whose confirmed fee no longer holds: the package signs only exactly what the user confirmed.
export const PASSKEY_ERROR_FEE_CHANGED = 'The fee changed. Nothing was sent. Check the new offer.';
// A Lightning payment that is too large for one signature, and an incoming one that is too large to claim.
export const PASSKEY_ERROR_SEND_TOO_LARGE = 'This amount is too large to send in one payment. Enter a smaller amount.';
export const PASSKEY_ERROR_CLAIM_TOO_LARGE = 'An incoming payment is too large to be added to your balance right now.';
// wallet-api did not store the device's answer or signature of a payment because it was too large (413
// `SparkAnswerTooLarge`; the send ends `answer-too-large`): the amount is not what was too large, so the amount
// sentence above would send the user the wrong way.
export const PASSKEY_ERROR_ANSWER_TOO_LARGE =
  'The signature of your device for this payment was too large to be stored. Nothing was sent. Please try again.';
// A Lightning payment whose invoice ran out after the offer (wallet-api's `errorCode` `expired`).
export const PASSKEY_ERROR_INVOICE_EXPIRED =
  'The invoice expired before the payment was sent. Nothing was sent. Please ask the recipient for a new invoice.';
export const PASSKEY_ERROR_SEND_RATE_LIMITED =
  'Too many payments in a short time. Nothing was sent. Please try again in a minute.';
export const PASSKEY_ERROR_SEND_GONE = 'This payment is no longer stored. Nothing is open.';
// The leaf swap of a Lightning payment (owner decision of 2026-12-15: at most 1,000,000 sats per confirmation, with the
// minimal-set rule). The cap text is the package's ready sentence (SPARK_SWAP_TOO_LARGE_MESSAGE of @dfx.swiss/wallet),
// for the device's refusal (`spark-swap-too-large`) and wallet-api's (`swap-cap`) alike; a test pins it to the package.
export const PASSKEY_ERROR_SWAP_CAP =
  'This payment cannot be made right now: the wallet would have to exchange more than 1,000,000 sats with the ' +
  'service provider in one step. Try a smaller amount.';
export const PASSKEY_ERROR_SWAP_CHANGED =
  'The payment no longer matches what you confirmed. Nothing was sent. Please start the payment again.';
export const PASSKEY_ERROR_SWAP_NOT_MINIMAL =
  'The exchange with the service provider was larger than this payment needs. Nothing was sent. Please try again.';
export const PASSKEY_ERROR_SWAP_INCOMPLETE =
  'After the exchange with the service provider your balance still did not fit this payment. Nothing was sent. ' +
  'Please try again.';
export const PASSKEY_ERROR_SWAP_INTERRUPTED =
  'The exchange with the service provider was interrupted. The payment was not sent. Your balance may show less ' +
  'until the next update.';
// The device was handed nothing it can check, or what it was handed did not check out: it signed nothing.
export const PASSKEY_ERROR_SIGN_CHECK =
  'Your wallet could not check what it was asked to sign. Nothing was signed. Please try again.';
export const PASSKEY_ERROR_SIGN_REFUSED =
  'Your wallet refused a signature it does not give. Nothing was sent. Please try again.';
export const PASSKEY_ERROR_SEND_UNCONFIRMED =
  'This payment is not confirmed by you. Nothing was sent. Please try again.';
export const PASSKEY_ERROR_RECEIVE_MISMATCH =
  "This payment request is not your wallet's own. Do not use it. Please create a new one.";
export const PASSKEY_ERROR_CLAIM_PENDING =
  'An incoming payment could not be added to your balance yet. It is added with a later update.';

// Scan to pay: the device's check of the invoice of a lookup (`spark-lnurl-mismatch` of @dfx.swiss/wallet: another
// invoice, amount, description, payment hash or network than the payment request, or one that ran out), and the codes
// of wallet-api's lookup routes and of a send of a lookup, with the sentences of wallet-api's catalog.
export const PASSKEY_ERROR_LNURL_MISMATCH =
  'The invoice no longer matches the payment request you saw, or it has run out. Nothing was signed. Get a new invoice.';
// The device could not ask the server of the payment request itself (`spark-lnurl-unreachable`, owner decision D1):
// offline, or a server whose CORS does not allow the request of this page.
// The device pays only the destination it read in the scanned text; wallet-api's answer named another one
// (`spark-destination-mismatch` of @dfx.swiss/wallet, passkey-scanned-destination.ts).
export const PASSKEY_ERROR_DESTINATION_NOT_SCANNED =
  'The server named another destination than the code you scanned. Nothing was paid. Please scan the code again.';
// A send this device cannot bind to a code scanned here (`spark-send-unbound` of @dfx.swiss/wallet).
export const PASSKEY_ERROR_SEND_UNBOUND =
  'This payment is not bound to a code scanned on this device. Nothing was paid. Please scan the code again.';
// A payment this device already signed (`spark-send-signed` of @dfx.swiss/wallet): it is only followed, never signed
// again; a new payment needs a new scan, and the earlier one may still complete.
export const PASSKEY_ERROR_SEND_SIGNED =
  'This device already signed this payment, and it may still complete. Do not pay it again. Scan the code again only if you want to make a new payment: the earlier one may still complete as well.';
export const PASSKEY_ERROR_LNURL_UNREACHABLE =
  "The wallet could not check the invoice with the receiver's server itself. The server may not allow it, or the connection is down. Nothing was signed.";
export const PASSKEY_ERROR_LOOKUP_TOO_MANY =
  'Other payment requests are still being looked up. Please wait a moment and try again.';
export const PASSKEY_ERROR_LOOKUP_RATE_LIMITED =
  'Too many payment requests were looked up. Please try again in a minute.';
export const PASSKEY_ERROR_LOOKUP_NOT_FOUND = 'This payment request is not known. Please scan it again.';
export const PASSKEY_ERROR_LOOKUP_NOT_READY = 'This payment request is still being looked up. Please wait a moment.';
export const PASSKEY_ERROR_LOOKUP_FAILED =
  'This payment request cannot be paid. Nothing left your wallet. Please scan it again.';
export const PASSKEY_ERROR_LOOKUP_CONFLICT =
  'This payment names a destination and a payment request. Please start the payment again.';

// wallet-api's `errorCode` of a Lightning send that ended without a payment because its leaf swap did not go as the
// user confirmed it, or because the device was handed nothing it signs. Which codes these are is the package's answer
// (`sparkSendSwapError` of @dfx.swiss/core); this table only gives each its sentence, and its type makes a code the
// package adds a type error until it has one.
export const SPARK_SEND_SWAP_ERROR_TEXTS: Readonly<Record<WalletSparkSendSwapErrorCode, string>> = {
  'sign-context': PASSKEY_ERROR_SIGN_CHECK,
  'package-value': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'swap-cap': PASSKEY_ERROR_SWAP_CAP,
  'swap-not-minimal': PASSKEY_ERROR_SWAP_NOT_MINIMAL,
  'swap-changed': PASSKEY_ERROR_SWAP_CHANGED,
  'swap-incomplete': PASSKEY_ERROR_SWAP_INCOMPLETE,
  'swap-interrupted': PASSKEY_ERROR_SWAP_INTERRUPTED,
};

// wallet-api's `errorCode` of a Lightning send whose signature was refused on the way (docs/sync-service.md of
// wallet-api, "Sign policy"): `signer-refused` is what a send carries; `never-signed`, `renew-context` and `renew-job`
// are the refusals of wallet-api's proxy signer that lead to it, named here as well so that none of them would ever
// show without a sentence.
export const SPARK_SEND_REFUSAL_TEXTS: Readonly<Record<string, string>> = {
  'signer-refused': PASSKEY_ERROR_SIGN_REFUSED,
  'never-signed': PASSKEY_ERROR_SIGN_REFUSED,
  'renew-context': PASSKEY_ERROR_SIGN_REFUSED,
  'renew-job': PASSKEY_ERROR_SIGN_REFUSED,
};
// wallet-api's `errorCode` of a send that failed for a reason of its destination, each with its sentence.
export const SPARK_SEND_FAILURE_TEXTS: Readonly<Record<string, string>> = {
  expired: PASSKEY_ERROR_INVOICE_EXPIRED,
};
// "Passkey before every payment": the passkey request of a payment or of the setting.
export const PASSKEY_ERROR_PASSKEY_EXPIRED = 'The passkey request has run out. Nothing was sent. Please start again.';
export const PASSKEY_ERROR_PASSKEY_NOT_READY = 'The passkey request is not ready yet. Please try again in a moment.';
export const PASSKEY_ERROR_PASSKEY_NOT_STARTED = 'The passkey was not asked. Nothing was sent. Please try again.';
export const PASSKEY_ERROR_PASSKEY_RESTART =
  'Your account asks for your passkey before every payment. Nothing was sent. Please start the payment again.';

// Texts the wallet modules throw as `new Error(text)` themselves. Only these messages reach the screen as they are.
export const PASSKEY_APP_ERROR_TEXTS: readonly string[] = [
  PASSKEY_ERROR_SEED_MISMATCH,
  PASSKEY_ERROR_PAYMENT_MISMATCH,
  PASSKEY_ERROR_LOGIN_MISMATCH,
  'The DFX session does not belong to this wallet. Nothing was signed.',
  'Open your passkey wallet first.',
  PASSKEY_ERROR_PAYMENT_IN_FLIGHT,
  'The network fee rate of this payment is above the current fast rate.',
  'The network fee of this payment is too high for its amount.',
  'The prepared payment pays to an address type this wallet cannot size.',
  PASSKEY_ERROR_PASSWORD_WRONG,
  PASSKEY_ERROR_PASSWORD_TOO_SHORT,
  PASSKEY_ERROR_PASSWORD_RATE_LIMITED,
  // passkey-bitcoin.ts: the receive address before wallet-api named its index, and an index or address this device
  // does not accept.
  'The receive address is not known yet. Please try again in a few seconds.',
  'This wallet could not be loaded. Please try again.',
];

// Every code wallet-api answers (`{ statusCode, code, message }`, DFXswiss/wallet-api README and
// src/common/wallet-error.ts, wallet-exception.filter.ts), and every code of @dfx.swiss/core's WalletApiErrorCode (a
// test checks the installed package). `null`: known, but the person can do nothing specific, so
// the fallback shows and the code goes to the diagnostic.
export const WALLET_API_ERROR_TEXTS: Readonly<Record<string, string | null>> = {
  AccountRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  AccountSyncPending: PASSKEY_ERROR_SYNCING,
  AddressConflict: null,
  AddressInvalid: null,
  // A spending address that is not one of this wallet's: a request the app built wrongly, nothing to do for the user.
  AddressNotOwned: null,
  AmountBelowDust: PASSKEY_ERROR_DUST,
  AmountInvalid: PASSKEY_ERROR_AMOUNT,
  BadRequest: null,
  BalanceHistoryRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  BroadcastFailed: PASSKEY_ERROR_NOT_SENT,
  BroadcastRejected: PASSKEY_ERROR_NOT_SENT,
  ChainNotSynced: PASSKEY_ERROR_SYNCING,
  CancelNotAffordable: PASSKEY_ERROR_CANCEL_TOO_SMALL,
  CancelPending: PASSKEY_ERROR_CANCEL_PENDING,
  ChainSyncStale: PASSKEY_ERROR_SYNCING,
  ChallengeInvalid: PASSKEY_ERROR_NOT_VERIFIED,
  // A passkey begin waited too long for its lock (503 with Retry-After: 2); nothing was stored.
  ChallengeLockBusy: PASSKEY_ERROR_SERVICE_BUSY,
  ChallengeRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  CrossDeviceRegistration: PASSKEY_ERROR_CROSS_DEVICE,
  CurrencyInvalid: null,
  DescriptorInvalid: null,
  DescriptorNotRegistered: null,
  // The addresses of a request do not come from one registered descriptor of the account (422): the app has to fix
  // the request, waiting does not help.
  DerivationUnknown: null,
  DescriptorRegisteredElsewhere: null,
  DestinationInvalid: PASSKEY_ERROR_DESTINATION,
  DestinationIsOwnAddress: PASSKEY_ERROR_OWN_ADDRESS,
  DestinationWrongNetwork: PASSKEY_ERROR_WRONG_NETWORK,
  DiagnosticInvalid: null,
  DiagnosticRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  DiagnosticTooLarge: null,
  EnsNameInvalid: PASSKEY_ERROR_DESTINATION,
  EsploraNotConfigured: PASSKEY_ERROR_UNAVAILABLE,
  EsploraPathInvalid: null,
  EsploraPathNotAllowed: null,
  FeeEstimatesStale: PASSKEY_ERROR_SYNCING,
  FeeEstimatesUnavailable: PASSKEY_ERROR_SYNCING,
  FeeExceedsAmount: PASSKEY_ERROR_FEE_EXCEEDS,
  FeeRateChoiceInvalid: null,
  // wallet-api feature customFeeRate; its answer carries its own sentence (userMessage), which wins.
  FeeRateOutOfRange: PASSKEY_ERROR_FEE_RATE,
  HistoryLimitInvalid: null,
  HttpError: null,
  InsufficientFunds: PASSKEY_ERROR_FUNDS,
  InternalServerError: null,
  LookupDisabled: PASSKEY_ERROR_UNAVAILABLE,
  OutboundRequestFailed: PASSKEY_ERROR_UNREACHABLE,
  OutboundUrlRefused: null,
  PasskeyCredentialAlreadyRegistered: PASSKEY_ERROR_ALREADY_REGISTERED,
  PasskeyCredentialNotFound: PASSKEY_ERROR_UNKNOWN_PASSKEY,
  PasskeyCredentialRevoked: PASSKEY_ERROR_REVOKED,
  PasskeyNotConfigured: PASSKEY_ERROR_UNAVAILABLE,
  PayloadTooLarge: null,
  PeriodInvalid: null,
  // A cancel of a prepared payment that was already submitted (409); the wallet's release() swallows it today.
  PrepareAlreadySubmitted: null,
  PrepareExpired: PASSKEY_ERROR_EXPIRED,
  // Also a prepared payment deleted a day after it expired, whose transaction may have gone out.
  PrepareNotFound: PASSKEY_ERROR_OUTCOME_UNKNOWN,
  PrepareRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  PrfResultsRefused: null,
  PricesNotSynced: PASSKEY_ERROR_SYNCING,
  PsbtTooLarge: PASSKEY_ERROR_TOO_MANY_INPUTS,
  RegistrationRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  SessionInvalid: PASSKEY_ERROR_SESSION,
  SessionRequired: PASSKEY_ERROR_SESSION,
  // Answered at submit when a signature does not verify: wallet-api queued nothing.
  SignatureInvalid: PASSKEY_ERROR_NOT_SENT,
  SparkAddressMissing: null,
  SparkAmountRequired: PASSKEY_ERROR_AMOUNT,
  // wallet-api refused the device's answer or signature as too large (413): the device does not send it again, and the
  // payment ends with `answer-too-large`: the answer was too large, not the amount.
  SparkAnswerTooLarge: PASSKEY_ERROR_ANSWER_TOO_LARGE,
  SparkDestinationUnsupported: PASSKEY_ERROR_DESTINATION,
  SparkIdentityInUse: null,
  SparkIdentityMismatch: null,
  SparkIdentityProofInvalid: null,
  SparkIdentityProofRequired: null,
  SparkInvoiceSendOpen: PASSKEY_ERROR_INVOICE_OPEN,
  SparkRequestClosed: null,
  SparkRequestExpired: PASSKEY_ERROR_REQUEST_EXPIRED,
  SparkRequestNotFound: null,
  SparkSessionRequired: null,
  SparkTooManyOpenRequests: PASSKEY_ERROR_RATE_LIMITED,
  // Another prepare or submit of this wallet holds the spend lock for a moment (503 with Retry-After).
  SpendLockBusy: PASSKEY_ERROR_BUSY,
  SubmitPayloadInvalid: null,
  // Too many submits in a short time (429); BitcoinSend retries it and then reports submit-unknown.
  SubmitRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  TooManyAddresses: null,
  TooManyDescriptors: null,
  TooManyInputs: PASSKEY_ERROR_TOO_MANY_INPUTS,
  TransactionInvalid: null,
  // Answered at submit, after the device signed: wallet-api queued nothing.
  TransactionMismatch: PASSKEY_ERROR_NOT_SENT,
  TransactionNotSigned: null,
  WalletDataNotFound: null,
  WalletFamilyDisabled: PASSKEY_ERROR_UNAVAILABLE,
  WalletListNotFound: null,
  // The cancel route (wallet-api feature bitcoinCancel, DFXswiss/packages#327); PaymentCancelled also answers a repeat
  // submit of a payment whose cancellation is in a block.
  PaymentCancelled: PASSKEY_ERROR_PAYMENT_CANCELLED,
  PaymentConfirmed: PASSKEY_ERROR_CANCEL_CONFIRMED,
  PaymentHasDescendants: PASSKEY_ERROR_CANCEL_DESCENDANTS,
  PaymentNotBroadcast: PASSKEY_ERROR_CANCEL_NOT_SENT_YET,
  PaymentNotCancellable: PASSKEY_ERROR_CANCEL_NOT_POSSIBLE,
  PaymentNotFound: PASSKEY_ERROR_CANCEL_NOT_POSSIBLE,
  // Listed by @dfx.swiss/core 1.0.0-beta.2. prepare answers PaymentUnresolved while an earlier payment of the account
  // is still being sent; submit answers PaymentNotSubmitted when the signed transaction never arrived (nothing sent).
  PaymentNotSubmitted: PASSKEY_ERROR_NOT_SENT,
  PaymentUnresolved: PASSKEY_ERROR_PAYMENT_IN_FLIGHT,
  // wallet-api develop d50bf67: a prepare request that mixes the addresses of several wallets; only an app error can
  // send it, so the general sentence shows and the code goes to the diagnostic.
  AddressesOfSeveralWallets: null,
  // Imported seeds and key slots (M-03): the app does not offer these yet; their own texts come with those changes.
  // Until then the general sentence shows and the code goes to the diagnostic. The last passkey (M-05): the block
  // sheet of passkey-desk.tsx catches LastCredential itself and asks again, so this text is not reached there.
  CredentialNotOwned: null,
  DescriptorRegisteredInAccount: null,
  DescriptorTypeRegistered: null,
  EncryptedSecretIdTaken: null,
  EncryptedSecretInvalid: null,
  ImportIdInvalid: null,
  ImportedSeedNotFound: null,
  ImportedSeedPaymentPending: null,
  ImportedSeedRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  LastCredential: null,
  LastSlot: null,
  SlotExists: null,
  SlotKindNotSupported: null,
  SlotNotFound: null,
  TooManyImportedSeeds: null,
  TooManySlots: null,
  WalletSelectorInvalid: null,
  // wallet-api develop 12566e4: a 400 for a bad filter of the wallets list route. The app sends no filter today, so
  // only an app error can cause it: the general sentence, and the code goes to the diagnostic.
  WalletFilterInvalid: null,
  // Listed by @dfx.swiss/core 1.0.0-beta.4: a feature switched off in this environment, and the rate limits of the
  // portfolio, receipts, wallets, wallet seed, DFX history and co-signature routes.
  WalletFeatureDisabled: PASSKEY_ERROR_UNAVAILABLE,
  DfxLinkNotConfigured: PASSKEY_ERROR_UNAVAILABLE,
  DfxHistoryRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  PortfolioRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  ReceiptRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  SignatureRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  WalletSeedRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  WalletsRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  // Receipts, history pages, password and private-key wallets, several wallets per account, the DFX history link and
  // co-signed payments (core 1.0.0-beta.4): the app does not offer these yet; their own texts come with those changes.
  // Until then the general sentence shows and the code goes to the diagnostic.
  AddressInOtherWallet: null,
  DfxCredentialInvalid: null,
  DfxLinkActive: null,
  ExtendedKeyInvalid: null,
  HistoryCursorInvalid: null,
  HistoryEntryNotFound: null,
  KdfParametersTooWeak: null,
  LanguageInvalid: null,
  PassphraseSlotsMismatch: null,
  PasskeyWalletNotRemovable: null,
  PlaintextSecretRefused: null,
  PsbtCountInvalid: null,
  PublicKeyInvalid: null,
  ScopeInvalid: null,
  SeedProtectionInvalid: null,
  SeedProtectionMismatch: null,
  TooManyWallets: null,
  TransactionDropped: null,
  TransactionNotFound: null,
  TxidInvalid: null,
  WalletNotFound: null,
  WalletPaymentPending: null,
  WalletSeedExists: null,
  // The Spark send, the destination check and "passkey before every payment" of wallet-api, as the wallet package
  // after 1.0.0-beta.19 lists them. The screens of these flows show wallet-api's own sentence (`userMessage`) first;
  // these texts stand where a caller has only the code.
  DestinationExpired: PASSKEY_ERROR_REQUEST_EXPIRED,
  DestinationOtherNetwork: PASSKEY_ERROR_DESTINATION,
  DestinationRateLimited: PASSKEY_ERROR_RATE_LIMITED,
  DestinationUnrecognized: PASSKEY_ERROR_DESTINATION,
  DestinationUnsupported: PASSKEY_ERROR_DESTINATION,
  PaymentConfirmationRequired: PASSKEY_ERROR_NOT_CONFIRMED,
  SparkAmountConflict: PASSKEY_ERROR_AMOUNT,
  SparkAmountInvalid: PASSKEY_ERROR_AMOUNT,
  SparkInvoiceExpired: PASSKEY_ERROR_REQUEST_EXPIRED,
  SparkRequestIdConflict: null,
  // Scan to pay (wallet-api `/v1/wallet/lnurl/lookups` and a Spark send with `lookupId`).
  LnurlLookupTooMany: PASSKEY_ERROR_LOOKUP_TOO_MANY,
  LnurlLookupRateLimited: PASSKEY_ERROR_LOOKUP_RATE_LIMITED,
  LnurlLookupNotFound: PASSKEY_ERROR_LOOKUP_NOT_FOUND,
  LnurlLookupNotReady: PASSKEY_ERROR_LOOKUP_NOT_READY,
  LnurlLookupFailed: PASSKEY_ERROR_LOOKUP_FAILED,
  SparkLookupConflict: PASSKEY_ERROR_LOOKUP_CONFLICT,
  // Watch-only descriptors of further wallets (wallet management): the form that adds one shows its own sentence.
  DescriptorChecksumInvalid: null,
  DescriptorKindNotSupported: null,
};

// Every `WalletError.code` of @dfx.swiss/wallet (DFXswiss/packages, packages/wallet/src/util/errors.ts and its
// subclasses): the installed 1.0.0-beta.19 (a test scans its build), the earlier 0.2.x and the branches develop and main
// of the packages repository. Then the names of the DOMExceptions a WebAuthn ceremony rejects with: every passkeyMessage() call
// site that can reject with a DOMException runs a passkey ceremony (the address copy, whose refused clipboard is a
// NotAllowedError too, shows its own text).
export const WALLET_PACKAGE_ERROR_TEXTS: Readonly<Record<string, string | null>> = {
  'amount-below-dust': PASSKEY_ERROR_DUST,
  'async-key-use': null,
  'cancel-mismatch': PASSKEY_ERROR_CANCEL_MISMATCH,
  'ceremony-cancelled': PASSKEY_ERROR_NOT_CONFIRMED,
  'ceremony-superseded': PASSKEY_ERROR_NOT_CONFIRMED,
  'chain-unavailable': PASSKEY_ERROR_UNAVAILABLE,
  'confirm-required': null,
  'credential-ambiguous': PASSKEY_ERROR_DID_NOT_UNLOCK,
  'credential-mismatch': PASSKEY_ERROR_DID_NOT_UNLOCK,
  'csprng-unavailable': null,
  'embedded-context': PASSKEY_ERROR_FRAMED,
  'foreign-input': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'in-app-browser': PASSKEY_ERROR_IN_APP,
  'insufficient-funds': PASSKEY_ERROR_FUNDS,
  'invalid-address': PASSKEY_ERROR_DESTINATION,
  'invalid-amount': PASSKEY_ERROR_AMOUNT,
  // The derivation of the wallet's own Lightning address (DFXswiss/packages#363) refused a domain or identity key: the
  // session answers the address as failed, so no screen of a payment shows it; the general sentence where one would.
  'invalid-lightning-address': null,
  'invalid-bolt11': PASSKEY_ERROR_DESTINATION,
  'invalid-derivation-path': null,
  'invalid-endpoint': null,
  'invalid-evm-address': null,
  'invalid-fee-rate': PASSKEY_ERROR_FEE_RATE,
  'invalid-jwt': PASSKEY_ERROR_SESSION,
  'invalid-message': null,
  'invalid-mnemonic': null,
  'invalid-network': null,
  'invalid-prf-output': PASSKEY_ERROR_PRF,
  'invalid-psbt': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'invalid-public-key': null,
  'invalid-spark-address': null,
  'invalid-storage-key': null,
  'invalid-transaction': null,
  'invalid-utxo': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'invalid-wallet-name': PASSKEY_ERROR_WALLET_NAME,
  'key-unavailable': PASSKEY_ERROR_SESSION,
  'keyring-wiped': PASSKEY_ERROR_SESSION,
  'login-message-mismatch': PASSKEY_ERROR_LOGIN_MISMATCH,
  'login-text-refused': PASSKEY_ERROR_LOGIN_MISMATCH,
  // The checks of the previous transactions run before the device signs an input.
  'missing-previous-transaction': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'network-not-allowed': null,
  'no-credential': PASSKEY_ERROR_NOT_CONFIRMED,
  // WalletApiAuth refused the passkey after wallet-api's answer; that answer (`refusal`: PasskeyCredentialRevoked or
  // PasskeyCredentialNotFound) names the reason and wins when it has a text (DEFERRING_CODES).
  'passkey-refused': PASSKEY_ERROR_REVOKED,
  'platform-unsupported': PASSKEY_ERROR_PLATFORM,
  'prepare-mismatch': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'previous-output-mismatch': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'previous-transaction-mismatch': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'prf-mismatch': PASSKEY_ERROR_PRF,
  'prf-unavailable': PASSKEY_ERROR_PRF,
  'provider-error': PASSKEY_ERROR_UNREACHABLE,
  'provider-invalid': null,
  'provider-unavailable': PASSKEY_ERROR_UNREACHABLE,
  'seed-mismatch': PASSKEY_ERROR_SEED_MISMATCH,
  'send-cancelled': PASSKEY_ERROR_CANCELLED,
  'signing-failed': null,
  'spark-amount-invalid': PASSKEY_ERROR_AMOUNT,
  'spark-amount-out-of-range': PASSKEY_ERROR_AMOUNT,
  'spark-api-key-missing': PASSKEY_ERROR_UNAVAILABLE,
  'spark-claim-unknown': null,
  'spark-codec-invalid': null,
  'spark-comment-too-long': null,
  'spark-destination-unsupported': PASSKEY_ERROR_DESTINATION,
  'spark-disabled': PASSKEY_ERROR_UNAVAILABLE,
  'spark-identity-mismatch': null,
  'spark-invalid-amount': null,
  'spark-not-connected': null,
  'spark-receive-failed': null,
  'spark-sdk-unavailable': PASSKEY_ERROR_UNREACHABLE,
  'spark-send-declined': PASSKEY_ERROR_CANCELLED,
  'spark-send-failed': PASSKEY_ERROR_NOT_SENT,
  'spark-send-mismatch': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'spark-session-not-running': PASSKEY_ERROR_UNREACHABLE,
  'spark-signer-closed': PASSKEY_ERROR_UNREACHABLE,
  'spark-target-unsupported': null,
  'spark-timeout': PASSKEY_ERROR_UNREACHABLE,
  'spark-token-unsupported': null,
  'spark-unknown-method': null,
  'spark-username-invalid': null,
  'storage-failed': PASSKEY_ERROR_STORAGE,
  'storage-unavailable': PASSKEY_ERROR_STORAGE,
  'submit-refused': PASSKEY_ERROR_NOT_SENT,
  'submit-unknown': PASSKEY_ERROR_OUTCOME_UNKNOWN,
  // Thrown after signing, before anything is submitted.
  'txid-mismatch': PASSKEY_ERROR_NOT_SENT,
  'unknown-address': null,
  'unsupported-sighash': PASSKEY_ERROR_PAYMENT_MISMATCH,
  'user-activation-missing': PASSKEY_ERROR_NOT_CONFIRMED,
  'wrong-origin': PASSKEY_ERROR_WRONG_HOST,
  // Added in @dfx.swiss/wallet 1.0. Imported seeds and encrypted secrets (M-03) are not offered by the app yet; their
  // own texts come with those changes. The block sheet catches `last-credential` (M-05) itself and asks again.
  'encrypted-secret-unreadable': null,
  'import-duplicate': null,
  'import-limit-reached': null,
  'import-not-found': null,
  'import-payment-pending': null,
  'import-registered-elsewhere': null,
  'import-syncing': PASSKEY_ERROR_SYNCING,
  'import-unavailable-no-prf': PASSKEY_ERROR_PRF,
  'invalid-descriptor': null,
  'invalid-encrypted-secret': null,
  'invalid-import-name': null,
  'invalid-imported-seed': null,
  'last-credential': null,
  'webcrypto-unavailable': null,
  // Password wallets (a wrong or too short password and the rate limit get the texts of passkeyPasswordError in
  // passkey-password.tsx first), private-key and extended-key wallets and the wallet management of
  // @dfx.swiss/wallet 1.0: the other codes have no text of their own yet.
  'extended-key-script-type-conflict': null,
  'extended-key-wrong-network': null,
  'extended-private-key': null,
  'invalid-extended-key': null,
  'invalid-kdf': null,
  'invalid-password': null,
  'invalid-private-key': null,
  'invalid-private-key-wallet': null,
  'invalid-wallet-seed': null,
  'kdf-too-weak': null,
  'plaintext-secret-refused': null,
  'private-key-needs-passkey': null,
  'private-key-wrong-network': null,
  'seed-protection-mismatch': null,
  'wallet-locked': null,
  'wallet-not-found': null,
  'wallet-payment-pending': null,
  'wallet-seed-exists': null,
  'wallet-seed-missing': null,
  'weak-password': null,
  // ImportMnemonicError of the seed import (M-03, imported-seed/bip39), which the app does not offer yet.
  'mnemonic-checksum': null,
  'mnemonic-electrum': null,
  'mnemonic-empty': null,
  'mnemonic-unknown-word': null,
  'mnemonic-word-count': null,
  // Added in @dfx.swiss/wallet 1.0.0-beta.10. Hardware wallets, watch-only accounts and external signers are not
  // offered by the passkey wallet; the options codes are mistakes of the caller.
  'async-signer': null,
  'hardware-account-mismatch': null,
  'hardware-address-mismatch': null,
  'hardware-cancelled': null,
  'hardware-device-error': null,
  'hardware-invalid-answer': null,
  'hardware-not-connected': null,
  'hardware-sdk-unavailable': null,
  'hardware-unsupported-output': null,
  'invalid-device-unlock-days': null,
  'invalid-fingerprint': null,
  'invalid-options': null,
  'invalid-xpub': null,
  'password-required': null,
  'unsupported-script-type': null,
  // The prepared transaction names an input or change output without a derivation of this account; refused before
  // signing.
  'missing-derivation': PASSKEY_ERROR_PAYMENT_MISMATCH,
  // The signature check after signing failed; thrown before anything is submitted.
  'invalid-signature': PASSKEY_ERROR_NOT_SENT,
  'signature-missing': PASSKEY_ERROR_NOT_SENT,
  'signed-psbt-mismatch': PASSKEY_ERROR_NOT_SENT,
  AbortError: PASSKEY_ERROR_NOT_CONFIRMED,
  NotAllowedError: PASSKEY_ERROR_NOT_CONFIRMED,
  TimeoutError: PASSKEY_ERROR_NOT_CONFIRMED,
  InvalidStateError: PASSKEY_ERROR_ALREADY_REGISTERED,
  NotSupportedError: PASSKEY_ERROR_PLATFORM,
  SecurityError: PASSKEY_ERROR_WRONG_HOST,
  // Thrown by the wallet package after 1.0.0-beta.19: the passkey asked before a payment gave no assertion, a
  // Lightning send that is still open or has expired, and two faults of the Spark signer protocol.
  'passkey-declined': PASSKEY_ERROR_NOT_CONFIRMED,
  'spark-request-id-invalid': null,
  'spark-send-expired': PASSKEY_ERROR_EXPIRED,
  'spark-send-open': PASSKEY_ERROR_INVOICE_OPEN,
  'spark-signer-timeout': PASSKEY_ERROR_UNREACHABLE,
  // The binding fee (owner decision Q5): a package or transaction that is no longer the confirmed one is not signed.
  'confirmed-payment-changed': PASSKEY_ERROR_FEE_CHANGED,
  'spark-fee-increased': PASSKEY_ERROR_FEE_CHANGED,
  // Size limits of a Lightning payment: the device's own (`spark-send-too-large`), wallet-api's for a send
  // (`leaf-limit`, the `errorCode` of the send; `answer-too-large` is the answer of the device, not the amount) and
  // for an incoming transfer (`claim-leaf-limit`, `claim-answer-too-large`, the `errorCode` of the wallet state).
  'spark-send-too-large': PASSKEY_ERROR_SEND_TOO_LARGE,
  'leaf-limit': PASSKEY_ERROR_SEND_TOO_LARGE,
  'answer-too-large': PASSKEY_ERROR_ANSWER_TOO_LARGE,
  'claim-leaf-limit': PASSKEY_ERROR_CLAIM_TOO_LARGE,
  'claim-answer-too-large': PASSKEY_ERROR_CLAIM_TOO_LARGE,
  'spark-send-rate-limited': PASSKEY_ERROR_SEND_RATE_LIMITED,
  'spark-send-gone': PASSKEY_ERROR_SEND_GONE,
  // The leaf swap of a Lightning payment: the device refuses a swap above the cap before the user is asked, and a
  // package after the swap that is not the confirmed payment.
  'spark-swap-too-large': PASSKEY_ERROR_SWAP_CAP,
  'spark-swap-changed': PASSKEY_ERROR_SWAP_CHANGED,
  // The device rebuilds what it signs from the sign context: a request it cannot rebuild, or a transaction it cannot
  // read, is not signed (`mismatch` names the reason, for the diagnostic only).
  'spark-sighash-mismatch': PASSKEY_ERROR_SIGN_CHECK,
  'spark-tx-invalid': PASSKEY_ERROR_SIGN_CHECK,
  // A package the device would sign without the user's yes that stands.
  'spark-send-unconfirmed': PASSKEY_ERROR_SEND_UNCONFIRMED,
  // A Lightning receive whose payment request is not the wallet's own.
  'spark-receive-mismatch': PASSKEY_ERROR_RECEIVE_MISMATCH,
  // Scan to pay: the invoice of a lookup that does not pass the device's check before it signs.
  'spark-lnurl-mismatch': PASSKEY_ERROR_LNURL_MISMATCH,
  // The device could not ask the server of the payment request itself (owner decision D1); nothing was signed.
  'spark-lnurl-unreachable': PASSKEY_ERROR_LNURL_UNREACHABLE,
  'spark-destination-mismatch': PASSKEY_ERROR_DESTINATION_NOT_SCANNED,
  'spark-send-unbound': PASSKEY_ERROR_SEND_UNBOUND,
  'spark-send-signed': PASSKEY_ERROR_SEND_SIGNED,
  // "Passkey before every payment" (owner decision E6): the passkey request of the click.
  'passkey-challenge-expired': PASSKEY_ERROR_PASSKEY_EXPIRED,
  'passkey-challenge-used': PASSKEY_ERROR_PASSKEY_EXPIRED,
  'passkey-challenge-not-ready': PASSKEY_ERROR_PASSKEY_NOT_READY,
  'passkey-not-started': PASSKEY_ERROR_PASSKEY_NOT_STARTED,
  'payment-confirmation-restart': PASSKEY_ERROR_PASSKEY_RESTART,
  // The app asked the package's explicit "feature off" for a change of the setting: an app error.
  'payment-confirmation-disabled': null,
  // Watch-only descriptors of further wallets: the form that adds one shows its own sentence.
  'descriptor-checksum': null,
  'descriptor-not-supported': null,
};

// A wrapper whose cause names the reason better: `submit-refused` carries wallet-api's refusal (for example
// `PrepareExpired`), `provider-unavailable` the answer it could not use, `passkey-refused` wallet-api's answer to the
// passkey. `submit-unknown` is no such wrapper: its cause may be a network error, and the payment may have gone out
// all the same.
const DEFERRING_CODES = ['submit-refused', 'provider-unavailable', 'passkey-refused'];

// Where an SDK error may carry the wallet-api body or the error it wraps (and `refusal` of the wallet package's
// PasskeyRefusedError), and how deep: a self-referencing error cannot loop. passkeyUnknownCredential and
// passkeyPrfUnsupported (passkey-host.ts) decide by the code found here too.
const WRAPPED_ERROR_KEYS = ['cause', 'body', 'data', 'error', 'response', 'refusal'];
const MAX_WRAP_DEPTH = 3;

// An answer of @dfx.swiss/core without a code: status 0 is a network failure, 408 and the gateway statuses mean
// wallet-api itself did not answer (section 9.2 of the gap analysis), and 429 a rate limit. A 401 without a code is not
// wallet-api's (its 401s carry SessionRequired, SessionInvalid or PasskeyCredentialRevoked) but, for example, the
// DFX API's during a buy or sell, so it gets no session text.
const STATUS_TEXTS: Readonly<Record<number, string>> = {
  0: PASSKEY_ERROR_UNREACHABLE,
  408: PASSKEY_ERROR_UNREACHABLE,
  429: PASSKEY_ERROR_RATE_LIMITED,
  502: PASSKEY_ERROR_UNREACHABLE,
  503: PASSKEY_ERROR_UNREACHABLE,
  504: PASSKEY_ERROR_UNREACHABLE,
};

type ErrorLink = { code?: string; status?: number; message?: string };

let lastUnshown: string | undefined;

function has(table: object, key: string | number): boolean {
  return Object.prototype.hasOwnProperty.call(table, key);
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined;
}

function link(value: Record<string, unknown>): ErrorLink {
  const code = typeof value.code === 'string' && value.code !== '' ? value.code : undefined;
  const name = typeof value.name === 'string' && has(WALLET_PACKAGE_ERROR_TEXTS, value.name) ? value.name : undefined;
  const status = typeof value.statusCode === 'number' ? value.statusCode : undefined;
  const message = typeof value.message === 'string' ? value.message : undefined;
  return { code: code ?? name, status, message };
}

// The error and the errors it wraps, outermost first.
function chain(error: unknown): ErrorLink[] {
  const links: ErrorLink[] = [];
  let current = record(error);
  for (let depth = 0; current !== undefined && depth <= MAX_WRAP_DEPTH; depth += 1) {
    links.push(link(current));
    const from: Record<string, unknown> = current;
    const key = WRAPPED_ERROR_KEYS.find((candidate) => record(from[candidate]) !== undefined);
    current = key === undefined ? undefined : record(from[key]);
  }
  return links;
}

function known(code: string): boolean {
  return has(WALLET_API_ERROR_TEXTS, code) || has(WALLET_PACKAGE_ERROR_TEXTS, code);
}

function codeText(code: string): string | null {
  return has(WALLET_API_ERROR_TEXTS, code) ? WALLET_API_ERROR_TEXTS[code] : WALLET_PACKAGE_ERROR_TEXTS[code];
}

function shown(code: string): boolean {
  return known(code) && codeText(code) !== null;
}

function codesOf(error: unknown): string[] {
  return chain(error)
    .map((item) => item.code)
    .filter((code): code is string => code !== undefined);
}

// The outermost known code, except a deferring wrapper with a code below it that has a text.
function chosenCode(codes: string[]): string | undefined {
  return codes.find(
    (code, index) => known(code) && !(DEFERRING_CODES.includes(code) && codes.slice(index + 1).some(shown)),
  );
}

// The code an error carries, for a caller that branches on it (CONTRIBUTING: handle each error by its `code`, never
// by its message): the code the text below is chosen by, else the outermost code, else undefined. A deferring
// wrapper whose inner code has no text (submit-refused around TransactionNotSigned) answers the wrapper's code.
export function passkeyErrorCode(error: unknown): string | undefined {
  const codes = codesOf(error);
  return chosenCode(codes) ?? codes[0];
}

// The text for one error, or undefined when it has none of its own (the caller shows its fallback).
export function passkeyErrorText(error: unknown): string | undefined {
  const links = chain(error);
  const codes = codesOf(error);
  const chosen = chosenCode(codes);
  if (chosen !== undefined) {
    const text = codeText(chosen);
    if (text !== null) return text;
    lastUnshown = chosen;
    return undefined;
  }
  if (codes.length > 0) {
    lastUnshown = codes[0];
    return undefined;
  }
  const status = links.find((item) => item.status !== undefined)?.status;
  if (status !== undefined && has(STATUS_TEXTS, status)) return STATUS_TEXTS[status];
  const own = links.find((item) => item.message !== undefined && PASSKEY_APP_ERROR_TEXTS.includes(item.message));
  if (own?.message !== undefined) return own.message;
  // No text is chosen by a message: a failed fetch reaches the wallet only through @dfx.swiss/core, which answers
  // it with status 0 (STATUS_TEXTS), and the wallet fetches nothing of its own (passkey-wallet-api-only.test.ts).
  if (status !== undefined) lastUnshown = `HTTP ${status}`;
  return undefined;
}

// For the login, whose every request goes to wallet-api: wallet-api answers every request with a code, an unknown
// route too (`HttpError`), so a 404 without a code came from the host in front of it, and wallet-api is not there.
export function passkeyLoginErrorText(error: unknown): string | undefined {
  const status = chain(error).find((item) => item.status !== undefined)?.status;
  if (status === 404 && codesOf(error).length === 0) return PASSKEY_ERROR_UNREACHABLE;
  return passkeyErrorText(error);
}

export function passkeyErrorMessage(error: unknown): string {
  return passkeyErrorText(error) ?? PASSKEY_ERROR_FALLBACK;
}

// The code of the last error that showed the fallback, for the next diagnostic; never shown on the screen.
export function lastUnshownErrorCode(): string | undefined {
  return lastUnshown;
}

export function resetUnshownErrorCode(): void {
  lastUnshown = undefined;
}
