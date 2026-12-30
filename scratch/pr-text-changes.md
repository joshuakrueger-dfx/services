# Changes to the pull request text, for after the push

The picture links move to the new commit. Everything not named here stays as it is on the pull request.

## What changed

**Wallets with a password** get every new view like wallets whose passkey opens them alone; the texts name the password where the others name the passkey.

**With the switch off** `/wallet` and `/wallet/send` request none of the new design's own code: the send views are loaded only where the switch is on, together with the data of the home page. If they cannot be loaded, the page says so and offers "Try again".

## Left out, or different

- **An arrived Lightning payment is not announced on the open receive page.** On `develop` the page of an invoice says "Payment received"; with the glass design that page is not used, and the payment shows in the history of the home page. A payment on-chain is announced on neither.

## Checks that became weaker, for a follow-up (new block)

The required runs have the glass design on. The switch set `prd`, which has it off, is started by hand and enters no result. A comparison of every changed test with `develop` found these checks weakened and not restored here:

- **A pull on the Send choice** (`passkey-wallet.spec.ts`): the full-stack test no longer proves that it starts no reload; a unit test does.
- **Back from Buy** accepts the selection or the home page; unit tests prove where it leads.
- **Escape** on the list of wallets is no longer pressed in the full-stack tests; a unit test does.
- **An invoice** with its amount, expiry, value and "Payment received" is checked in full only with `prd`.
- **Longer limits:** recognising an import 30 s instead of 15 s, the recovery words 60 s instead of 30 s, the fee of a speed-up 30 s instead of 15 s.
- **Broader matches:** alerts count only with text, the block height may have a separator, `On-Chain` counts beside `Bitcoin`, and the unit button is found by its class. The round trip between units proves nothing where a currency switch is off.
- **The buy button** is looked at once, not again after 3 s.
- **Tests on DEV with an empty wallet** see the welcome view: cash balances with their buttons, and the tap that opens Sell and Send, are proved only in the isolated stack.
- **Pictures and look:** the focus ring of Copy and Back on Receive, the type of the receive address, the red of a refused amount and the text colours of "Glass effect" have no check of their own any more.
- **With the switch off** the own views of Buy, Sell, wallet management, Expert mode, hardware wallets and invitations run in neither switch set as full-stack tests, because `prd` turns those features off too. `page-visits.json` has only the texts of the glass design for Receive and Send.
- **The shared steps accept the welcome view** also for a wallet with funds; that such a wallet never shows it is proved by unit tests.
- **Not compared line by line:** `wallet-support.spec.ts` and `waystone-dev.acceptance.ts` (only the lines with checks and actions), and the unit tests outside Buy, Sell, Send and the home page (only their titles and the number of checks).

## Not checked

- **The tests against separate Lightning and Spark networks:** adapted to the new pages, but not run.
- **A real Lightning or Spark address** on the send page, and an invoice from a wallet's own Lightning address.
