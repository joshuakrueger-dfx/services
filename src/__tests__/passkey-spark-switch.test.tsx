// The Spark switch against the real packages: the real wallet-client builds the real SparkDeviceSession of
// @dfx.swiss/wallet on the real WalletApi of @dfx.swiss/core. Only the two ends are replaced: the Breez SDK module
// (its WebAssembly), whose factory records that it was loaded, and `fetch`, which records every request. With the
// switch walletSpark off or the spark family off, neither may happen; with both on, the module is loaded, which shows
// that this test would see it.
import { TextDecoder, TextEncoder } from 'util';

const mockSdkLoaded = jest.fn();
const mockWalletState = { session: { status: 'idle', attempt: 0 }, balance: { sats: null, syncedAt: null } };

jest.mock('@breeztech/breez-sdk-spark/web', () => {
  mockSdkLoaded();
  return {
    __esModule: true,
    default: () => Promise.resolve(),
    defaultExternalSigners: () => {
      throw new Error('no signer in this test');
    },
  };
});
// The screen state of the package's hook needs the DFX API context of the app; the session it is given is the real one.
jest.mock('@dfx.swiss/react', () => ({ useSparkWallet: () => mockWalletState }));
jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({ locale: 'en-US', translate: (_namespace: string, text: string) => text }),
}));

import { act, render, screen, waitFor } from '@testing-library/react';
import type { OpenPasskey } from '../components/home/wallet/passkey-session';
import { FeatureFlags } from '../config/feature-flags';

type SparkModule = typeof import('../components/home/wallet/passkey-spark');

const switchDefault = FeatureFlags.walletSpark;
const fetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
const requests: string[] = [];
let spark: SparkModule;

const keys = {
  wipe: jest.fn(),
  mnemonic: () => 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
  sparkIdentity: () => ({ publicKey: new Uint8Array(33), address: 'spark1device' }),
} as unknown as NonNullable<OpenPasskey['keys']>;
const open: OpenPasskey = { token: 'wallet-token', accountId: 'account-1', keys, bitcoinNetwork: 'regtest' };
const SPARK_ON = { families: { spark: true }, sparkNetwork: 'regtest' };

function desk(config: { families: { spark?: boolean }; sparkNetwork?: unknown } | undefined): JSX.Element {
  return (
    <spark.PasskeySparkScope open={open} config={config}>
      <span data-testid="desk">desk</span>
      <spark.PasskeySparkBalance currency="CHF" />
    </spark.PasskeySparkScope>
  );
}

beforeAll(() => {
  // jsdom has neither; the wallet package needs both when it loads.
  Object.assign(globalThis, { TextEncoder, TextDecoder });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: (url: unknown) => {
      requests.push(String(url));
      return Promise.reject(new TypeError('no network in this test'));
    },
  });
  // Loaded only now, after the two globals exist.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  spark = require('../components/home/wallet/passkey-spark') as SparkModule;
});

beforeEach(() => {
  requests.length = 0;
  FeatureFlags.walletSpark = true;
});

afterAll(() => {
  FeatureFlags.walletSpark = switchDefault;
  if (fetchDescriptor) Object.defineProperty(globalThis, 'fetch', fetchDescriptor);
  else delete (globalThis as { fetch?: unknown }).fetch;
});

// The off positions run first: the Breez SDK module is loaded at most once per test file.
describe('Spark switched off', () => {
  it.each([
    ['the switch walletSpark is off', false, SPARK_ON],
    ['wallet-api has the spark family off', true, { families: { spark: false }, sparkNetwork: 'regtest' }],
    ['wallet-api has not answered its config yet', true, undefined],
  ])('loads no Breez WebAssembly and sends no request while %s', async (_name, on, config) => {
    FeatureFlags.walletSpark = on;
    const view = render(desk(config));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(screen.getByTestId('desk')).toBeInTheDocument();
    expect(screen.queryByTestId('passkey-spark-balance')).not.toBeInTheDocument();
    expect(mockSdkLoaded).not.toHaveBeenCalled();
    expect(requests).toEqual([]);
    view.unmount();
    expect(mockSdkLoaded).not.toHaveBeenCalled();
    expect(requests).toEqual([]);
  });
});

describe('Spark switched on', () => {
  it('starts the device session, which loads the signer module, and reaches nothing but wallet-api', async () => {
    expect(mockSdkLoaded).not.toHaveBeenCalled();
    const view = render(desk(SPARK_ON));

    await waitFor(() => expect(mockSdkLoaded).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('passkey-spark-balance')).toBeInTheDocument();

    // The signer of this test gives no keys, so the session announces nothing; whatever it did send went to
    // wallet-api's Spark routes.
    view.unmount();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    for (const url of requests) expect(url).toMatch(/\/v1\/wallet\/spark\//);
  });
});
