import { fireEvent, render, screen, within } from '@testing-library/react';
import PasskeyWalletCard, { TEST_VALUE_HINT, totalSize } from '../components/home/wallet/passkey-wallet-card';
import PasskeyWalletActions from '../components/home/wallet/passkey-wallet-actions';

jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({
    translate: (_namespace: string, text: string) => text,
    locale: 'en-US',
  }),
}));

it('renders the total, the test-value hint and the wallet toggles without a currency switch', () => {
  const onExpandedChange = jest.fn();
  const onSettings = jest.fn();
  const onHome = jest.fn();
  const props = { currency: 'CHF' as const, expanded: false, onExpandedChange, onSettings, onHome };
  const view = render(<PasskeyWalletCard {...props} testValue />);
  expect(screen.getByText('Not available yet')).toBeVisible();
  expect(screen.getByText('Not available yet')).toHaveClass('text-lg', 'font-semibold', 'text-white/80');
  expect(screen.getByRole('banner')).toHaveClass('rounded-lg', 'p-5', 'text-white', 'shadow-dfx');
  expect(screen.getByRole('heading', { level: 1 })).toHaveClass('text-lg', 'font-semibold');
  expect(within(screen.getByRole('heading', { level: 1 })).getByText('Wallet')).toBeInTheDocument();
  const settings = screen.getByRole('button', { name: 'Settings' });
  expect(settings).toHaveClass('h-11', 'min-w-11', 'rounded-full', 'sm:px-4');
  expect(settings.querySelector('span')).toHaveClass('sr-only', 'sm:not-sr-only');
  expect(screen.getByRole('button', { name: 'Show wallet' })).toHaveClass(
    'min-h-11',
    'mt-4',
    'rounded-full',
    'bg-white/10',
  );
  // Without a total there is nothing to call a test value.
  expect(screen.queryByTestId('passkey-test-value')).not.toBeInTheDocument();
  expect(view.container.querySelector('.animate-pulse')).toBeNull();
  // The currency is chosen in the wallet settings, not on the card.
  expect(screen.queryByRole('group', { name: 'Currency' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'EUR' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
  fireEvent.click(screen.getByRole('button', { name: 'Total balance Not available yet' }));
  fireEvent.click(screen.getByRole('button', { name: 'Show wallet' }));
  expect(onSettings).toHaveBeenCalledTimes(1);
  expect(onExpandedChange).toHaveBeenCalledTimes(2);
  expect(onExpandedChange).toHaveBeenCalledWith(true);

  view.rerender(<PasskeyWalletCard {...props} currency="EUR" expanded total={99.25} />);
  const whole = screen.getByText('99');
  const fraction = screen.getByText('.25');
  const symbol = screen.getByText('€');
  expect(whole.compareDocumentPosition(fraction)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(fraction.compareDocumentPosition(symbol)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(whole).toHaveClass('text-5xl', 'font-bold', 'leading-tight');
  expect(whole.parentElement).toHaveClass('items-baseline', 'gap-x-1', 'flex-wrap', '[justify-content:safe_center]');
  expect(fraction.parentElement).toHaveClass('text-xl', 'font-semibold', 'leading-normal');
  expect(screen.getByRole('button', { name: /Total balance.*99.*\.25.*€/ })).toBeInTheDocument();
  expect(screen.queryByTestId('passkey-test-value')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Hide wallet' }));
  expect(onExpandedChange).toHaveBeenLastCalledWith(false);

  view.rerender(<PasskeyWalletCard {...props} currency="USD" total={1234.5} testValue />);
  expect(screen.getByText('$')).toBeInTheDocument();
  expect(screen.getByText('1,234')).toBeInTheDocument();
  expect(screen.getByText('.50')).toBeInTheDocument();
  expect(screen.getByTestId('passkey-test-value')).toHaveTextContent(TEST_VALUE_HINT);

  view.rerender(<PasskeyWalletCard {...props} total={0} />);
  expect(screen.getByText('CHF')).toBeInTheDocument();
  expect(screen.getByText('0')).toBeInTheDocument();
  expect(screen.getByText('.00')).toBeInTheDocument();
});

it('steps the size of the total down as it gets longer and lets cents and currency wrap', () => {
  expect([1, 6, 7, 9, 10, 12, 13, 20].map(totalSize)).toEqual([
    'text-5xl',
    'text-5xl',
    'text-4xl',
    'text-4xl',
    'text-3xl',
    'text-3xl',
    'text-2xl',
    'text-2xl',
  ]);
  const props = { expanded: false, onExpandedChange: jest.fn(), onSettings: jest.fn(), onHome: jest.fn() };
  const view = render(<PasskeyWalletCard {...props} currency="CHF" total={12345678.9} />);
  const whole = screen.getByText('12,345,678');
  expect(whole).toHaveClass('text-3xl', 'whitespace-nowrap');
  expect(screen.getByTestId('passkey-total')).toHaveTextContent('12,345,678.90 CHF');
  expect(screen.getByTestId('passkey-total')).not.toHaveClass('whitespace-nowrap');
  view.rerender(<PasskeyWalletCard {...props} currency="CHF" total={1234567.5} />);
  expect(screen.getByText('1,234,567')).toHaveClass('text-4xl');
  view.rerender(<PasskeyWalletCard {...props} currency="CHF" total={1234567890123.5} />);
  expect(screen.getByText('1,234,567,890,123')).toHaveClass('text-2xl');
});

it('renders the chart it is given under the total, inside the card', () => {
  const props = {
    currency: 'CHF' as const,
    total: 12,
    chart: <div data-testid="chart-slot" />,
    onExpandedChange: jest.fn(),
    onSettings: jest.fn(),
    onHome: jest.fn(),
  };
  const view = render(<PasskeyWalletCard {...props} expanded={false} />);
  expect(screen.queryByTestId('chart-slot')).not.toBeInTheDocument();
  view.rerender(<PasskeyWalletCard {...props} expanded />);
  const total = screen.getByRole('button', { name: /^Total balance/ });
  const chart = screen.getByTestId('chart-slot');
  const hide = screen.getByRole('button', { name: 'Hide wallet' });
  expect(screen.getByRole('banner')).toContainElement(chart);
  expect(total.compareDocumentPosition(chart)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(chart.compareDocumentPosition(hide)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

it('shows the portfolio chart at once on the collapsed card and says syncing instead of a total', () => {
  const props = {
    currency: 'CHF' as const,
    chart: <div data-testid="chart-slot" />,
    expanded: false,
    onExpandedChange: jest.fn(),
    onSettings: jest.fn(),
    onHome: jest.fn(),
  };
  const view = render(<PasskeyWalletCard {...props} chartAlways syncing />);
  expect(screen.getByTestId('chart-slot')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Total balance Syncing…' })).toBeInTheDocument();
  expect(screen.queryByText('Not available yet')).not.toBeInTheDocument();
  // A total wallet-api names wins over the syncing note.
  view.rerender(<PasskeyWalletCard {...props} chartAlways syncing total={5} />);
  expect(screen.queryByText('Syncing…')).not.toBeInTheDocument();
  expect(screen.getByText('5')).toBeInTheDocument();
});

it('navigates home only on an unmodified left click', () => {
  const onHome = jest.fn();
  render(
    <PasskeyWalletCard
      currency="CHF"
      expanded={false}
      onExpandedChange={jest.fn()}
      onSettings={jest.fn()}
      onHome={onHome}
    />,
  );
  const link = screen.getByRole('link', { name: 'DFX home' });
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, click);
  expect(click.defaultPrevented).toBe(true);
  expect(onHome).toHaveBeenCalledTimes(1);
  for (const options of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, ...options });
    fireEvent(link, modified);
    expect(modified.defaultPrevented).toBe(false);
  }
  expect(onHome).toHaveBeenCalledTimes(1);
});

it('blocks an unmodified home click while busy but preserves modified clicks', () => {
  const onHome = jest.fn();
  render(
    <PasskeyWalletCard
      currency="CHF"
      expanded={false}
      onExpandedChange={jest.fn()}
      onSettings={jest.fn()}
      onHome={onHome}
      busy
    />,
  );
  const link = screen.getByRole('link', { name: 'DFX home' });
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
  fireEvent(link, click);
  expect(click.defaultPrevented).toBe(true);
  expect(onHome).not.toHaveBeenCalled();
  for (const options of [{ metaKey: true }, { ctrlKey: true }, { button: 1 }]) {
    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, ...options });
    fireEvent(link, modified);
    expect(modified.defaultPrevented).toBe(false);
  }
  expect(onHome).not.toHaveBeenCalled();
});

it('focuses Settings only when the user came back from a page the settings opened', () => {
  const props = {
    currency: 'CHF' as const,
    expanded: false,
    onExpandedChange: jest.fn(),
    onSettings: jest.fn(),
    onHome: jest.fn(),
  };
  const first = render(<PasskeyWalletCard {...props} />);
  expect(screen.getByRole('button', { name: 'Settings' })).not.toHaveFocus();
  first.unmount();

  render(<PasskeyWalletCard {...props} focusSettings />);
  expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus();
});

it('offers exactly Receive and Send and disables both while busy', () => {
  const onAction = jest.fn();
  const view = render(<PasskeyWalletActions onAction={onAction} />);
  const actions = within(screen.getByRole('navigation', { name: 'Actions' })).getAllByRole('button');
  expect(actions.map((action) => action.textContent)).toEqual(['Receive', 'Send']);
  expect(screen.getByRole('navigation', { name: 'Actions' })).toHaveClass('grid-cols-2', 'mt-6', 'gap-2');
  // Send is the one primary button, Receive the secondary one beside it.
  expect(screen.getByRole('button', { name: 'Send' })).toHaveClass('bg-primary-blue', 'text-white');
  expect(screen.getByRole('button', { name: 'Receive' })).toHaveClass('bg-dfxGray-400', 'text-primary-blue');
  for (const name of ['Receive', 'Send']) {
    const action = screen.getByRole('button', { name });
    expect(action).toHaveClass('min-h-[52px]', 'rounded', 'gap-2', 'font-bold');
    expect(action.querySelector('svg')).toHaveClass('h-5', 'w-5');
    expect(action.querySelector('svg')?.parentElement).toBe(action);
    expect(action).toBeEnabled();
    expect(action).not.toHaveFocus();
    // Each action opens a page now, not a dialog.
    expect(action).not.toHaveAttribute('aria-haspopup');
    expect(action.querySelector('svg rect')).not.toBeInTheDocument();
    fireEvent.click(action);
    expect(onAction).toHaveBeenCalledWith(name);
  }
  view.rerender(<PasskeyWalletActions busy onAction={onAction} />);
  for (const name of ['Receive', 'Send']) {
    expect(screen.getByRole('button', { name })).toBeDisabled();
  }
});

it('focuses the action whose page the user came back from', () => {
  const first = render(<PasskeyWalletActions focused="Send" onAction={jest.fn()} />);
  expect(screen.getByRole('button', { name: 'Send' })).toHaveFocus();
  first.unmount();

  render(<PasskeyWalletActions focused="Receive" onAction={jest.fn()} />);
  expect(screen.getByRole('button', { name: 'Receive' })).toHaveFocus();
});
