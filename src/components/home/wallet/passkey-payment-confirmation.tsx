import { useEffect, useRef, useState, type JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import { PASSKEY_PROMPT } from './passkey-payment-prompt';
import { passkeyDeclined, walletAnswerText } from './passkey-submit';

// The account setting "Passkey before every payment" in the wallet's settings. The setting lives in wallet-api, per
// account, off by default; this row shows the value wallet-api holds and asks it to change it. Both directions need
// the passkey. A passkey prompt opens only inside the user's click (owner decision E6), so everything asynchronous
// runs before: once the value is read the row lets the package fetch the challenge of a change (`prepareChange()`),
// again shortly before it runs out and again after every change. The switch is offered only while such a change is
// ready, and its click handler calls `change(value)` of it as its first statement. The check itself runs in the
// package before a payment is signed (BitcoinSend, the Spark session); this row decides nothing.

export const PAYMENT_PASSKEY_TITLE = 'Passkey before every payment';
export const PAYMENT_PASSKEY_ON = 'Every payment needs your passkey.';
export const PAYMENT_PASSKEY_OFF = 'Payments are confirmed with the button.';
export const PAYMENT_PASSKEY_LOADING = 'Loading…';
export const PAYMENT_PASSKEY_DECLINED = 'The passkey was not confirmed. The setting is unchanged.';
export const PAYMENT_PASSKEY_LOAD_FAILED = 'The setting could not be loaded.';
export const PAYMENT_PASSKEY_NOT_READY = 'The setting cannot be changed right now.';
// A new challenge is fetched this long before the one at hand runs out.
export const PAYMENT_PASSKEY_REFRESH_BEFORE_MS = 60_000;

// A change of the setting whose challenge is fetched: `change(value)` opens the passkey prompt at once.
export interface PreparedSettingChange {
  expiresAt: number;
  change: (passkeyBeforePayment: boolean) => Promise<boolean>;
}

// What the row needs of the package's PaymentConfirmation.
export interface PaymentConfirmationControl {
  setting: () => Promise<boolean>;
  prepareChange: () => Promise<PreparedSettingChange>;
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
  // The change that is ready for the click, and whether fetching one failed.
  const [prepared, setPrepared] = useState<PreparedSettingChange>();
  const [prepareFailed, setPrepareFailed] = useState(false);
  const [prepareRound, setPrepareRound] = useState(0);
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

  // While the value is known and no change runs, a change is kept ready for the click: fetched now, and again before
  // its challenge runs out. A change uses its challenge up, so the next one is fetched after every change.
  const changeable = state.status === 'ready' || state.status === 'failed';
  useEffect(() => {
    if (!changeable) return;
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setPrepared(undefined);
    setPrepareFailed(false);
    control.prepareChange().then(
      (next) => {
        if (!current) return;
        setPrepared(next);
        const wait = Math.max(1_000, next.expiresAt - Date.now() - PAYMENT_PASSKEY_REFRESH_BEFORE_MS);
        timer = setTimeout(() => setPrepareRound((count) => count + 1), wait);
      },
      () => {
        if (current) setPrepareFailed(true);
      },
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [control, changeable, prepareRound]);

  // Runs in the click on the switch. Its first statement opens the passkey prompt: `change()` of the prepared change
  // has called the browser's passkey request when it returns, with nothing awaited before it. The value on screen
  // changes only with wallet-api's answer.
  function toggle(ready: PreparedSettingChange, value: boolean): void {
    const change = ready.change(!value);
    setPrepared(undefined);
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
  else if (prepareFailed) detail = PAYMENT_PASSKEY_NOT_READY;
  else detail = state.value ? PAYMENT_PASSKEY_ON : PAYMENT_PASSKEY_OFF;
  const failed = state.status === 'failed' || state.status === 'load-failed' || (changeable && prepareFailed);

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
        {state.status === 'load-failed' || (changeable && prepareFailed) ? (
          <button
            type="button"
            className="mt-1 min-h-[44px] text-sm font-semibold text-dfxBlue-800 underline"
            onClick={() =>
              state.status === 'load-failed' ? setRound((count) => count + 1) : setPrepareRound((count) => count + 1)
            }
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
        // Offered only while the value is known, no change runs and a change is ready for the click.
        disabled={!changeable || prepared === undefined}
        data-change-ready={changeable && prepared !== undefined}
        onClick={() => toggle(prepared as PreparedSettingChange, on)}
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
