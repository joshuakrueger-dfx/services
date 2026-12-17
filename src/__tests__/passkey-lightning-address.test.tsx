const mockUsePasskeySpark = jest.fn();
const mockCopy = jest.fn();
let mockIsCopying = false;

jest.mock('../components/home/wallet/passkey-spark', () => ({
  usePasskeySpark: () => mockUsePasskeySpark(),
}));
jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({ translate: (_namespace: string, text: string) => text }),
}));
jest.mock('../hooks/clipboard.hook', () => ({
  useClipboard: () => ({ copy: (text?: string) => mockCopy(text), isCopying: mockIsCopying }),
}));
jest.mock('../components/payment/qr-code', () => ({
  QrBasic: ({ data, frame }: { data: string; frame?: boolean }) => (
    <div data-testid="qr" data-value={data} data-frame={String(frame)} />
  ),
}));
jest.mock('../components/home/wallet/passkey-transfer', () => ({ RECEIVE_TILE: 'tile', TILE_ICON: 'icon' }));

import { act, fireEvent, render, screen } from '@testing-library/react';
import PasskeyLightningAddress, {
  LIGHTNING_ADDRESS_TEXTS,
  LIGHTNING_ADDRESS_TITLE,
  PasskeyLightningAddressGroup,
} from '../components/home/wallet/passkey-lightning-address';
import type { SparkLightningAddressView } from '../components/home/wallet/passkey-spark';

// A production address of the official design: 16 hex characters derived from the identity, on dfx.swiss.
const ADDRESS = '0123456789abcdef@dfx.swiss';

const read = jest.fn();

function withAddress(state: SparkLightningAddressView | undefined): void {
  mockUsePasskeySpark.mockReturnValue({
    status: 'open',
    wallet: {},
    ...(state ? { lightningAddress: { state, read } } : {}),
  });
}

let shareDescriptor: PropertyDescriptor | undefined;

beforeEach(() => {
  jest.clearAllMocks();
  mockIsCopying = false;
  shareDescriptor = Object.getOwnPropertyDescriptor(navigator, 'share');
  Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
});

afterEach(() => {
  if (shareDescriptor) Object.defineProperty(navigator, 'share', shareDescriptor);
  else delete (navigator as { share?: unknown }).share;
});

describe('PasskeyLightningAddress', () => {
  it.each([
    ['no Spark scope', undefined, undefined],
    ['a session that could not start', { status: 'unavailable' }, undefined],
    ['a session without an address (switch off, or a package without it)', 'open', undefined],
    ['an address the device answers off', 'open', { status: 'off' } as SparkLightningAddressView],
  ])('shows nothing with %s', (_label, spark, state) => {
    if (spark === 'open') withAddress(state);
    else mockUsePasskeySpark.mockReturnValue(spark);
    const receive = render(<PasskeyLightningAddress place="receive" />);
    expect(receive.container).toBeEmptyDOMElement();
    const group = render(<PasskeyLightningAddressGroup group="g" card="c" />);
    expect(group.container).toBeEmptyDOMElement();
    expect(read).not.toHaveBeenCalled();
  });

  it('says it loads, and asks the session once when it is shown', () => {
    withAddress({ status: 'loading' });
    const view = render(<PasskeyLightningAddress place="receive" />);
    expect(screen.getByRole('status')).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.loading);
    view.rerender(<PasskeyLightningAddress place="receive" />);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each(['receive', 'settings'] as const)(
    'says on %s that the address is being set up, and shows no name',
    (place) => {
      withAddress({ status: 'pending' });
      render(<PasskeyLightningAddress place={place} />);
      const view = screen.getByTestId('passkey-lightning-address-pending');
      expect(view).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.pending);
      expect(view).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.pendingHint);
      expect(view).not.toHaveAttribute('data-code');
      expect(screen.queryByTestId('qr')).not.toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    },
  );

  it.each([
    ['a failed register', 'sign-timeout'],
    ['an address that is not the device derivation', 'address-mismatch'],
    ['a read that failed on this device', 'read-failed'],
  ])('says the address is not available after %s, with the code for the diagnostic', (_label, errorCode) => {
    withAddress({ status: 'failed', errorCode });
    render(<PasskeyLightningAddress place="receive" />);
    const view = screen.getByTestId('passkey-lightning-address-failed');
    expect(view).toHaveAttribute('data-code', errorCode);
    expect(view).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.failed);
    expect(view).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.failedHint);
    expect(view).not.toHaveTextContent(errorCode);
    expect(screen.queryByTestId('qr')).not.toBeInTheDocument();
  });

  it('shows the registered address on Receive as a QR code with Copy, and Share where the device can share', async () => {
    withAddress({ status: 'registered', address: ADDRESS });
    const view = render(<PasskeyLightningAddress place="receive" />);
    expect(screen.getByTestId('qr')).toHaveAttribute('data-value', ADDRESS);
    expect(screen.getByTestId('qr')).toHaveAttribute('data-frame', 'false');
    expect(screen.getByTestId('passkey-lightning-address-value')).toHaveTextContent(ADDRESS);
    expect(screen.getByText(LIGHTNING_ADDRESS_TEXTS.registeredHint)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
    expect(document.querySelector('[data-columns]')).toHaveAttribute('data-columns', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Copy address' }));
    expect(mockCopy).toHaveBeenCalledWith(ADDRESS);

    const share = jest.fn().mockRejectedValue(new Error('AbortError'));
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    view.rerender(<PasskeyLightningAddress place="receive" />);
    const button = screen.getByRole('button', { name: 'Share' });
    await act(async () => fireEvent.click(button));
    expect(share).toHaveBeenCalledWith({ text: ADDRESS });
    expect(share.mock.instances[0]).toBe(navigator);
    expect(document.querySelector('[data-columns]')).toHaveAttribute('data-columns', '3');
  });

  it('shows the registered address in the settings with Copy, and Copied while it copies', () => {
    withAddress({ status: 'registered', address: ADDRESS });
    const view = render(<PasskeyLightningAddress place="settings" />);
    expect(screen.getByTestId('passkey-lightning-address-settings')).toHaveTextContent(ADDRESS);
    expect(screen.queryByTestId('qr')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copy address' }));
    expect(mockCopy).toHaveBeenCalledWith(ADDRESS);
    mockIsCopying = true;
    view.rerender(<PasskeyLightningAddress place="settings" />);
    expect(screen.getByRole('button', { name: 'Copied' })).toHaveTextContent('Copied');
  });

  it('says Copied on Receive while it copies', () => {
    mockIsCopying = true;
    withAddress({ status: 'registered', address: ADDRESS });
    render(<PasskeyLightningAddress place="receive" />);
    expect(screen.getByRole('button', { name: 'Copied' })).toHaveTextContent('Copied');
  });
});

describe('PasskeyLightningAddressGroup', () => {
  it('draws the group with the heading and card of the settings while there is an address to show', () => {
    withAddress({ status: 'registered', address: ADDRESS });
    render(<PasskeyLightningAddressGroup group="group-class" card="card-class" />);
    const heading = screen.getByRole('heading', { name: LIGHTNING_ADDRESS_TITLE });
    expect(heading).toHaveClass('group-class');
    expect(heading.nextElementSibling).toHaveClass('card-class');
    expect(heading.nextElementSibling).toContainElement(screen.getByTestId('passkey-lightning-address-settings'));
  });
});
