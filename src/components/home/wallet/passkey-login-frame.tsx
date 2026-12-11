import type { JSX, ReactNode } from 'react';
import { useSettingsContext } from '../../../contexts/settings.context';
import PasskeyDfxLogo from './passkey-dfx-logo';

// The one set of building blocks of every passkey wallet screen; no screen styles its own buttons, back button,
// cards, rows, facts, fields, tiles or segments, and every sheet is PasskeySheet. Only the camera view and the
// QR page of Send and Receive keep their own layout (wallet-transfer.css), because no other screen has one.
// Everything comes from the app's Tailwind theme (tailwind.config.js): its colours, its type
// scale (xs 12, sm 14, base 16, lg 20, xl 24, 2xl 28, 5xl 40), its radii (rounded 10px, md 12px, lg 15px, full),
// its shadow `shadow-dfx` and the spacing scale. The buttons take the shape and colours of the app's StyledButton
// (@dfx.swiss/react-components): rounded 10px, bold 16px, primary-blue with dfxBlue-600 on hover, the light
// button on dfxGray-400 with dfxGray-500 on hover. They stay buttons of their own because StyledButton removes
// the focus ring (focus:outline-none) and its default red fill keeps white text below 4.5:1; here every button
// shows a focus outline and every enabled label keeps 4.5:1: navy on white 15.6:1, dfxGray-800 only on white
// (4.8:1), dfxBlue-400 on the grey tints and hovers (dfxGray-300 9.4:1, dfxGray-400 8.6:1).

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dfxBlue-800';
const BUTTON = `inline-flex min-h-[52px] w-full items-center justify-center gap-2 hyphens-auto break-words rounded px-7 py-2.5 text-center text-base font-bold leading-tight ${FOCUS} disabled:cursor-not-allowed disabled:bg-dfxGray-400 disabled:text-dfxGray-800`;

export const PASSKEY_PRIMARY_BUTTON = `${BUTTON} bg-primary-blue text-white hover:bg-dfxBlue-600`;
export const PASSKEY_SECONDARY_BUTTON = `${BUTTON} bg-dfxGray-400 text-primary-blue hover:bg-dfxGray-500`;
// The one destructive colour of the wallet is dfxRedBlue-400 (white on it 5.5:1): the danger button keeps it on hover
// and shows the hover with the app's shadow, so a button under the pointer is no second, darker red. The danger rows
// and the danger tint use the same colour.
export const PASSKEY_DANGER_BUTTON = `${BUTTON} bg-dfxRedBlue-400 text-white hover:shadow-dfx`;
// The small button (Show more, Try again beside a message): StyledButton's SMALL size.
export const PASSKEY_SMALL_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-dfxGray-400 px-4 text-sm font-semibold text-primary-blue hover:bg-dfxGray-500 ${FOCUS} disabled:cursor-not-allowed disabled:text-dfxGray-800`;
// A quiet action written in navy, without a fill (Back, Change, Send everything).
export const PASSKEY_TEXT_BUTTON = `inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold text-dfxBlue-800 hover:bg-dfxGray-300 ${FOCUS}`;
// A round 44px icon button (close, copy).
export const PASSKEY_ICON_BUTTON = `grid h-11 w-11 shrink-0 place-items-center rounded-full text-dfxBlue-800 hover:bg-dfxGray-300 ${FOCUS} disabled:cursor-not-allowed disabled:text-dfxGray-700`;
// An action tile: an icon over a short label (Copy, Share, Bank purchase; Paste, Enter, Scan, To bank).
export const PASSKEY_TILE = `grid min-h-[72px] min-w-0 shrink-0 content-start justify-items-center gap-1 rounded-lg border border-dfxGray-500 bg-white px-1 pb-2 pt-[14px] text-center text-sm font-semibold leading-tight text-dfxBlue-800 break-words [hyphens:auto] ${FOCUS} disabled:cursor-not-allowed disabled:opacity-50`;
// The frame of the large amount field of Send and of the note that replaces it.
export const PASSKEY_AMOUNT_FIELD = 'rounded-lg border border-dfxGray-500 bg-white';

// A text field: the passkey fields' 52px height and the app's grey frame; a text area the same box, three lines high.
// Every field writes in the app's sans at regular weight, also an address: a field inherits its font from its label,
// so it sets the weight itself.
const FIELD_BOX = `w-full rounded-md border bg-white px-4 text-base font-normal leading-normal text-dfxBlue-800 ${FOCUS}`;
export const PASSKEY_FIELD = `h-[52px] ${FIELD_BOX}`;
export const PASSKEY_TEXT_AREA = `min-h-[96px] py-3 ${FIELD_BOX}`;
export const PASSKEY_FIELD_FRAME = 'border-dfxGray-500 focus-visible:border-dfxBlue-800';
export const PASSKEY_FIELD_ERROR = 'border-dfxRedBlue-400';
export const PASSKEY_FIELD_HINT = 'px-1 text-sm leading-snug text-dfxGray-800';
export const PASSKEY_FIELD_MESSAGE = 'px-1 text-sm font-semibold leading-snug text-dfxRedBlue-400';

// A card of rows: white, rounded lg, the app's shadow-dfx and a dfxGray-400 frame so it stands out on white.
export const PASSKEY_CARD = 'overflow-hidden rounded-lg border border-dfxGray-400 bg-white shadow-dfx';
// The label above a card or a field (the margin below it is the caller's).
export const PASSKEY_SECTION_LABEL = 'px-1 text-sm font-semibold leading-snug text-dfxGray-800';
// A screen or sheet title.
export const PASSKEY_TITLE = 'text-lg font-bold leading-tight text-dfxBlue-800';
// The headline of a start screen.
export const PASSKEY_HEADLINE = 'text-center text-2xl font-bold leading-tight text-dfxBlue-800';
// The text under a headline.
export const PASSKEY_LEAD = 'text-center text-base leading-normal text-dfxGray-800';
// A small line of text (a status, a hint under a step) on white.
export const PASSKEY_NOTE = 'text-sm leading-snug text-dfxGray-800';
// The same line on a grey tint, where dfxGray-800 would stay below 4.5:1.
export const PASSKEY_NOTE_ON_TINT = 'text-sm leading-snug text-dfxBlue-400';
// A segmented control: a grey track, the chosen option on a white thumb with the app's shadow.
export const PASSKEY_SEGMENTS_TRACK = 'gap-1 rounded-lg bg-dfxGray-300 p-1';
export const PASSKEY_SEGMENTS = `flex flex-wrap ${PASSKEY_SEGMENTS_TRACK}`;
export function passkeySegment(selected: boolean): string {
  return `min-h-11 min-w-0 flex-1 rounded-md px-2 text-sm font-semibold leading-snug focus-visible:outline focus-visible:outline-2 focus-visible:outline-dfxBlue-800 ${
    selected ? 'bg-white text-dfxBlue-800 shadow-dfx' : 'text-dfxBlue-400 hover:bg-dfxGray-400'
  }`;
}
// A row of a card: the disc at 16px from the edge, then the body, whose line runs under the texts from the
// second row on. A button row tints on hover and while pressed; its disc then turns white (PasskeyDisc), because the
// disc has the tint's grey and would vanish in it. The first row of a card has no line.
export const PASSKEY_ROW = `flex w-full min-w-0 items-center gap-3 pl-4 text-left [&:first-child>span:last-child]:border-t-0 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-dfxBlue-800`;
export const PASSKEY_ROW_HOVER =
  'group/row hover:bg-dfxGray-300 active:bg-dfxGray-300 disabled:cursor-not-allowed disabled:text-dfxGray-800';
export const PASSKEY_ROW_BODY =
  'flex min-h-[60px] min-w-0 flex-1 items-center gap-2 self-stretch border-t border-dfxGray-400 py-2 pr-3';
export const PASSKEY_ROW_TITLE = 'block break-words text-base font-semibold leading-snug [hyphens:auto]';
// The line under a row's title; a row tints on hover, so it takes the tint's text colour.
export const PASSKEY_ROW_SUB = 'mt-0.5 block text-sm leading-snug text-dfxBlue-400';
// The rows of a list of facts (label left, value right) inside a card.
export const PASSKEY_FACT =
  'mx-4 flex min-h-11 items-center justify-between gap-3 border-t border-dfxGray-400 py-2 first:border-t-0';
export const PASSKEY_FACT_LABEL = 'text-sm text-dfxGray-800';
// The value's colour is the caller's: navy, or the tint of a state.
export const PASSKEY_FACT_VALUE = 'min-w-0 text-right text-sm font-semibold';
// A badge: a short label on a tint (the badges of a start screen, a state such as Unlocked).
export const PASSKEY_BADGE =
  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold leading-snug';
// A title with a badge beside it: a badge that does not fit wraps under the title and starts flush left.
export const PASSKEY_TITLE_LINE = 'flex flex-wrap items-center gap-2';
// The tints of a state: pending (dfxYellow-700 on its tint 4.6:1), failed, done.
export const PASSKEY_TINT = {
  neutral: 'bg-dfxGray-300 text-dfxBlue-800',
  warning: 'bg-dfxYellow-500/10 text-dfxYellow-700',
  danger: 'bg-dfxRedBlue-400/10 text-dfxRedBlue-400',
  success: 'bg-dfxGreen-100/10 text-dfxGreen-300',
};

// The icons more than one screen shows: a key, the recovery words, the wallets, a shield (the passkey), an eye (watch
// only), a pin (addresses), the clipboard (Paste), a QR code (Scan) and the barred circle of a removal.
export const PASSKEY_KEY_ICON = 'M8 11a4 4 0 100 8 4 4 0 000-8zM11 12l8-8M16 7l2 2M14 9l2 2';
export const PASSKEY_WORDS_ICON = 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h3';
export const PASSKEY_WALLETS_ICON = 'M3 7h18v12H3zM3 7l3-3h12l3 3M16 13h2';
export const PASSKEY_SHIELD_ICON = 'M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z';
export const PASSKEY_EYE_ICON = 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6z';
export const PASSKEY_PIN_ICON =
  'M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 7.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5z';
export const PASSKEY_PASTE_ICON = 'M9 4h6v3H9zM7 5H5v15h14V5h-2';
export const PASSKEY_QR_ICON = 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2h-2z';
export const PASSKEY_REMOVE_ICON = 'M12 3a9 9 0 110 18 9 9 0 010-18zM5.6 5.6l12.8 12.8';

// An outline icon (24px grid, 1.75 stroke).
export function PasskeyIcon({ path, className = 'h-5 w-5' }: { path: string; className?: string }): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

// Back on every passkey page: a round 44px button on the grey tint, a chevron to the left, named by `label`.
export function PasskeyBackButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-dfxGray-300 text-dfxBlue-800 hover:bg-dfxGray-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dfxBlue-800 disabled:cursor-not-allowed disabled:text-dfxGray-700"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <PasskeyIcon path="M15 6l-6 6 6 6" />
    </button>
  );
}

// In a row that tints on hover or press (PASSKEY_ROW_HOVER), whatever sits on a tint of its own inside the row (its
// disc, a badge) turns white meanwhile, so it stays visible on the row's tint whatever its own tone. A named group:
// other groups of the wallet (the Send stage) must not whiten anything.
export const PASSKEY_ON_ROW_TINT = 'group-hover/row:bg-white group-active/row:bg-white';
const DISC_ON_TINT = PASSKEY_ON_ROW_TINT;

// The 40px disc that leads a row.
export function PasskeyDisc({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: keyof typeof PASSKEY_TINT;
}): JSX.Element {
  return (
    <span
      aria-hidden="true"
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${PASSKEY_TINT[tone]} ${DISC_ON_TINT}`}
    >
      {children}
    </span>
  );
}

// A row of a card that opens something: its disc, its title (with a line under it, when there is one) and a chevron.
// The rows of the settings, of the wallet list and of the kinds of a new wallet.
export function PasskeyActionRow({
  icon,
  label,
  ariaLabel,
  danger = false,
  disabled,
  onClick,
  children,
}: {
  icon: string;
  label: ReactNode;
  ariaLabel?: string;
  danger?: boolean;
  disabled?: boolean;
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

export function PasskeyChevron(): JSX.Element {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className="h-[18px] w-[18px] shrink-0 text-dfxGray-700"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

const BADGE_ICONS = {
  'Self-custody': 'M7 11V8a5 5 0 0110 0v3M6 11h12v9H6zM12 15v2',
  'Secured by passkey': PASSKEY_SHIELD_ICON,
  'Swiss company': 'M12 3a9 9 0 110 18 9 9 0 010-18zM12 8v8M8 12h8',
} as const;
export const PASSKEY_BADGES = Object.keys(BADGE_ICONS) as (keyof typeof BADGE_ICONS)[];

// The short promises under the title of the start screens, side by side, wrapping on a narrow phone. The
// icon takes the DFX red as a fill colour (no text in it), the label stays navy.
export function PasskeyBadges(): JSX.Element {
  const { translate } = useSettingsContext();
  return (
    <ul data-testid="passkey-badges" className="flex flex-wrap justify-center gap-2">
      {PASSKEY_BADGES.map((badge) => (
        <li key={badge} className={`${PASSKEY_BADGE} ${PASSKEY_TINT.neutral}`}>
          <span className="text-dfxRed-100">
            <PasskeyIcon path={BADGE_ICONS[badge]} className="h-4 w-4" />
          </span>
          {translate('screens/home', badge)}
        </li>
      ))}
    </ul>
  );
}

// Outside the sign-in card (the layout without the standalone design) the host layout adds 20px and a
// 56px bar. Pulling the column back by that padding keeps the 20px gutters. Below 640px the column is
// only as tall as its content, and the buttons sit 24px under that content. From 640px the column stays
// content-sized, 560px at most, with the desktop spacing.
// Inside the sign-in card of the standalone design the card already frames the column: no pull-back and
// no own gutters there ([.dfx-wallet-auth-content_&] variants; Tailwind needs them written out), so the
// column stays centred in the card.
const SHELL =
  '-mt-5 flex w-[calc(100%+2.5rem)] flex-col text-dfxBlue-800 sm:-mb-5 sm:h-auto sm:min-h-0 sm:flex-none [.dfx-wallet-auth-content_&]:mt-0 [.dfx-wallet-auth-content_&]:w-full sm:[.dfx-wallet-auth-content_&]:mb-0';
const COLUMN =
  'mx-auto flex w-full min-w-0 max-w-[560px] flex-col [font-family:var(--passkey-font)] [will-change:opacity] sm:flex-none';
const BOTTOM = 'grid w-full gap-2 px-5 pt-6 [.dfx-wallet-auth-content_&]:px-0';
const GROW = {
  start: 'grid content-start justify-items-stretch gap-4 px-5 pt-4 sm:flex-none [.dfx-wallet-auth-content_&]:px-0',
  signup: 'grid content-start gap-4 px-5 pt-4 sm:flex-none [.dfx-wallet-auth-content_&]:px-0',
  preparing:
    'grid content-start justify-items-center gap-4 px-5 pt-8 sm:flex-none sm:content-start [.dfx-wallet-auth-content_&]:px-0',
};

// Fingerprint outline icon "finger-print" from Heroicons (https://heroicons.com), MIT License, Copyright (c) Tailwind Labs, Inc.
export function PasskeyGlyph({ className, strokeWidth }: { className: string; strokeWidth: number }): JSX.Element {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7.864 4.243A7.5 7.5 0 0 1 19.5 10.5c0 2.92-.556 5.709-1.568 8.268M5.742 6.364A7.465 7.465 0 0 0 4.5 10.5a7.464 7.464 0 0 1-1.15 3.993m1.989 3.559A11.209 11.209 0 0 0 8.25 10.5a3.75 3.75 0 1 1 7.5 0c0 .527-.021 1.049-.064 1.565M12 10.5a14.94 14.94 0 0 1-3.6 9.75m6.633-4.596a18.666 18.666 0 0 1-2.485 5.33" />
    </svg>
  );
}

// The DFX wallet card: navy over the DFX mountains, the face of the wallet head and of the start screens.
export const PASSKEY_CARD_BACKGROUND = {
  backgroundImage: 'linear-gradient(180deg, rgba(17,57,98,.92), rgba(7,36,64,.96)), url(/images/berge.jpg)',
  backgroundPosition: 'center',
  backgroundSize: 'cover',
};
export const PASSKEY_CARD_FACE = 'overflow-hidden rounded-lg text-white shadow-dfx';
export const PASSKEY_CARD_FACE_STYLE = { background: `${PASSKEY_CARD_BACKGROUND.backgroundImage} center / cover` };
// A button on the card face: the app's PALE_WHITE button (white text on white at 10 %, a white frame at 20 %).
export const PASSKEY_ON_CARD = `border border-white/20 bg-white/10 text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white`;

// The parts of a chart on the card face (the balance chart and the portfolio chart): its header line, a box of the
// chart's height for loading, a message and the drawing, and a note under it. White on the navy card.
export const PASSKEY_CHART_HEADER = 'flex h-6 items-center justify-between gap-3 text-sm leading-snug';
export const PASSKEY_CHART_LABEL = 'truncate text-white/80';
export const PASSKEY_CHART_MESSAGE = 'grid place-items-center rounded-md bg-white/10 text-sm text-white/80';
export const PASSKEY_CHART_SKELETON = 'animate-pulse rounded-md bg-white/10';
export const PASSKEY_CHART_NOTE = 'text-sm leading-snug text-white/80';

// The period of a chart on the card face: the segment control of the screens, drawn white on navy.
export function PasskeyCardSegments<T extends string>({
  label,
  options,
  selected,
  optionLabel,
  onChange,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  optionLabel: (option: T) => string;
  onChange: (option: T) => void;
}): JSX.Element {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-white/10 p-1">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === selected}
          className={`min-h-11 min-w-0 rounded-md px-2 text-sm font-semibold leading-snug focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
            option === selected ? 'bg-white text-dfxBlue-800 shadow-dfx' : 'text-white/80 hover:bg-white/10'
          }`}
          onClick={() => onChange(option)}
        >
          {optionLabel(option)}
        </button>
      ))}
    </div>
  );
}

export const PASSKEY_COIN_ICON =
  'M12 3a9 9 0 110 18 9 9 0 010-18zM10 8h3.5a2 2 0 010 4H10zM10 12h4a2 2 0 010 4h-4zM10 8v8M11 6.5V8M11 16v1.5';
export const PASSKEY_CASH_ICON = 'M3 7h18v10H3zM12 9.5a2.5 2.5 0 110 5 2.5 2.5 0 010-5zM6 10v4M18 10v4';

// One holding in a card of rows: its disc, its name and network, its balance and, when there is one, its value.
// The wallet rows of the account and the asset list of the portfolio both show their holdings with it.
export function PasskeyHoldingRow({
  as: Tag = 'div',
  icon,
  title,
  subtitle,
  balance,
  value,
  ...rest
}: {
  as?: 'div' | 'li';
  icon: string;
  title: string;
  subtitle?: string;
  balance: string;
  value?: string;
} & Record<`data-${string}`, string | undefined>): JSX.Element {
  return (
    <Tag className={PASSKEY_ROW} {...rest}>
      <PasskeyDisc>
        <PasskeyIcon path={icon} />
      </PasskeyDisc>
      <span className={PASSKEY_ROW_BODY}>
        <span className="min-w-0 flex-1">
          <b className={PASSKEY_ROW_TITLE}>{title}</b>
          {subtitle && <span className={PASSKEY_ROW_SUB}>{subtitle}</span>}
        </span>
        <span className="text-right [font-variant-numeric:tabular-nums]">
          <span className="block text-base font-bold leading-tight">{balance}</span>
          {value !== undefined && <span className={PASSKEY_ROW_SUB}>{value}</span>}
        </span>
      </span>
    </Tag>
  );
}

// The head of a start screen: the wallet card with the DFX mark and "Wallet", and the name the new wallet will
// carry. Decorative: the screen's heading names the step.
export function PasskeyMiniCard({
  testId,
  idPrefix,
  walletLabel,
  name,
}: {
  testId: string;
  idPrefix: string;
  walletLabel: string;
  name: string;
}): JSX.Element {
  return (
    <div
      data-testid={testId}
      aria-hidden="true"
      className={`${PASSKEY_CARD_FACE} relative px-5 pb-5 pt-4 text-left`}
      style={PASSKEY_CARD_FACE_STYLE}
    >
      <div className="flex items-center gap-3 text-lg font-semibold leading-normal">
        <PasskeyDfxLogo className="h-5 w-auto" idPrefix={idPrefix} />
        <span className="h-4 w-px bg-white/20" />
        {walletLabel}
      </div>
      <div className="mt-8 flex items-end justify-between gap-3 sm:mt-3">
        <span className="min-w-0 truncate text-lg font-semibold">{name}</span>
        <span className="grid h-12 w-12 shrink-0 place-items-center">
          <PasskeyGlyph className="h-9 w-9" strokeWidth={1.75} />
        </span>
      </div>
    </div>
  );
}

export function PasskeyFlowNotice({
  title,
  body,
  tone = 'info',
}: {
  title?: string;
  body: string;
  tone?: 'info' | 'danger';
}): JSX.Element {
  return (
    <div
      data-testid={tone === 'info' ? 'passkey-login-notice' : undefined}
      role={tone === 'danger' ? 'alert' : undefined}
      className={`grid grid-cols-[auto_1fr] items-start gap-3 rounded-lg p-4 text-left text-sm leading-snug ${PASSKEY_TINT[tone === 'danger' ? 'danger' : 'neutral']}`}
    >
      <PasskeyIcon path="M12 3a9 9 0 110 18 9 9 0 010-18zM12 8v5M12 16h.01" />
      <p>
        {title && <span className="mb-1 block text-base font-semibold leading-snug">{title}</span>}
        {body}
      </p>
    </div>
  );
}

export function PasskeyFlowButton({
  tone,
  label,
  onClick,
  icon,
  disabled = false,
}: {
  tone: 'primary' | 'secondary';
  label: string;
  onClick: () => void;
  icon?: boolean;
  disabled?: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      className={tone === 'secondary' ? PASSKEY_SECONDARY_BUTTON : PASSKEY_PRIMARY_BUTTON}
      onClick={onClick}
      disabled={disabled}
    >
      {icon ? <PasskeyGlyph className="h-5 w-5" strokeWidth={1.75} /> : null}
      {label}
    </button>
  );
}

export function PasskeyFlowFrame({
  variant,
  children,
  actions,
  footer,
}: {
  variant: keyof typeof GROW;
  children: ReactNode;
  actions: ReactNode;
  // Under the actions: the quiet lines of a start screen (where the passkey is kept, the terms).
  footer?: ReactNode;
}): JSX.Element {
  return (
    <div className={SHELL}>
      <div className={COLUMN} data-testid="passkey-flow" data-variant={variant}>
        <div className={GROW[variant]}>{children}</div>
        <div
          className={BOTTOM}
          style={{ paddingBottom: footer ? undefined : 'max(24px, env(safe-area-inset-bottom))' }}
        >
          {actions}
        </div>
        {footer ? (
          <div
            className={`grid gap-1 px-5 pt-4 ${PASSKEY_NOTE} text-center [.dfx-wallet-auth-content_&]:px-0`}
            style={{ paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
