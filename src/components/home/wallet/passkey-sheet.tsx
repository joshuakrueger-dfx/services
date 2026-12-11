import { PropsWithChildren, useEffect, useRef, type JSX } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import { PASSKEY_ICON_BUTTON, PASSKEY_TITLE, PasskeyIcon } from './passkey-login-frame';

// On open the field marked `data-autofocus` takes the cursor, otherwise the dialog itself, unless a child already has
// it. Never with a scroll: the sheet opens where it stands, and focusing must not move the page or the sheet under it.
export function focusSheetUnlessInside(node: HTMLElement | null): void {
  if (node === null || node.contains(document.activeElement)) return;
  (node.querySelector<HTMLElement>('[data-autofocus]') ?? node).focus({ preventScroll: true });
}

export default function PasskeySheet({
  title,
  onClose,
  busy,
  returnFocus,
  children,
}: PropsWithChildren<{
  title: string;
  onClose: () => void;
  busy?: boolean;
  returnFocus?: HTMLElement | null;
}>): JSX.Element {
  const { translate } = useSettingsContext();
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const focusTarget = useRef(returnFocus);
  close.current = onClose;
  useEffect(() => {
    const previous =
      focusTarget.current === undefined ? (document.activeElement as HTMLElement | null) : focusTarget.current;
    focusSheetUnlessInside(dialog.current);
    function keydown(event: KeyboardEvent) {
      if (event.key === 'Escape') close.current();
      if (event.key !== 'Tab' || !dialog.current) return;
      const items = Array.from(
        dialog.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex="0"]',
        ),
      );
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('keydown', keydown);
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  // A bottom sheet on a phone (rounded at the top), a dialog from 640px; both appear at once where they stand. The
  // sheet neither rises nor fades into place: a click or a focus while it still moved scrolled by an amount that
  // depended on the moment, and while a fade runs the browser draws the sheet on a layer of its own, where a text on a
  // half pixel (the title, centred in the 44px header row) lands one pixel off. The title sits at the left, the close
  // button at the right.
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-dfxBlue-800/50 sm:items-center sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="passkey-sheet-title"
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-lg bg-white text-left text-dfxBlue-800 shadow-dfx [font-family:var(--passkey-font)] sm:max-h-[86vh] sm:w-[520px] sm:max-w-[calc(100%-40px)] sm:rounded-lg"
      >
        <div className="sticky top-0 z-10 bg-white px-5 pb-3 pt-4 sm:pt-5">
          <div className="flex items-center gap-3">
            <h2 id="passkey-sheet-title" className={`${PASSKEY_TITLE} min-w-0 flex-1`}>
              {title}
            </h2>
            <button
              className={`${PASSKEY_ICON_BUTTON} -mr-2.5`}
              aria-label={translate('screens/home', 'Close')}
              disabled={busy}
              onClick={onClose}
            >
              <PasskeyIcon path="M6 6l12 12M18 6L6 18" className="h-6 w-6" />
            </button>
          </div>
        </div>
        <div className="px-5 pb-8 pt-1">{children}</div>
      </div>
    </div>
  );
}
