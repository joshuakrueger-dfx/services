const mockGet = jest.fn();
const mockClaim = jest.fn();
const mockRelease = jest.fn();
const mockCopy = jest.fn();
let mockIsCopying = false;
// The session token each useWalletApi call was given: every route of the address is one of the account.
const mockSessions: (string | undefined)[] = [];

jest.mock('@dfx.swiss/react', () => ({
  useWalletApi: (sessionToken?: string) => {
    mockSessions.push(sessionToken);
    return {
      getLightningAddress: mockGet,
      claimLightningAddress: mockClaim,
      releaseLightningAddress: mockRelease,
    };
  },
}));
jest.mock('../components/home/wallet/passkey-spark', () => ({
  // As the module decides it: the app's switch and the spark family of wallet-api's config.
  sparkOn: (config?: { families: { spark?: boolean } }) =>
    jest.requireActual('../config/feature-flags').FeatureFlags.walletSpark && config?.families.spark === true,
}));
jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({
    locale: 'en-US',
    translate: (_namespace: string, text: string) => text,
  }),
}));
jest.mock('../hooks/clipboard.hook', () => ({
  useClipboard: () => ({ copy: (text?: string) => mockCopy(text), isCopying: mockIsCopying }),
}));
jest.mock('../components/payment/qr-code', () => ({
  QrBasic: ({ data, frame }: { data: string; frame?: boolean }) => (
    <div data-testid="qr" data-value={data} data-frame={String(frame)} />
  ),
}));
jest.mock('../components/home/wallet/passkey-transfer', () => ({
  RECEIVE_TILE: 'tile',
  TILE_ICON: 'icon',
  DangerNotice: ({ title }: { title: string }) => <div role="alert">{title}</div>,
}));
// The form classes only.
jest.mock('../components/home/wallet/passkey-spark-receive', () => ({
  FIELD: 'field',
  LABEL: 'label',
  PRIMARY: 'primary',
  QUIET: 'quiet',
}));

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  lightningAddressError,
  lightningAddressOn,
  LIGHTNING_ADDRESS_ERRORS,
  LIGHTNING_ADDRESS_TEXTS,
  PasskeyLightningAddressReceive,
  PasskeyLightningAddressSettings,
} from '../components/home/wallet/passkey-lightning-address';
import { PASSKEY_ERROR_FALLBACK } from '../components/home/wallet/passkey-error-text';
import { FeatureFlags } from '../config/feature-flags';

const CLAIMED = { username: 'alice', address: 'alice@pay.example', claimedAt: '2026-12-17T08:00:00.000Z' };

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void } {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let shareDescriptor: PropertyDescriptor | undefined;
const switches = { address: FeatureFlags.walletLightningAddress, spark: FeatureFlags.walletSpark };

beforeEach(() => {
  jest.clearAllMocks();
  mockSessions.length = 0;
  mockIsCopying = false;
  mockGet.mockResolvedValue({ lightningAddress: null });
  shareDescriptor = Object.getOwnPropertyDescriptor(navigator, 'share');
  Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
  FeatureFlags.walletLightningAddress = true;
  FeatureFlags.walletSpark = true;
});

afterEach(() => {
  if (shareDescriptor) Object.defineProperty(navigator, 'share', shareDescriptor);
  else delete (navigator as { share?: unknown }).share;
  FeatureFlags.walletLightningAddress = switches.address;
  FeatureFlags.walletSpark = switches.spark;
});

describe('lightningAddressOn', () => {
  const ON = { families: { spark: true }, features: { lightningAddress: true } } as never;

  it('is on with the switch, Spark and wallet-api feature', () => {
    expect(lightningAddressOn(ON)).toBe(true);
  });

  it.each([
    ['the switch is off', () => (FeatureFlags.walletLightningAddress = false), ON],
    ['walletSpark is off', () => (FeatureFlags.walletSpark = false), ON],
    ['the spark family is off', () => undefined, { families: { spark: false }, features: { lightningAddress: true } }],
    ['the feature is off', () => undefined, { families: { spark: true }, features: { lightningAddress: false } }],
    ['no features are listed', () => undefined, { families: { spark: true } }],
    ['there is no config', () => undefined, undefined],
  ])('is off while %s', (_name, change, config) => {
    change();
    expect(lightningAddressOn(config as never)).toBe(false);
  });
});

describe('lightningAddressError', () => {
  it.each(Object.entries(LIGHTNING_ADDRESS_ERRORS))('shows its sentence for %s', (code, text) => {
    expect(lightningAddressError({ code, userMessage: 'wallet-api sentence' })).toBe(text);
  });

  it("shows wallet-api's sentence for another code, else the general one", () => {
    expect(lightningAddressError({ code: 'Other', userMessage: 'Not now.' })).toBe('Not now.');
    expect(lightningAddressError({ code: 'Other', userMessage: '  ' })).toBe(PASSKEY_ERROR_FALLBACK);
    expect(lightningAddressError({ code: 7, userMessage: 7 })).toBe(PASSKEY_ERROR_FALLBACK);
    expect(lightningAddressError(null)).toBe(PASSKEY_ERROR_FALLBACK);
    // A code that is a property of every object is no code of wallet-api.
    expect(lightningAddressError({ code: 'toString' })).toBe(PASSKEY_ERROR_FALLBACK);
  });
});

describe('the session of the open wallet', () => {
  // wallet-api answers every route of the own address with 401 SessionRequired without it: in the Full-Stack test the
  // group said "Your Lightning address could not be loaded" while every other route of the wallet answered.
  it('reads, claims and releases in Settings with the session it is given', async () => {
    mockClaim.mockResolvedValue(CLAIMED);
    mockRelease.mockResolvedValue(undefined);
    render(<PasskeyLightningAddressSettings busy={false} sessionToken="session-1" />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Claim address' })).toBeInTheDocument());
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'alice' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Claim address' })));
    expect(mockClaim).toHaveBeenCalledWith('alice');
    expect(mockSessions.length).toBeGreaterThan(0);
    expect(new Set(mockSessions)).toEqual(new Set(['session-1']));
  });

  it('reads the address on Receive with the session it is given', async () => {
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    render(<PasskeyLightningAddressReceive sessionToken="session-2" />);
    await waitFor(() => expect(screen.getByTestId('qr')).toHaveAttribute('data-value', CLAIMED.address));
    expect(mockSessions.length).toBeGreaterThan(0);
    expect(new Set(mockSessions)).toEqual(new Set(['session-2']));
  });

  it('reads again when the session changes', async () => {
    const view = render(<PasskeyLightningAddressReceive sessionToken="session-1" />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
    view.rerender(<PasskeyLightningAddressReceive sessionToken="session-3" />);
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(2));
    expect(mockSessions.at(-1)).toBe('session-3');
  });
});

describe('PasskeyLightningAddressSettings', () => {
  it('says it loads, then offers the claim without an address', async () => {
    const answer = deferred<unknown>();
    mockGet.mockReturnValue(answer.promise);
    render(<PasskeyLightningAddressSettings busy={false} />);
    expect(screen.getByRole('status')).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.loading);
    await act(async () => answer.resolve({ lightningAddress: null }));

    expect(screen.getByText(LIGHTNING_ADDRESS_TEXTS.none)).toBeInTheDocument();
    expect(screen.getByText(LIGHTNING_ADDRESS_TEXTS.claimHint)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Claim address' })).toBeDisabled();
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it('claims the name as typed, without spaces around it, and shows the address', async () => {
    mockClaim.mockResolvedValue(CLAIMED);
    render(<PasskeyLightningAddressSettings busy={false} />);
    const field = await screen.findByRole('textbox', { name: /Name/ });
    expect(field).toHaveAttribute('autocapitalize', 'none');
    fireEvent.change(field, { target: { value: '  alice ' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Claim address' })));

    expect(mockClaim).toHaveBeenCalledWith('alice');
    expect(screen.getByTestId('passkey-lightning-address-value')).toHaveTextContent('alice@pay.example');
    expect(screen.getByText(LIGHTNING_ADDRESS_TEXTS.notYet)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('disables the claim while it runs and while the settings are busy', async () => {
    const claim = deferred<unknown>();
    mockClaim.mockReturnValue(claim.promise);
    const view = render(<PasskeyLightningAddressSettings busy={false} />);
    fireEvent.change(await screen.findByRole('textbox', { name: /Name/ }), { target: { value: 'alice' } });
    fireEvent.click(screen.getByRole('button', { name: 'Claim address' }));
    expect(screen.getByRole('button', { name: 'Claim address' })).toBeDisabled();
    await act(async () => claim.reject({ code: 'LightningAddressTaken' }));
    expect(screen.getByRole('button', { name: 'Claim address' })).toBeEnabled();

    view.rerender(<PasskeyLightningAddressSettings busy />);
    expect(screen.getByRole('button', { name: 'Claim address' })).toBeDisabled();
  });

  it('shows the sentence of a refused claim, keeps the name, and clears it with the next try', async () => {
    mockClaim.mockRejectedValueOnce({ code: 'LightningAddressTaken' }).mockResolvedValueOnce(CLAIMED);
    render(<PasskeyLightningAddressSettings busy={false} />);
    const field = await screen.findByRole('textbox', { name: /Name/ });
    fireEvent.change(field, { target: { value: 'bob' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Claim address' })));

    expect(screen.getByRole('alert')).toHaveTextContent('This name is taken.');
    expect(field).toHaveValue('bob');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Claim address' })));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByTestId('passkey-lightning-address-claimed')).toBeInTheDocument();
  });

  it('copies the address', async () => {
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    render(<PasskeyLightningAddressSettings busy={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Copy address' }));
    expect(mockCopy).toHaveBeenCalledWith('alice@pay.example');
  });

  it('says Copied while it copies', async () => {
    mockIsCopying = true;
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    render(<PasskeyLightningAddressSettings busy={false} />);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('shows the username and no copy while the server has no domain', async () => {
    mockGet.mockResolvedValue({ lightningAddress: { ...CLAIMED, address: null } });
    render(<PasskeyLightningAddressSettings busy={false} />);
    expect(await screen.findByTestId('passkey-lightning-address-value')).toHaveTextContent('alice');
    expect(screen.getByText(LIGHTNING_ADDRESS_TEXTS.noDomain)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy address' })).not.toBeInTheDocument();
    expect(screen.queryByText(LIGHTNING_ADDRESS_TEXTS.notYet)).not.toBeInTheDocument();
  });

  it('releases only after the question, and offers the claim again', async () => {
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    mockRelease.mockResolvedValue(undefined);
    render(<PasskeyLightningAddressSettings busy={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Release address' }));
    expect(mockRelease).not.toHaveBeenCalled();
    expect(screen.getByText(LIGHTNING_ADDRESS_TEXTS.releaseQuestion)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.queryByText(LIGHTNING_ADDRESS_TEXTS.releaseQuestion)).not.toBeInTheDocument();
    expect(mockRelease).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Release address' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Release' })));
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('passkey-lightning-address-claim')).toBeInTheDocument();
    expect(screen.queryByText(LIGHTNING_ADDRESS_TEXTS.releaseQuestion)).not.toBeInTheDocument();
  });

  it('keeps the address and the question when the release is refused', async () => {
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    mockRelease.mockRejectedValue({ code: 'Other', userMessage: 'Try later.' });
    render(<PasskeyLightningAddressSettings busy={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Release address' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Release' })));

    expect(screen.getByRole('alert')).toHaveTextContent('Try later.');
    expect(screen.getByTestId('passkey-lightning-address-value')).toHaveTextContent('alice@pay.example');
    expect(screen.getByText(LIGHTNING_ADDRESS_TEXTS.releaseQuestion)).toBeInTheDocument();
  });

  it('disables release and its question while the settings are busy', async () => {
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    const view = render(<PasskeyLightningAddressSettings busy={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Release address' }));
    view.rerender(<PasskeyLightningAddressSettings busy />);
    expect(screen.getByRole('button', { name: 'Release' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Keep' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(screen.getByText(LIGHTNING_ADDRESS_TEXTS.releaseQuestion)).toBeInTheDocument();
  });

  it('disables Release address while busy', async () => {
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    render(<PasskeyLightningAddressSettings busy />);
    expect(await screen.findByRole('button', { name: 'Release address' })).toBeDisabled();
  });

  it('says it could not load and reads again with Try again', async () => {
    mockGet.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ lightningAddress: CLAIMED });
    render(<PasskeyLightningAddressSettings busy={false} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.failed);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })));
    expect(mockGet).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('passkey-lightning-address-value')).toHaveTextContent('alice@pay.example');
  });

  it('drops an answer that comes after it is gone', async () => {
    const answer = deferred<unknown>();
    const failed = deferred<unknown>();
    mockGet.mockReturnValueOnce(answer.promise).mockReturnValueOnce(failed.promise);
    const first = render(<PasskeyLightningAddressSettings busy={false} />);
    first.unmount();
    const second = render(<PasskeyLightningAddressSettings busy={false} />);
    second.unmount();
    await act(async () => {
      answer.resolve({ lightningAddress: CLAIMED });
      failed.reject(new Error('late'));
    });
    expect(screen.queryByTestId('passkey-lightning-address')).not.toBeInTheDocument();
  });
});

describe('PasskeyLightningAddressReceive', () => {
  it('says it loads', () => {
    mockGet.mockReturnValue(new Promise(() => undefined));
    render(<PasskeyLightningAddressReceive />);
    expect(screen.getByRole('status')).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.loading);
  });

  it('shows the address as a QR code, says it cannot receive yet, and copies it', async () => {
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    render(<PasskeyLightningAddressReceive />);
    expect(await screen.findByTestId('qr')).toHaveAttribute('data-value', 'alice@pay.example');
    expect(screen.getByTestId('qr')).toHaveAttribute('data-frame', 'false');
    expect(screen.getByText('alice@pay.example')).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.notYet);
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument();
    expect(document.querySelector('[data-columns]')).toHaveAttribute('data-columns', '2');

    fireEvent.click(screen.getByRole('button', { name: 'Copy address' }));
    expect(mockCopy).toHaveBeenCalledWith('alice@pay.example');
  });

  it('says Copied while it copies', async () => {
    mockIsCopying = true;
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    render(<PasskeyLightningAddressReceive />);
    expect(await screen.findByRole('button', { name: 'Copied' })).toHaveTextContent('Copied');
  });

  it('shares the address where the device can share, and ignores a cancelled share', async () => {
    const share = jest.fn().mockRejectedValue(new Error('AbortError'));
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    mockGet.mockResolvedValue({ lightningAddress: CLAIMED });
    render(<PasskeyLightningAddressReceive />);
    const button = await screen.findByRole('button', { name: 'Share' });
    await act(async () => fireEvent.click(button));
    expect(share).toHaveBeenCalledWith({ text: 'alice@pay.example' });
    expect(share.mock.instances[0]).toBe(navigator);
    expect(document.querySelector('[data-columns]')).toHaveAttribute('data-columns', '3');
  });

  it('sends to Settings without an address', async () => {
    render(<PasskeyLightningAddressReceive />);
    expect(await screen.findByTestId('passkey-lightning-address-none')).toHaveTextContent(
      LIGHTNING_ADDRESS_TEXTS.noneReceive,
    );
    expect(screen.queryByTestId('qr')).not.toBeInTheDocument();
  });

  it('shows no QR code while the server has no domain', async () => {
    mockGet.mockResolvedValue({ lightningAddress: { ...CLAIMED, address: null } });
    render(<PasskeyLightningAddressReceive />);
    expect(await screen.findByTestId('passkey-lightning-address-none')).toHaveTextContent(
      LIGHTNING_ADDRESS_TEXTS.noDomain,
    );
    expect(screen.queryByTestId('qr')).not.toBeInTheDocument();
  });

  it('says it could not load and reads again', async () => {
    mockGet.mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce({ lightningAddress: CLAIMED });
    render(<PasskeyLightningAddressReceive />);
    expect(await screen.findByRole('alert')).toHaveTextContent(LIGHTNING_ADDRESS_TEXTS.failed);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByTestId('qr')).toBeInTheDocument());
  });
});
