import { act, render, screen } from '@testing-library/react';
import {
  paymentPromptOpen,
  setPaymentPrompt,
  subscribePaymentPrompt,
  usePaymentPrompt,
} from '../components/home/wallet/passkey-payment-prompt';

function Probe(): JSX.Element {
  return <span data-testid="prompt">{usePaymentPrompt() ? 'open' : 'closed'}</span>;
}

afterEach(() => setPaymentPrompt(false));

describe('the passkey prompt of a Bitcoin payment', () => {
  it('is closed until the wallet client says it opened, and closed again when it ended', () => {
    expect(paymentPromptOpen()).toBe(false);
    setPaymentPrompt(true);
    expect(paymentPromptOpen()).toBe(true);
    setPaymentPrompt(false);
    expect(paymentPromptOpen()).toBe(false);
  });

  it('tells its listeners only about a change, and no longer once they left', () => {
    const listener = jest.fn();
    const leave = subscribePaymentPrompt(listener);

    setPaymentPrompt(true);
    setPaymentPrompt(true);
    expect(listener).toHaveBeenCalledTimes(1);
    setPaymentPrompt(false);
    expect(listener).toHaveBeenCalledTimes(2);

    leave();
    setPaymentPrompt(true);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('shows on the page that reads it', () => {
    render(<Probe />);
    expect(screen.getByTestId('prompt')).toHaveTextContent('closed');

    act(() => setPaymentPrompt(true));
    expect(screen.getByTestId('prompt')).toHaveTextContent('open');

    act(() => setPaymentPrompt(false));
    expect(screen.getByTestId('prompt')).toHaveTextContent('closed');
  });
});
