jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({ translate: (_namespace: string, text: string) => text }),
}));
jest.mock('@dfx.swiss/wallet', () => ({
  RP_IDS: { prd: 'app.dfx.swiss', dev: 'dev.app.dfx.swiss', stg: 'stg.app.dfx.swiss', loc: 'localhost' },
}));

import { act, fireEvent, render, screen } from '@testing-library/react';
import PasskeyPaymentConfirmation, {
  PAYMENT_PASSKEY_DECLINED,
  PAYMENT_PASSKEY_LOADING,
  PAYMENT_PASSKEY_LOAD_FAILED,
  PAYMENT_PASSKEY_OFF,
  PAYMENT_PASSKEY_ON,
  PAYMENT_PASSKEY_TITLE,
} from '../components/home/wallet/passkey-payment-confirmation';
import { PASSKEY_PROMPT } from '../components/home/wallet/passkey-payment-prompt';

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void } {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const setting = jest.fn();
const change = jest.fn();
const control = { setting: () => setting(), change: (value: boolean) => change(value) };

async function show(stored: boolean) {
  setting.mockResolvedValue(stored);
  const view = render(<PasskeyPaymentConfirmation control={control} />);
  await act(async () => undefined);
  return view;
}

function toggle(): HTMLElement {
  return screen.getByRole('switch', { name: PAYMENT_PASSKEY_TITLE });
}

function row(): HTMLElement {
  return screen.getByTestId('passkey-payment-confirmation');
}

describe('PasskeyPaymentConfirmation', () => {
  it('reads the setting from wallet-api when the settings open and shows nothing of its own until then', async () => {
    const answer = deferred<boolean>();
    setting.mockReturnValue(answer.promise);
    render(<PasskeyPaymentConfirmation control={control} />);

    expect(setting).toHaveBeenCalledTimes(1);
    expect(row()).toHaveAttribute('data-status', 'loading');
    expect(screen.getByRole('status')).toHaveTextContent(PAYMENT_PASSKEY_LOADING);
    expect(toggle()).toBeDisabled();
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    expect(change).not.toHaveBeenCalled();

    await act(async () => answer.resolve(true));
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(toggle()).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent(PAYMENT_PASSKEY_ON);
  });

  it('is off while wallet-api holds the default', async () => {
    await show(false);

    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    expect(toggle()).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent(PAYMENT_PASSKEY_OFF);
  });

  it('asks the package to switch it on inside the click and shows the stored value only with its answer', async () => {
    await show(false);
    const stored = deferred<boolean>();
    change.mockReturnValue(stored.promise);

    fireEvent.click(toggle());

    // Called synchronously in the click handler: nothing of the app stands between the click and the package.
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith(true);
    expect(row()).toHaveAttribute('data-status', 'changing');
    expect(screen.getByRole('status')).toHaveTextContent(PASSKEY_PROMPT);
    expect(toggle()).toBeDisabled();
    expect(toggle()).toHaveAttribute('aria-busy', 'true');
    // Still the value wallet-api holds.
    expect(toggle()).toHaveAttribute('aria-checked', 'false');

    await act(async () => stored.resolve(true));
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(toggle()).not.toHaveAttribute('aria-busy');
    expect(screen.getByRole('status')).toHaveTextContent(PAYMENT_PASSKEY_ON);
  });

  it('asks the passkey to switch it off as well', async () => {
    await show(true);
    change.mockResolvedValue(false);

    fireEvent.click(toggle());
    expect(change).toHaveBeenCalledWith(false);
    await act(async () => undefined);

    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('status')).toHaveTextContent(PAYMENT_PASSKEY_OFF);
  });

  it('shows the value wallet-api answers, also when it is not the one that was asked for', async () => {
    await show(false);
    change.mockResolvedValue(false);

    fireEvent.click(toggle());
    await act(async () => undefined);

    expect(toggle()).toHaveAttribute('aria-checked', 'false');
  });

  it.each([
    ['the prompt itself', Object.assign(new Error('The passkey did not confirm'), { code: 'passkey-declined' })],
    [
      'a failure that names the prompt as its cause',
      Object.assign(new Error('x'), { cause: { code: 'passkey-declined' } }),
    ],
  ])('keeps the value and says so when the passkey was declined (%s)', async (_name, error) => {
    await show(true);
    change.mockRejectedValue(error);

    fireEvent.click(toggle());
    await act(async () => undefined);

    expect(row()).toHaveAttribute('data-status', 'failed');
    expect(screen.getByRole('alert')).toHaveTextContent(PAYMENT_PASSKEY_DECLINED);
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    // A new click asks again.
    expect(toggle()).toBeEnabled();
    change.mockResolvedValue(false);
    fireEvent.click(toggle());
    expect(change).toHaveBeenLastCalledWith(false);
    await act(async () => undefined);
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it("shows wallet-api's sentence for a change it refuses, never its code", async () => {
    await show(false);
    change.mockRejectedValue(
      Object.assign(new Error('ChallengeRateLimited'), {
        statusCode: 429,
        code: 'ChallengeRateLimited',
        userMessage: 'Too many attempts. Please wait a moment.',
        retryable: true,
      }),
    );

    fireEvent.click(toggle());
    await act(async () => undefined);

    expect(screen.getByRole('alert')).toHaveTextContent('Too many attempts. Please wait a moment.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('ChallengeRateLimited');
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
  });

  it('says that the setting could not be loaded, offers no switch then and reads it again on Try again', async () => {
    setting.mockRejectedValue(new Error('offline'));
    render(<PasskeyPaymentConfirmation control={control} />);
    await act(async () => undefined);

    expect(row()).toHaveAttribute('data-status', 'load-failed');
    expect(screen.getByRole('alert')).toHaveTextContent(PAYMENT_PASSKEY_LOAD_FAILED);
    expect(toggle()).toBeDisabled();
    expect(change).not.toHaveBeenCalled();

    setting.mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await act(async () => undefined);

    expect(setting).toHaveBeenCalledTimes(2);
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('ignores answers that arrive after the settings were closed', async () => {
    const first = deferred<boolean>();
    setting.mockReturnValue(first.promise);
    const loading = render(<PasskeyPaymentConfirmation control={control} />);
    loading.unmount();
    await act(async () => first.resolve(true));

    const failing = deferred<boolean>();
    setting.mockReturnValue(failing.promise);
    const failed = render(<PasskeyPaymentConfirmation control={control} />);
    failed.unmount();
    await act(async () => failing.reject(new Error('late')));

    const stored = deferred<boolean>();
    const view = await show(false);
    change.mockReturnValue(stored.promise);
    fireEvent.click(toggle());
    view.unmount();
    await act(async () => stored.resolve(true));

    const refused = deferred<boolean>();
    const again = await show(false);
    change.mockReturnValue(refused.promise);
    fireEvent.click(toggle());
    again.unmount();
    await act(async () => refused.reject(new Error('late')));

    expect(screen.queryByTestId('passkey-payment-confirmation')).not.toBeInTheDocument();
  });
});
