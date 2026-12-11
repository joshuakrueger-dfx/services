import { useEffect, useRef, useState, type JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import { PASSKEY_PROMPT } from './passkey-payment-prompt';
import { passkeyDeclined, walletAnswerText } from './passkey-submit';

// The account setting "Passkey before every payment" in the wallet's settings. The setting lives in wallet-api, per
// account, off by default; this row shows the value wallet-api holds and asks it to change it. Both directions need
// the passkey: the package's `change()` asks a challenge, then the passkey, then stores the value. The check itself
// runs in the package before a payment is signed (BitcoinSend, the Spark session); this row decides nothing.

export const PAYMENT_PASSKEY_TITLE = 'Passkey before every payment';
export const PAYMENT_PASSKEY_ON = 'Every payment needs your passkey.';
export const PAYMENT_PASSKEY_OFF = 'Payments are confirmed with the button.';
export const PAYMENT_PASSKEY_LOADING = 'Loading…';
export const PAYMENT_PASSKEY_DECLINED = 'The passkey was not confirmed. The setting is unchanged.';
export const PAYMENT_PASSKEY_LOAD_FAILED = 'The setting could not be loaded.';

// What the row needs of the package's PaymentConfirmation.
export interface PaymentConfirmationControl {
  setting: () => Promise<boolean>;
  change: (passkeyBeforePayment: boolean) => Promise<boolean>;
}

type State =
  | { status: 'loading' }
  | { status: 'load-failed' }
  | { status: 'ready' | 'changing'; value: boolean }
  // The change failed: `value` is still what wallet-api holds, `error` the sentence for the user.
  | { status: 'failed'; value: boolean; error: string };

export default function PasskeyPaymentConfirmation({ control }: { control: PaymentConfirmationControl }): JSX.Element {
  const { translate } = useSettingsContext();
  const t = (key: string) => translate('screens/home', key);
  const [state, setState] = useState<State>({ status: 'loading' });
  const [round, setRound] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The value wallet-api holds now; read when the settings open and again on "Try again".
  useEffect(() => {
    let current = true;
    setState({ status: 'loading' });
    control.setting().then(
      (value) => {
        if (current) setState({ status: 'ready', value });
      },
      () => {
        if (current) setState({ status: 'load-failed' });
      },
    );
    return () => {
      current = false;
    };
  }, [control, round]);

  // Runs in the click on the switch: `change()` is called at once, with nothing awaited before it, because some
  // browsers show a passkey prompt only shortly after a click. The value on screen changes only with wallet-api's
  // answer.
  function toggle(value: boolean): void {
    const change = control.change(!value);
    setState({ status: 'changing', value });
    change.then(
      (stored) => {
        if (mounted.current) setState({ status: 'ready', value: stored });
      },
      (error: unknown) => {
        if (!mounted.current) return;
        setState({
          status: 'failed',
          value,
          error: passkeyDeclined(error) ? PAYMENT_PASSKEY_DECLINED : walletAnswerText(error),
        });
      },
    );
  }

  const known = state.status === 'ready' || state.status === 'changing' || state.status === 'failed';
  const on = known && state.value;
  let detail: string;
  if (state.status === 'loading') detail = PAYMENT_PASSKEY_LOADING;
  else if (state.status === 'load-failed') detail = PAYMENT_PASSKEY_LOAD_FAILED;
  else if (state.status === 'changing') detail = PASSKEY_PROMPT;
  else if (state.status === 'failed') detail = state.error;
  else detail = state.value ? PAYMENT_PASSKEY_ON : PAYMENT_PASSKEY_OFF;
  const failed = state.status === 'failed' || state.status === 'load-failed';

  return (
    <div
      className="flex min-h-[60px] w-full items-center gap-3 px-4 py-3 text-left"
      data-testid="passkey-payment-confirmation"
      data-status={state.status}
    >
      <span className="min-w-0 flex-1 text-base font-medium">
        <span id="passkey-payment-confirmation-title">{t(PAYMENT_PASSKEY_TITLE)}</span>
        <small
          role={failed ? 'alert' : 'status'}
          className={`block text-sm font-normal leading-[1.43] ${failed ? 'text-dfxRedBlue-400' : 'text-dfxBlue-400'}`}
        >
          {t(detail)}
        </small>
        {state.status === 'load-failed' ? (
          <button
            type="button"
            className="mt-1 min-h-[44px] text-sm font-semibold text-dfxBlue-800 underline"
            onClick={() => setRound((count) => count + 1)}
          >
            {t('Try again')}
          </button>
        ) : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="passkey-payment-confirmation-title"
        aria-busy={state.status === 'changing' || undefined}
        disabled={state.status !== 'ready' && state.status !== 'failed'}
        // Enabled only while the value is known and no change runs.
        onClick={() => toggle(on)}
        className={`relative h-8 w-14 shrink-0 rounded-full border-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dfxBlue-800 disabled:opacity-50 ${
          on ? 'bg-dfxBlue-800' : 'bg-dfxGray-500'
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-1 h-6 w-6 rounded-full bg-white ${on ? 'left-7' : 'left-1'}`}
        />
      </button>
    </div>
  );
}
