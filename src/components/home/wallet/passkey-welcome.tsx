import { useEffect, useRef, useState, type JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import {
  PASSKEY_FIELD,
  PASSKEY_FIELD_ERROR,
  PASSKEY_FIELD_FRAME,
  PASSKEY_FIELD_HINT,
  PASSKEY_FIELD_MESSAGE,
  PASSKEY_HEADLINE as HEADLINE,
  PASSKEY_LEAD,
  PASSKEY_NOTE,
  PASSKEY_SECTION_LABEL,
  PasskeyBadges,
  PasskeyFlowButton,
  PasskeyFlowFrame,
  PasskeyMiniCard,
} from './passkey-login-frame';
import { normalizePasskeyWalletName, PASSKEY_WALLET_NAME_MAX, passkeyWalletNameError } from './passkey-wallet-name';

export const PASSKEY_WELCOME_HEADING = 'Welcome to your DFX wallet';
export const PASSKEY_WELCOME_INTRO = 'We are now creating your new DFX wallet, secured with a passkey.';
export const PASSKEY_WELCOME_WHAT = 'A passkey is a digital key that replaces passwords.';
export const PASSKEY_WELCOME_SECURE = 'You log in to your wallet only with this passkey. DFX never sees your keys.';
export const PASSKEY_WALLET_NAME_LABEL = 'Wallet name';
export const PASSKEY_WALLET_NAME_HINT = '1 to {{max}} characters.';
export const PASSKEY_CREATE_WALLET = 'Create wallet';
export const PASSKEY_CREATING_HEADING = 'Creating your wallet';
export const PASSKEY_CREATING_STATUS =
  'Your browser now asks you to save the passkey. Confirm it with your fingerprint, face or device PIN.';

interface PasskeyWelcomeProps {
  name: string;
  onNameChange: (name: string) => void;
  // Called inside the click (or Enter key) that the user made, so the passkey ceremony keeps its activation.
  onCreate: (name: string) => void;
  onBack: () => void;
  // Translation key of a rejection of this name by the wallet package; the parent clears it on a name change.
  nameError?: string;
}

export default function PasskeyWelcome({
  name,
  onNameChange,
  onCreate,
  onBack,
  nameError,
}: PasskeyWelcomeProps): JSX.Element {
  const { translate } = useSettingsContext();
  const t = (key: string, values?: Record<string, string>) => translate('screens/home', key, values);
  const [touched, setTouched] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const error = passkeyWalletNameError(name) ?? nameError;
  const shownError = touched || nameError !== undefined ? error : undefined;
  const showError = shownError !== undefined;
  const describedBy = showError ? 'passkey-wallet-name-hint passkey-wallet-name-error' : 'passkey-wallet-name-hint';
  const max = String(PASSKEY_WALLET_NAME_MAX);
  const preview = normalizePasskeyWalletName(name);

  // The screen replaces the account choice; focus moves to its heading so a screen reader announces it.
  // After the wallet package rejected the name, focus goes to the field that shows why.
  useEffect(() => {
    if (nameError !== undefined) (inputRef.current as HTMLInputElement).focus();
    else (headingRef.current as HTMLHeadingElement).focus();
  }, []);

  function submit(): void {
    if (error !== undefined) {
      setTouched(true);
      (inputRef.current as HTMLInputElement).focus();
      return;
    }
    onCreate(normalizePasskeyWalletName(name));
  }

  return (
    <PasskeyFlowFrame
      variant="signup"
      actions={
        <>
          <PasskeyFlowButton tone="primary" icon label={t(PASSKEY_CREATE_WALLET)} onClick={submit} />
          <PasskeyFlowButton tone="secondary" label={t('Back')} onClick={onBack} />
        </>
      }
    >
      <PasskeyMiniCard testId="passkey-welcome-card" idPrefix="dfxwelcome" walletLabel={t('Wallet')} name={preview} />

      <h2 ref={headingRef} tabIndex={-1} className={`${HEADLINE} focus-visible:outline focus-visible:outline-2`}>
        {t(PASSKEY_WELCOME_HEADING)}
      </h2>
      <p className={PASSKEY_LEAD}>
        <span>{t(PASSKEY_WELCOME_INTRO)}</span> <span>{t(PASSKEY_WELCOME_WHAT)}</span>{' '}
        <span>{t(PASSKEY_WELCOME_SECURE)}</span>
      </p>
      <PasskeyBadges />

      <div className="mt-3 grid gap-2 text-left">
        <label htmlFor="passkey-wallet-name" className={PASSKEY_SECTION_LABEL}>
          {t(PASSKEY_WALLET_NAME_LABEL)}
        </label>
        <input
          ref={inputRef}
          id="passkey-wallet-name"
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={name}
          aria-invalid={showError}
          aria-describedby={describedBy}
          onChange={(event) => {
            setTouched(true);
            onNameChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
          }}
          className={`${PASSKEY_FIELD} ${showError ? PASSKEY_FIELD_ERROR : PASSKEY_FIELD_FRAME}`}
        />
        <p id="passkey-wallet-name-hint" className={PASSKEY_FIELD_HINT}>
          {t(PASSKEY_WALLET_NAME_HINT, { max })}
        </p>
        {shownError !== undefined ? (
          <p id="passkey-wallet-name-error" role="alert" className={PASSKEY_FIELD_MESSAGE}>
            {t(shownError, { max })}
          </p>
        ) : null}
      </div>
    </PasskeyFlowFrame>
  );
}

export function PasskeyCreating({ name, onCancel }: { name: string; onCancel: () => void }): JSX.Element {
  const { translate } = useSettingsContext();
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The screen replaces the step under it; focus moves to the heading so a screen reader announces it.
  useEffect(() => {
    (headingRef.current as HTMLHeadingElement).focus();
  }, []);

  return (
    <PasskeyFlowFrame
      variant="signup"
      actions={<PasskeyFlowButton tone="secondary" label={translate('general/actions', 'Cancel')} onClick={onCancel} />}
    >
      <PasskeyMiniCard
        testId="passkey-creating-card"
        idPrefix="dfxcreating"
        walletLabel={translate('screens/home', 'Wallet')}
        name={name}
      />
      <h2 ref={headingRef} tabIndex={-1} className={`${HEADLINE} focus-visible:outline focus-visible:outline-2`}>
        {translate('screens/home', PASSKEY_CREATING_HEADING)}
      </h2>
      <div className="grid w-full justify-items-center gap-5 pt-4 text-center">
        <picture className="block h-14 w-14" data-testid="passkey-dfx-spinner">
          <source media="(prefers-reduced-motion: reduce)" srcSet="/images/passkey-loader-still.svg" />
          <img className="h-14 w-14" src="/images/passkey-loader.svg" alt="" />
        </picture>
        <p role="status" className={`${PASSKEY_NOTE} text-center`}>
          {translate('screens/home', PASSKEY_CREATING_STATUS)}
        </p>
      </div>
    </PasskeyFlowFrame>
  );
}
