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
  PAYMENT_PASSKEY_NOT_READY,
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
// The package's prepareChange(): it fetches the challenge of a change and answers the change that is ready for the
// click, whose change(value) opens the passkey prompt at once.
const prepareChange = jest.fn();
const control = { setting: () => setting(), prepareChange: () => prepareChange() };
const LIFETIME_MS = 300_000;

function ready() {
  return { expiresAt: Date.now() + LIFETIME_MS, change: (value: boolean) => change(value) };
}

beforeEach(() => {
  // CRA's Jest config resets mock implementations before each test.
  prepareChange.mockImplementation(async () => ready());
});

async function settle() {
  await act(async () => undefined);
  await act(async () => undefined);
}

async function show(stored: boolean) {
  setting.mockResolvedValue(stored);
  const view = render(<PasskeyPaymentConfirmation control={control} />);
  await settle();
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

    // Nothing is prepared before the value is known.
    expect(prepareChange).not.toHaveBeenCalled();

    await act(async () => answer.resolve(true));
    await settle();
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(toggle()).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent(PAYMENT_PASSKEY_ON);
  });

  // Owner decision E6: a passkey prompt opens only inside the click, so the challenge of a change is fetched before
  // the switch is offered.
  it('offers the switch only while a change is ready for the click', async () => {
    const prepared = deferred<ReturnType<typeof ready>>();
    prepareChange.mockReturnValue(prepared.promise);
    setting.mockResolvedValue(false);
    render(<PasskeyPaymentConfirmation control={control} />);
    await settle();

    // The value is known, the challenge is not there yet: the switch shows the value and takes no click.
    expect(row()).toHaveAttribute('data-status', 'ready');
    expect(prepareChange).toHaveBeenCalledTimes(1);
    expect(toggle()).toBeDisabled();
    expect(toggle()).toHaveAttribute('data-change-ready', 'false');
    fireEvent.click(toggle());
    expect(change).not.toHaveBeenCalled();

    await act(async () => prepared.resolve(ready()));
    expect(toggle()).toBeEnabled();
    expect(toggle()).toHaveAttribute('data-change-ready', 'true');
  });

  it('opens the passkey prompt as the first thing the click on the switch does', async () => {
    await show(false);
    const order: string[] = [];
    const stored = deferred<boolean>();
    change.mockImplementation(() => {
      // What the package's change() has done when it returns: the browser's passkey request is open.
      order.push(`change while ${row().getAttribute('data-status')}`);
      return stored.promise;
    });

    fireEvent.click(toggle());

    // The handler has returned and nothing asynchronous has run: change() was called, before the row changed.
    expect(order).toEqual(['change while ready']);
    expect(change).toHaveBeenCalledWith(true);
    expect(row()).toHaveAttribute('data-status', 'changing');
    await act(async () => stored.resolve(true));
  });

  it('fetches a new change after each one, because a change uses its challenge up', async () => {
    await show(false);
    expect(prepareChange).toHaveBeenCalledTimes(1);
    change.mockResolvedValue(true);

    fireEvent.click(toggle());
    await settle();

    expect(prepareChange).toHaveBeenCalledTimes(2);
    expect(toggle()).toBeEnabled();
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
  });

  it('fetches a new change 60 seconds before the challenge at hand runs out', async () => {
    jest.useFakeTimers();
    try {
      await show(false);
      expect(prepareChange).toHaveBeenCalledTimes(1);

      await act(async () => {
        jest.advanceTimersByTime(LIFETIME_MS - 60_000 - 1);
      });
      expect(prepareChange).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      await settle();
      expect(prepareChange).toHaveBeenCalledTimes(2);
      expect(toggle()).toBeEnabled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('waits at least a second before it asks again for a challenge that is about to run out', async () => {
    jest.useFakeTimers();
    try {
      prepareChange.mockImplementation(async () => ({ ...ready(), expiresAt: Date.now() + 1_000 }));
      await show(false);
      expect(prepareChange).toHaveBeenCalledTimes(1);

      await act(async () => {
        jest.advanceTimersByTime(999);
      });
      expect(prepareChange).toHaveBeenCalledTimes(1);
      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(prepareChange).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('says that the setting cannot be changed while no challenge could be fetched, and tries again on request', async () => {
    prepareChange.mockRejectedValue(new Error('offline'));
    await show(true);

    expect(screen.getByRole('alert')).toHaveTextContent(PAYMENT_PASSKEY_NOT_READY);
    // The value wallet-api holds still shows; the switch takes no click.
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    expect(toggle()).toBeDisabled();

    prepareChange.mockImplementation(async () => ready());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await settle();

    // Only the challenge is fetched again, not the setting.
    expect(setting).toHaveBeenCalledTimes(1);
    expect(prepareChange).toHaveBeenCalledTimes(2);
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

    // A challenge that arrives, or fails, after the settings were closed.
    const lateChange = deferred<ReturnType<typeof ready>>();
    prepareChange.mockReturnValue(lateChange.promise);
    const preparing = await show(false);
    preparing.unmount();
    await act(async () => lateChange.resolve(ready()));
    const failedChange = deferred<ReturnType<typeof ready>>();
    prepareChange.mockReturnValue(failedChange.promise);
    const refusing = await show(false);
    refusing.unmount();
    await act(async () => failedChange.reject(new Error('late')));
    prepareChange.mockImplementation(async () => ready());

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
