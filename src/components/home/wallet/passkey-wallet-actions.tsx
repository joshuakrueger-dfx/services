import { useEffect, useRef, type JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import { PASSKEY_PRIMARY_BUTTON, PASSKEY_SECONDARY_BUTTON, PasskeyIcon } from './passkey-login-frame';

// Each action opens its page (/wallet/receive, /wallet/send). Address routes stay reachable on their own.
export type WalletAction = 'Receive' | 'Send';

interface PasskeyWalletActionsProps {
  busy?: boolean;
  // The action whose page the user just came back from; it takes the focus again.
  focused?: WalletAction;
  onAction: (action: WalletAction) => void;
}

const actions: WalletAction[] = ['Receive', 'Send'];
const icons: Record<WalletAction, string> = {
  Receive: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM6 6h1M17 6h1M6 17h1',
  Send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z',
};
// Send is the one filled button of the wallet; Receive sits beside it as the quieter pill.
const styles: Record<WalletAction, string> = {
  Receive: PASSKEY_SECONDARY_BUTTON,
  Send: PASSKEY_PRIMARY_BUTTON,
};

export default function PasskeyWalletActions({ busy, focused, onAction }: PasskeyWalletActionsProps): JSX.Element {
  const { translate } = useSettingsContext();
  const buttons = useRef<Partial<Record<WalletAction, HTMLButtonElement | null>>>({});

  useEffect(() => {
    // Both buttons are mounted when this runs.
    if (focused) (buttons.current[focused] as HTMLButtonElement).focus();
  }, []);

  return (
    <nav aria-label={translate('screens/home', 'Actions')} className="mt-6 grid grid-cols-2 gap-2">
      {actions.map((action) => (
        <button
          key={action}
          ref={(element) => {
            buttons.current[action] = element;
          }}
          disabled={busy}
          className={styles[action]}
          onClick={() => onAction(action)}
        >
          <PasskeyIcon path={icons[action]} className="h-5 w-5" />
          <span>{translate('screens/home', action)}</span>
        </button>
      ))}
    </nav>
  );
}
