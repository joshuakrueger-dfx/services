import { fireEvent, render, screen, within } from '@testing-library/react';
import {
  PASSKEY_BADGES,
  PASSKEY_CASH_ICON,
  PASSKEY_COIN_ICON,
  PASSKEY_DANGER_BUTTON,
  PASSKEY_FIELD,
  PASSKEY_KEY_ICON,
  PASSKEY_ON_ROW_TINT,
  PASSKEY_PRIMARY_BUTTON,
  PASSKEY_REMOVE_ICON,
  PASSKEY_ROW_HOVER,
  PASSKEY_SEGMENTS,
  PASSKEY_TEXT_AREA,
  PASSKEY_TINT,
  PasskeyActionRow,
  PasskeyBackButton,
  PasskeyBadges,
  PasskeyCardSegments,
  PasskeyChevron,
  PasskeyDisc,
  PasskeyFlowFrame,
  PasskeyHoldingRow,
  passkeySegment,
} from '../components/home/wallet/passkey-login-frame';
import PasskeySettingsSheet from '../components/home/wallet/passkey-settings-sheet';

const mockChangeLanguage = jest.fn();

jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({
    translate: (_namespace: string, text: string) => `«${text}»`,
    availableLanguages: [
      { id: 1, symbol: 'DE', name: 'German', foreignName: 'Deutsch' },
      { id: 2, symbol: 'EN', name: 'English' },
    ],
    language: { id: 2, symbol: 'EN', name: 'English' },
    changeLanguage: mockChangeLanguage,
  }),
}));

describe('passkey building blocks', () => {
  it('lists the three badges as translated items in a fixed order', () => {
    render(<PasskeyBadges />);
    const list = screen.getByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      '«Self-custody»',
      '«Secured by passkey»',
      '«Swiss company»',
    ]);
    expect(PASSKEY_BADGES).toEqual(['Self-custody', 'Secured by passkey', 'Swiss company']);
    // The icons are decoration: the list reads as its three texts.
    for (const item of items) expect(item.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('names Back, runs it once per click and blocks it while busy', () => {
    const onClick = jest.fn();
    const view = render(<PasskeyBackButton label="Back" onClick={onClick} />);
    const back = screen.getByRole('button', { name: 'Back' });
    expect(back).toHaveAttribute('type', 'button');
    expect(back.textContent).toBe('');
    fireEvent.click(back);
    expect(onClick).toHaveBeenCalledTimes(1);
    view.rerender(<PasskeyBackButton label="Back" onClick={onClick} disabled />);
    expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('hides the disc and the chevron from assistive technology and tints the disc by its tone', () => {
    const { container } = render(
      <>
        <PasskeyDisc>
          <span>neutral</span>
        </PasskeyDisc>
        <PasskeyDisc tone="warning">
          <span>warning</span>
        </PasskeyDisc>
        <PasskeyDisc tone="danger">
          <span>danger</span>
        </PasskeyDisc>
        <PasskeyChevron />
      </>,
    );
    const [neutral, warning, danger] = Array.from(container.querySelectorAll('span[aria-hidden="true"]'));
    expect(neutral).toHaveTextContent('neutral');
    expect(neutral).toHaveClass('bg-dfxGray-300', 'text-dfxBlue-800');
    expect(warning).toHaveClass('text-dfxYellow-700');
    expect(danger).toHaveClass('text-dfxRedBlue-400');
    expect(screen.queryByText('neutral')).not.toBeNull();
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('svg path')).toHaveAttribute('d', 'M9 6l6 6-6 6');
  });

  it('marks the chosen segment and keeps the others readable on the grey track', () => {
    expect(passkeySegment(true)).toContain('bg-white');
    expect(passkeySegment(true)).toContain('text-dfxBlue-800');
    // dfxGray-800 would reach only 4.4:1 on the track; navy 400 keeps 9.4:1, and 8.6:1 on the hover grey.
    expect(passkeySegment(false)).toContain('text-dfxBlue-400');
    expect(passkeySegment(false)).not.toContain('text-dfxGray-800');
    expect(PASSKEY_SEGMENTS).toContain('bg-dfxGray-300');
    const onCurrencyChange = jest.fn();
    render(
      <PasskeySettingsSheet
        busy={false}
        currency="CHF"
        onCurrencyChange={onCurrencyChange}
        onWords={jest.fn()}
        onRefresh={jest.fn()}
        onStatus={jest.fn()}
        onDiagnostics={jest.fn()}
        onAnotherPasskey={jest.fn()}
        onRevoke={jest.fn()}
        onCancel={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    const currency = screen.getByRole('group', { name: '«Currency»' });
    const options = within(currency).getAllByRole('button');
    expect(options.map((option) => option.textContent)).toEqual(['CHF', 'EUR', 'USD']);
    expect(options.map((option) => option.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    fireEvent.click(options[1]);
    expect(onCurrencyChange).toHaveBeenCalledWith('EUR');
    const language = screen.getByRole('group', { name: '«Language»' });
    fireEvent.click(within(language).getByRole('button', { name: 'Deutsch' }));
    expect(mockChangeLanguage).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
  });

  it('shows each settings row as a button named by its title, with its line under it and a chevron', () => {
    const onAnotherPasskey = jest.fn();
    const onRevoke = jest.fn();
    render(
      <PasskeySettingsSheet
        busy={false}
        currency="CHF"
        onCurrencyChange={jest.fn()}
        onWords={jest.fn()}
        onRefresh={jest.fn()}
        onStatus={jest.fn()}
        onDiagnostics={jest.fn()}
        onAnotherPasskey={onAnotherPasskey}
        onRevoke={onRevoke}
        onCancel={jest.fn()}
        onClose={jest.fn()}
      />,
    );
    const dialog = screen.getByRole('dialog', { name: '«Settings»' });
    const rows = ['«Export recovery phrase»', '«Reload data»', '«Check passkey status»', '«Record a diagnostic»'];
    const another = within(dialog).getByRole('button', { name: '«Use another passkey»' });
    const block = within(dialog).getByRole('button', { name: '«Block passkey»' });
    const buttons = within(dialog).getAllByRole('button');
    const order = [...rows, '«Use another passkey»', '«Block passkey»'].map((name) =>
      buttons.indexOf(within(dialog).getByRole('button', { name })),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(another).toHaveTextContent('«You will sign in again»');
    expect(another.querySelectorAll('svg')).toHaveLength(2);
    fireEvent.click(another);
    expect(onAnotherPasskey).toHaveBeenCalledTimes(1);
    expect(block).toHaveClass('text-dfxRedBlue-400');
    fireEvent.click(block);
    expect(onRevoke).toHaveBeenCalledTimes(1);
  });

  it('offers the periods of a card chart as pressed buttons in their order and reports a choice', () => {
    const onChange = jest.fn();
    render(
      <PasskeyCardSegments
        label="Period"
        options={['1d', '1w', 'all'] as const}
        selected="1w"
        optionLabel={(option) => option.toUpperCase()}
        onChange={onChange}
      />,
    );
    const group = screen.getByRole('group', { name: 'Period' });
    const options = within(group).getAllByRole('button');
    expect(options.map((option) => option.textContent)).toEqual(['1D', '1W', 'ALL']);
    expect(options.map((option) => option.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    fireEvent.click(options[2]);
    expect(onChange).toHaveBeenCalledWith('all');
  });

  it('shows a holding with its name, network, balance and value, and leaves an absent value out', () => {
    const view = render(
      <ul>
        <PasskeyHoldingRow
          as="li"
          data-testid="holding"
          icon={PASSKEY_COIN_ICON}
          title="Bitcoin"
          subtitle="Bitcoin Regtest"
          balance="0.0015 BTC"
          value="CHF 120.00"
        />
      </ul>,
    );
    const row = screen.getByTestId('holding');
    expect(row.tagName).toBe('LI');
    expect(row).toHaveTextContent(/^Bitcoin.*Bitcoin Regtest.*0\.0015 BTC.*CHF 120\.00$/);
    expect(screen.getByText('0.0015 BTC').compareDocumentPosition(screen.getByText('CHF 120.00'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    view.rerender(<PasskeyHoldingRow data-testid="holding" icon={PASSKEY_CASH_ICON} title="Euro" balance="EUR 5.00" />);
    expect(screen.getByTestId('holding').tagName).toBe('DIV');
    expect(screen.getByTestId('holding')).toHaveTextContent(/^EuroEUR 5\.00$/);
  });

  it('names an action row by its title and line, runs it, blocks it while busy and tints a removal', () => {
    const onClick = jest.fn();
    const view = render(
      <PasskeyActionRow icon={PASSKEY_KEY_ICON} label="Manage wallets" onClick={onClick}>
        <small>Add keys</small>
      </PasskeyActionRow>,
    );
    const row = screen.getByRole('button', { name: /^Manage wallets\s*Add keys$/ });
    expect(row.querySelectorAll('svg')).toHaveLength(2);
    expect(row).not.toHaveClass('text-dfxRedBlue-400');
    fireEvent.click(row);
    expect(onClick).toHaveBeenCalledTimes(1);
    view.rerender(
      <PasskeyActionRow
        icon={PASSKEY_REMOVE_ICON}
        label="Remove wallet"
        ariaLabel="Remove"
        danger
        disabled
        onClick={onClick}
      />,
    );
    const removal = screen.getByRole('button', { name: 'Remove' });
    expect(removal).toBeDisabled();
    expect(removal).toHaveClass('text-dfxRedBlue-400');
    expect(removal.querySelector('span[aria-hidden="true"]')).toHaveClass('text-dfxRedBlue-400');
    // A text area is the same field, only higher.
    expect(PASSKEY_TEXT_AREA.replace('min-h-[96px] py-3', 'h-[52px]')).toBe(PASSKEY_FIELD);
  });

  it('keeps the disc of a highlighted row visible: the row tints, its disc turns white, in every tone', () => {
    const classes = (value: string) => value.split(/\s+/);
    expect(classes(PASSKEY_ROW_HOVER)).toEqual(
      expect.arrayContaining(['group/row', 'hover:bg-dfxGray-300', 'active:bg-dfxGray-300']),
    );
    // The disc's own grey is the row's highlight; on the highlight the disc is white, so it never vanishes.
    expect(PASSKEY_TINT.neutral).toContain('bg-dfxGray-300');
    expect(classes(PASSKEY_ON_ROW_TINT)).toEqual(['group-hover/row:bg-white', 'group-active/row:bg-white']);
    const { container } = render(
      <>
        {(['neutral', 'warning', 'danger', 'success'] as const).map((tone) => (
          <PasskeyDisc key={tone} tone={tone}>
            <span>{tone}</span>
          </PasskeyDisc>
        ))}
      </>,
    );
    const discs = Array.from(container.querySelectorAll('span[aria-hidden="true"]'));
    expect(discs).toHaveLength(4);
    for (const disc of discs) expect(disc).toHaveClass('group-hover/row:bg-white', 'group-active/row:bg-white');
  });

  it('has one destructive colour, one primary weight and one field text style', () => {
    // dfxRedBlue-400 in every state: no darker red under the pointer.
    expect(PASSKEY_DANGER_BUTTON).toContain('bg-dfxRedBlue-400');
    expect(PASSKEY_DANGER_BUTTON).not.toMatch(/hover:bg-|active:bg-/);
    expect(PASSKEY_TINT.danger).toContain('text-dfxRedBlue-400');
    expect(PASSKEY_PRIMARY_BUTTON).toContain('font-bold');
    // A field sets its weight itself, so a semibold label around it does not make the address bold.
    for (const field of [PASSKEY_FIELD, PASSKEY_TEXT_AREA]) {
      expect(field).toContain('font-normal');
      expect(field).not.toMatch(/font-mono/);
    }
  });

  it('puts the footer of a start screen under its actions and leaves it out without one', () => {
    const view = render(
      <PasskeyFlowFrame variant="start" actions={<button type="button">Act</button>} footer={<p>Foot</p>}>
        <p>Body</p>
      </PasskeyFlowFrame>,
    );
    const action = screen.getByRole('button', { name: 'Act' });
    const foot = screen.getByText('Foot');
    expect(screen.getByText('Body').compareDocumentPosition(action)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(action.compareDocumentPosition(foot)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(foot.parentElement?.parentElement).toBe(action.parentElement?.parentElement);
    view.rerender(
      <PasskeyFlowFrame variant="start" actions={<button type="button">Act</button>}>
        <p>Body</p>
      </PasskeyFlowFrame>,
    );
    expect(screen.queryByText('Foot')).not.toBeInTheDocument();
    // Without a footer the actions are the last part of the column.
    const column = screen.getByTestId('passkey-flow');
    expect(column.lastElementChild).toContainElement(screen.getByRole('button', { name: 'Act' }));
  });
});
