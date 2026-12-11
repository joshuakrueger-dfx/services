import type { JSX, ReactNode } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import {
  PASSKEY_BADGE,
  PASSKEY_CARD,
  PASSKEY_SEGMENTS,
  PASSKEY_TINT,
  passkeySegment,
  PASSKEY_ROW,
  PASSKEY_ROW_BODY,
  PASSKEY_ROW_HOVER,
  PASSKEY_ROW_SUB,
  PASSKEY_ROW_TITLE,
  PASSKEY_SECONDARY_BUTTON,
  PASSKEY_SECTION_LABEL,
  PasskeyChevron,
  PasskeyDisc,
  PasskeyIcon,
} from './passkey-login-frame';
import { WALLET_CURRENCIES, type WalletCurrency } from './passkey-price';
import PasskeySheet from './passkey-sheet';

interface PasskeySettingsSheetProps {
  busy: boolean;
  currency: WalletCurrency;
  onCurrencyChange: (currency: WalletCurrency) => void;
  note?: string;
  noteKind?: 'message' | 'refresh' | 'status' | 'diagnostics';
  onWords: () => void;
  // Only while the switch walletExit is on: opens "Open your wallet outside DFX" (M-04).
  onExit?: () => void;
  // Further wallets (switch walletManagement); without it the row is not shown.
  onWallets?: () => void;
  // Only for a password wallet (a passkey without PRF): opens the password change.
  onPassword?: () => void;
  onRefresh: () => void;
  onStatus: () => void;
  onDiagnostics: () => void;
  onAnotherPasskey: () => void;
  // DFX Ultra; without it (switch `ultra` off) the entry is not shown.
  onUltra?: () => void;
  onRevoke: () => void;
  onCancel: () => void;
  onClose: () => void;
}

const icons = {
  key: 'M8 11a4 4 0 100 8 4 4 0 000-8zM11 12l8-8M16 7l2 2M14 9l2 2',
  words: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3',
  exit: 'M14 4h6v6M20 4l-9 9M10 5H5v14h14v-5',
  wallets: 'M3 7h18v12H3zM3 7l3-3h12l3 3M16 13h2',
  refresh: 'M20 12a8 8 0 11-2.3-5.6M20 4v4h-4',
  status: 'M12 3a9 9 0 110 18 9 9 0 010-18zM12 8h.01M11 12h1v4h1',
  diagnostic: 'M4 12h3l2-6 4 12 2-6h5',
  another: 'M16 17l5-5-5-5M21 12H9M12 21H5a2 2 0 01-2-2V5a2 2 0 012-2h7',
  revoke: 'M12 3a9 9 0 110 18 9 9 0 010-18zM5.6 5.6l12.8 12.8',
  ultra: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6zM9 12l2 2 4-4',
};

const SECTION = `${PASSKEY_SECTION_LABEL} mb-2 mt-6`;
const RESULT = 'mt-1 block text-sm font-semibold leading-snug text-dfxGreen-300';

// One row of a settings card: its disc, its name (and a line under it), a chevron.
function SettingsRow({
  icon,
  label,
  ariaLabel,
  danger = false,
  disabled,
  onClick,
  children,
}: {
  icon: string;
  label: string;
  ariaLabel?: string;
  danger?: boolean;
  disabled: boolean;
  onClick: () => void;
  children?: ReactNode;
}): JSX.Element {
  return (
    <button
      className={`${PASSKEY_ROW} ${PASSKEY_ROW_HOVER}${danger ? ' text-dfxRedBlue-400' : ''}`}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
    >
      <PasskeyDisc tone={danger ? 'danger' : 'neutral'}>
        <PasskeyIcon path={icon} />
      </PasskeyDisc>
      <span className={PASSKEY_ROW_BODY}>
        <span className="min-w-0 flex-1">
          <span className={PASSKEY_ROW_TITLE}>{label}</span>
          {children}
        </span>
        <PasskeyChevron />
      </span>
    </button>
  );
}

const segment = passkeySegment;
const TRACK = PASSKEY_SEGMENTS;

export default function PasskeySettingsSheet(props: PasskeySettingsSheetProps): JSX.Element {
  const { translate, availableLanguages, language, changeLanguage } = useSettingsContext();
  const t = (key: string) => translate('screens/home', key);
  const refreshResult = props.noteKind === 'refresh';
  const diagnosticsResult = props.noteKind === 'diagnostics';
  const statusResult = props.noteKind === 'status';
  return (
    <PasskeySheet title={t('Settings')} onClose={props.onClose} busy={props.busy}>
      <div className={`${PASSKEY_CARD} flex min-h-[60px] items-center gap-3 px-4 py-3`}>
        <PasskeyDisc>
          <PasskeyIcon path={icons.key} />
        </PasskeyDisc>
        <div className="min-w-0 flex-1">
          <b className={PASSKEY_ROW_TITLE}>{t('Passkey on this device')}</b>
          <span className={`${PASSKEY_BADGE} ${PASSKEY_TINT.success} mt-1`}>
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-dfxGreen-150" />
            {t('Unlocked')}
          </span>
        </div>
      </div>
      {props.note && !refreshResult && !diagnosticsResult && !statusResult && (
        <p role="alert" className="mt-4 break-all px-1 text-sm font-semibold text-dfxRedBlue-400">
          {t(props.note)}
        </p>
      )}
      <h3 className={SECTION}>{t('Display')}</h3>
      <div className={`${PASSKEY_CARD} grid gap-2 px-4 pb-4 pt-3`}>
        <p id="passkey-settings-currency" className={PASSKEY_ROW_TITLE}>
          {t('Currency')}
        </p>
        <div role="group" aria-labelledby="passkey-settings-currency" className={TRACK}>
          {WALLET_CURRENCIES.map((symbol) => (
            <button
              key={symbol}
              aria-pressed={props.currency === symbol}
              className={segment(props.currency === symbol)}
              onClick={() => props.onCurrencyChange(symbol)}
            >
              {symbol}
            </button>
          ))}
        </div>
        <p id="passkey-settings-language" className={`${PASSKEY_ROW_TITLE} mt-2`}>
          {t('Language')}
        </p>
        <div role="group" aria-labelledby="passkey-settings-language" className={TRACK}>
          {availableLanguages.map((item) => (
            <button
              key={item.id}
              lang={item.symbol.toLowerCase()}
              aria-pressed={language?.id === item.id}
              className={segment(language?.id === item.id)}
              onClick={() => changeLanguage(item)}
            >
              {item.foreignName || item.name}
            </button>
          ))}
        </div>
      </div>
      {props.onWallets && (
        <>
          <h3 className={SECTION}>{t('Wallets')}</h3>
          <div className={PASSKEY_CARD}>
            <SettingsRow
              icon={icons.wallets}
              label={t('Manage wallets')}
              disabled={props.busy}
              onClick={props.onWallets}
            >
              <small className={PASSKEY_ROW_SUB}>{t('Add addresses, extended public keys and private keys')}</small>
            </SettingsRow>
          </div>
        </>
      )}
      <h3 className={SECTION}>{t('Security')}</h3>
      <div className={PASSKEY_CARD}>
        <SettingsRow
          icon={icons.words}
          label={t('Export recovery phrase')}
          disabled={props.busy}
          onClick={props.onWords}
        />
        {props.onExit && (
          <SettingsRow
            icon={icons.exit}
            label={t('Open your wallet outside DFX')}
            disabled={props.busy}
            onClick={props.onExit}
          >
            <small className={PASSKEY_ROW_SUB}>{t('Standard wallets and watch-only')}</small>
          </SettingsRow>
        )}
        {props.onPassword && (
          <SettingsRow icon={icons.key} label={t('Change password')} disabled={props.busy} onClick={props.onPassword} />
        )}
        {props.onUltra && (
          <SettingsRow
            icon={icons.ultra}
            label={t('DFX Ultra')}
            ariaLabel={t('DFX Ultra')}
            disabled={props.busy}
            onClick={props.onUltra}
          >
            <small className={PASSKEY_ROW_SUB}>{t('High-security wallet with 2 of 3 keys')}</small>
          </SettingsRow>
        )}
      </div>
      <h3 className={SECTION}>{t('Help')}</h3>
      <div className={PASSKEY_CARD}>
        <SettingsRow
          icon={icons.refresh}
          label={t('Reload data')}
          ariaLabel={t('Reload data')}
          disabled={props.busy}
          onClick={props.onRefresh}
        >
          {refreshResult && (
            <small role="status" className={RESULT}>
              {props.note}
            </small>
          )}
        </SettingsRow>
        <SettingsRow
          icon={icons.status}
          label={t('Check passkey status')}
          ariaLabel={t('Check passkey status')}
          disabled={props.busy}
          onClick={props.onStatus}
        >
          {statusResult && (
            <small role="status" className={RESULT}>
              {props.note}
            </small>
          )}
        </SettingsRow>
        <SettingsRow
          icon={icons.diagnostic}
          label={t('Record a diagnostic')}
          ariaLabel={t('Record a diagnostic')}
          disabled={props.busy}
          onClick={props.onDiagnostics}
        >
          {diagnosticsResult && (
            <small role="status" className={RESULT}>
              {t('Diagnostic recorded.')}
            </small>
          )}
        </SettingsRow>
        <SettingsRow
          icon={icons.another}
          label={t('Use another passkey')}
          ariaLabel={t('Use another passkey')}
          disabled={props.busy}
          onClick={props.onAnotherPasskey}
        >
          <small className={PASSKEY_ROW_SUB}>{t('You will sign in again')}</small>
        </SettingsRow>
      </div>
      <h3 className={SECTION}>{t('Danger zone')}</h3>
      <div className={PASSKEY_CARD}>
        <SettingsRow
          icon={icons.revoke}
          label={t('Block passkey')}
          danger
          disabled={props.busy}
          onClick={props.onRevoke}
        />
      </div>
      <button className={`${PASSKEY_SECONDARY_BUTTON} mt-6`} disabled={props.busy} onClick={props.onCancel}>
        {t('Close')}
      </button>
    </PasskeySheet>
  );
}
