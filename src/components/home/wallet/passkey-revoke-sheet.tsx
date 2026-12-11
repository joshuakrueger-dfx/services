import { useEffect, useRef, type JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import {
  PASSKEY_CARD,
  PASSKEY_DANGER_BUTTON,
  PASSKEY_NOTE,
  PASSKEY_SECONDARY_BUTTON,
  PASSKEY_TINT,
  PasskeyFlowNotice,
  PasskeyIcon,
} from './passkey-login-frame';
import PasskeySheet from './passkey-sheet';

interface PasskeyRevokeSheetProps {
  note?: string;
  acknowledged: boolean;
  busy: boolean;
  returnFocus?: HTMLElement | null;
  onAcknowledged: (value: boolean) => void;
  onRevoke: () => void;
  onClose: () => void;
}

export default function PasskeyRevokeSheet(props: PasskeyRevokeSheetProps): JSX.Element {
  const { translate } = useSettingsContext();
  const noteRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    noteRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [props.note]);
  const t = (key: string) => translate('screens/home', key);

  return (
    <PasskeySheet title={t('Block passkey')} onClose={props.onClose} busy={props.busy} returnFocus={props.returnFocus}>
      {props.note && (
        <div ref={noteRef} className="mb-3 scroll-mt-[84px]">
          <PasskeyFlowNotice tone="danger" body={t(props.note)} />
        </div>
      )}
      <div className="grid justify-items-center gap-3 pb-1 pt-2 text-center">
        <span aria-hidden="true" className={`grid h-14 w-14 place-items-center rounded-full ${PASSKEY_TINT.danger}`}>
          <PasskeyIcon path="M12 3a9 9 0 110 18 9 9 0 010-18zM5.6 5.6l12.8 12.8" className="h-6 w-6" />
        </span>
        <p className="text-base font-medium leading-normal text-dfxBlue-800">
          {t('This passkey will no longer open the wallet. This cannot be undone.')}
        </p>
        <p className={PASSKEY_NOTE}>{t('You confirm one last time with this passkey.')}</p>
      </div>
      <label
        className={`${PASSKEY_CARD} mt-5 flex min-h-[60px] items-start gap-3 px-4 py-3 text-base font-semibold leading-snug`}
      >
        <input
          type="checkbox"
          className="mt-0.5 h-[22px] w-[22px] shrink-0 accent-dfxBlue-800"
          checked={props.acknowledged}
          onChange={(event) => props.onAcknowledged(event.target.checked)}
        />
        {t('I understand that this cannot be undone.')}
      </label>
      <div className="mt-6 grid grid-cols-[1fr_1.4fr] gap-2">
        <button className={PASSKEY_SECONDARY_BUTTON} disabled={props.busy} onClick={props.onClose}>
          {t('Cancel')}
        </button>
        <button disabled={!props.acknowledged || props.busy} className={PASSKEY_DANGER_BUTTON} onClick={props.onRevoke}>
          {t('Block')}
        </button>
      </div>
    </PasskeySheet>
  );
}
