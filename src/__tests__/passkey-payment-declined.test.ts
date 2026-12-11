jest.mock('@dfx.swiss/wallet', () => ({
  RP_IDS: { prd: 'app.dfx.swiss', dev: 'dev.app.dfx.swiss', stg: 'stg.app.dfx.swiss', loc: 'localhost' },
}));

import { PASSKEY_NOT_CONFIRMED, PASSKEY_NOT_CONFIRMED_KEPT } from '../components/home/wallet/passkey-payment-prompt';
import {
  getOpenPasskey,
  setOpenPasskey,
  updateOpenPasskey,
  type OpenPasskey,
} from '../components/home/wallet/passkey-session';
import { PASSKEY_DECLINED, passkeyDeclined, paymentFailure } from '../components/home/wallet/passkey-submit';

// "Passkey before every payment": what the wallet makes of a passkey prompt that gave no assertion, and where the
// session keeps the object that asks.

const declined = () => Object.assign(new Error('The passkey did not confirm'), { code: PASSKEY_DECLINED });

describe('passkeyDeclined', () => {
  it("recognises the package's refusal by its code", () => {
    expect(passkeyDeclined(declined())).toBe(true);
  });

  it('recognises it as the cause of a kept signed payment', () => {
    const kept = Object.assign(new Error('refused'), { code: 'submit-refused', cause: declined() });

    expect(passkeyDeclined(kept)).toBe(true);
  });

  it.each([
    ['another refusal', Object.assign(new Error('x'), { code: 'PaymentConfirmationRequired' })],
    ['an error with another cause', Object.assign(new Error('x'), { code: 'submit-refused', cause: new Error('y') })],
    ['an error without a code', new Error('x')],
    ['a text', 'passkey-declined'],
    ['nothing', undefined],
    ['null', null],
  ])('does not take %s for it', (_name, error) => {
    expect(passkeyDeclined(error)).toBe(false);
  });
});

describe('paymentFailure after a declined passkey prompt', () => {
  it('says that nothing was sent and offers no resubmit when nothing was signed', () => {
    // The package released the prepared payment: there is nothing to submit again.
    expect(paymentFailure(declined())).toEqual({ text: PASSKEY_NOT_CONFIRMED, retry: false });
  });

  it('offers to submit the kept signed payment again when wallet-api asked for the passkey only at submit', () => {
    const kept = Object.assign(new Error('refused'), {
      code: 'submit-refused',
      prepared: { prepare: {} },
      signed: { txid: 't' },
      cause: declined(),
    });

    expect(paymentFailure(kept)).toEqual({ text: PASSKEY_NOT_CONFIRMED_KEPT, retry: true });
  });

  it('leaves every other failure as it was', () => {
    const refused = Object.assign(new Error('PaymentConfirmationRequired'), {
      statusCode: 403,
      code: 'PaymentConfirmationRequired',
      userMessage: 'Confirm this payment with your passkey.',
      retryable: true,
    });

    expect(paymentFailure(refused)).toEqual({ text: 'Confirm this payment with your passkey.', retry: false });
  });
});

describe('the payment confirmation of the open session', () => {
  const session: OpenPasskey = { token: 'wallet-token', credentialId: 'cred', bitcoinNetwork: 'regtest' };
  const confirmation = { setting: jest.fn(), change: jest.fn() } as unknown as OpenPasskey['paymentConfirmation'];

  afterEach(() => setOpenPasskey(undefined));

  it('is kept with the session that is open, beside what the session already holds', () => {
    setOpenPasskey({ ...session, receiveIndex: 3 });

    updateOpenPasskey(session, { paymentConfirmation: confirmation });

    expect(getOpenPasskey()?.paymentConfirmation).toBe(confirmation);
    expect(getOpenPasskey()?.receiveIndex).toBe(3);
  });

  it('is not put on another session, and is gone with the session', () => {
    setOpenPasskey({ ...session, token: 'other-token' });
    updateOpenPasskey(session, { paymentConfirmation: confirmation });
    expect(getOpenPasskey()?.paymentConfirmation).toBeUndefined();

    setOpenPasskey(session);
    updateOpenPasskey(session, { paymentConfirmation: confirmation });
    setOpenPasskey(undefined);
    setOpenPasskey(session);
    expect(getOpenPasskey()?.paymentConfirmation).toBeUndefined();
  });
});
