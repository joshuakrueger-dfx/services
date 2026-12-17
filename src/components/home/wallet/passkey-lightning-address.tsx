import { useEffect, type JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import { useClipboard } from '../../../hooks/clipboard.hook';
import { QrBasic } from '../../payment/qr-code';
import { usePasskeySpark, type SparkLightningAddressView } from './passkey-spark';
import { RECEIVE_TILE, TILE_ICON } from './passkey-transfer';

// The wallet's own Lightning address of the official DFX design (wallet-api docs/lightning-address.md of
// DFXswiss/wallet-api#199, the device side DFXswiss/packages#363). The name is derived from the wallet's Spark
// identity and registered by wallet-api's sync service at the first Spark session; the user chooses nothing. This
// file shows what the device session answers (`lightningAddress` of the Spark scope) and decides nothing: a
// `registered` address is one the session found equal to its own derivation, and no name is ever shown before
// wallet-api registered it. A payment to the address reaches the wallet even while it is offline and is claimed at
// the next session.

export const LIGHTNING_ADDRESS_TITLE = 'Lightning address';
export const LIGHTNING_ADDRESS_TEXTS = {
  loading: 'Loading your Lightning address…',
  pending: 'Your Lightning address is being set up.',
  pendingHint: 'Meanwhile, receive with a Lightning invoice or the Spark address.',
  failed: 'Your Lightning address is not available right now.',
  failedHint: 'Lightning invoices and the Spark address keep working.',
  registeredHint:
    'Anyone can pay this address, also while your wallet is closed. The payment arrives when you next open it.',
};

// The address of the Spark scope, when there is one to show: absent while the switch is off, the session cannot
// answer it, or the device answers `off` (no address domain for this environment, or wallet-api's feature off).
export function useShownLightningAddress(): { state: SparkLightningAddressView; read: () => void } | undefined {
  const spark = usePasskeySpark();
  const address = spark?.status === 'open' ? spark.lightningAddress : undefined;
  return address && address.state.status !== 'off' ? address : undefined;
}

function CopyIcon(): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      className={TILE_ICON}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 9h10v10H9zM5 15V5h10" />
    </svg>
  );
}

function ShareIcon(): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      className={TILE_ICON}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12M8 7l4-4 4 4M5 12v7a1 1 0 001 1h12a1 1 0 001-1v-7" />
    </svg>
  );
}

/**
 * The address on Receive (`place` receive: QR code, Copy and Share) or in the settings (`place` settings: the address
 * with Copy). Asks the session once more when it is shown, so an address registered meanwhile appears.
 */
export default function PasskeyLightningAddress({ place }: { place: 'receive' | 'settings' }): JSX.Element | null {
  const { translate } = useSettingsContext();
  const t = (key: string) => translate('screens/home', key);
  const { copy, isCopying } = useClipboard();
  const shown = useShownLightningAddress();
  const read = shown?.read;
  useEffect(() => {
    read?.();
  }, [read]);
  if (!shown) return null;
  const { state } = shown;
  const share = (navigator as Partial<Pick<Navigator, 'share'>>).share;

  if (state.status === 'loading') {
    return (
      <p role="status" className="text-dfxGray-800" data-testid="passkey-lightning-address-loading">
        {t(LIGHTNING_ADDRESS_TEXTS.loading)}
      </p>
    );
  }
  if (state.status !== 'registered') {
    const pending = state.status === 'pending';
    return (
      <div
        className="grid gap-1 text-sm leading-[1.43] text-dfxBlue-800"
        data-testid={pending ? 'passkey-lightning-address-pending' : 'passkey-lightning-address-failed'}
        data-code={pending ? undefined : (state as { errorCode: string }).errorCode}
      >
        <p role="status" className="text-base font-semibold">
          {t(pending ? LIGHTNING_ADDRESS_TEXTS.pending : LIGHTNING_ADDRESS_TEXTS.failed)}
        </p>
        <p className="text-dfxBlue-400">
          {t(pending ? LIGHTNING_ADDRESS_TEXTS.pendingHint : LIGHTNING_ADDRESS_TEXTS.failedHint)}
        </p>
      </div>
    );
  }

  const { address } = state;
  if (place === 'settings') {
    return (
      <div className="grid gap-2" data-testid="passkey-lightning-address-settings">
        <p className="break-all text-base font-semibold" data-testid="passkey-lightning-address-value">
          {address}
        </p>
        <p className="text-sm text-dfxBlue-400">{t(LIGHTNING_ADDRESS_TEXTS.registeredHint)}</p>
        <button
          type="button"
          aria-label={t(isCopying ? 'Copied' : 'Copy address')}
          onClick={() => copy(address)}
          className={`passkey-receive-tile ${RECEIVE_TILE}`}
        >
          <CopyIcon />
          {t(isCopying ? 'Copied' : 'Copy')}
        </button>
      </div>
    );
  }
  return (
    <div className="grid gap-3" data-testid="passkey-lightning-address-receive">
      <div className="grid justify-items-center gap-3 rounded-[16px] bg-dfxGray-300 p-4">
        <div className="aspect-square w-[200px] max-w-full rounded-[12px] bg-white p-[10px]">
          <QrBasic data={address} frame={false} />
        </div>
        <p
          className="max-w-full break-all text-center text-base font-semibold text-dfxBlue-800"
          data-testid="passkey-lightning-address-value"
        >
          {address}
        </p>
        <p className="text-center text-sm leading-[1.43] text-dfxBlue-400">
          {t(LIGHTNING_ADDRESS_TEXTS.registeredHint)}
        </p>
      </div>
      <div className="passkey-receive-tiles justify-center" data-columns={typeof share === 'function' ? 3 : 2}>
        <button
          type="button"
          aria-label={t(isCopying ? 'Copied' : 'Copy address')}
          onClick={() => copy(address)}
          className={`passkey-receive-tile ${RECEIVE_TILE}`}
        >
          <CopyIcon />
          {t(isCopying ? 'Copied' : 'Copy')}
        </button>
        {typeof share === 'function' ? (
          <button
            type="button"
            onClick={() => void share.call(navigator, { text: address }).catch(() => undefined)}
            className={`passkey-receive-tile ${RECEIVE_TILE}`}
          >
            <ShareIcon />
            {t('Share')}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The group "Lightning address" of the settings, with the heading and card classes of the sheet; nothing while the
 * session states no address (switch off, `off`).
 */
export function PasskeyLightningAddressGroup({ group, card }: { group: string; card: string }): JSX.Element | null {
  const { translate } = useSettingsContext();
  if (!useShownLightningAddress()) return null;
  return (
    <>
      <h3 className={group}>{translate('screens/home', LIGHTNING_ADDRESS_TITLE)}</h3>
      <div className={`${card} px-4 py-3`}>
        <PasskeyLightningAddress place="settings" />
      </div>
    </>
  );
}
