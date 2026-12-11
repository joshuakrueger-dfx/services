import { fireEvent, render, screen } from '@testing-library/react';
import PasskeySheet, { focusSheetUnlessInside } from '../components/home/wallet/passkey-sheet';

jest.mock('../contexts/settings.context', () => ({
  useSettingsContext: () => ({ translate: (_: string, text: string) => text }),
}));

describe('PasskeySheet', () => {
  it('focuses the dialog, traps Tab and restores focus after close', () => {
    const previous = document.createElement('button');
    document.body.appendChild(previous);
    previous.focus();
    const onClose = jest.fn();
    const { unmount } = render(
      <PasskeySheet title="Settings" onClose={onClose}>
        <button>First</button>
        <button>Last</button>
      </PasskeySheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    const close = screen.getByRole('button', { name: 'Close' });
    const last = screen.getByRole('button', { name: 'Last' });
    expect(dialog).toHaveFocus();
    screen.getByRole('button', { name: 'First' }).focus();
    const middleTab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    document.dispatchEvent(middleTab);
    expect(middleTab.defaultPrevented).toBe(false);
    dialog.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(last).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(close).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(previous).toHaveFocus();
    previous.remove();
  });

  it('does nothing when the sheet node is missing', () => {
    const before = document.activeElement;
    expect(() => focusSheetUnlessInside(null)).not.toThrow();
    expect(document.activeElement).toBe(before);
  });

  it('keeps an auto-focused child and focuses the dialog when nothing inside has focus', () => {
    const { unmount } = render(
      <PasskeySheet title="Enter address" onClose={() => undefined}>
        <input aria-label="Bitcoin address" autoFocus />
      </PasskeySheet>,
    );
    expect(screen.getByRole('textbox', { name: 'Bitcoin address' })).toHaveFocus();
    unmount();

    render(
      <PasskeySheet title="Receive" onClose={() => undefined}>
        <button>First</button>
      </PasskeySheet>,
    );
    expect(screen.getByRole('dialog', { name: 'Receive' })).toHaveFocus();
  });

  it('gives the cursor to the marked field, and to the dialog, without scrolling anything', () => {
    const focus = jest.spyOn(HTMLElement.prototype, 'focus');
    try {
      const { unmount } = render(
        <PasskeySheet title="Enter address" onClose={() => undefined}>
          <button>Paste</button>
          <input aria-label="Bitcoin address" data-autofocus />
        </PasskeySheet>,
      );
      const field = screen.getByRole('textbox', { name: 'Bitcoin address' });
      expect(field).toHaveFocus();
      expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
      unmount();
      focus.mockClear();
      render(
        <PasskeySheet title="Receive" onClose={() => undefined}>
          <button>First</button>
        </PasskeySheet>,
      );
      expect(screen.getByRole('dialog', { name: 'Receive' })).toHaveFocus();
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    } finally {
      focus.mockRestore();
    }
  });

  it('opens in place and at once: it neither rises nor fades into place', () => {
    render(
      <PasskeySheet title="Settings" onClose={() => undefined}>
        <button>First</button>
      </PasskeySheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Settings' });
    // A position that moves while the sheet opens makes the scroll of the next click or focus depend on the moment, and
    // a fade draws the sheet on a layer of its own, where a text on a half pixel lands one pixel off for a while.
    for (const node of [dialog, dialog.parentElement as HTMLElement]) {
      const classes = node.className.split(/\s+/);
      expect(classes.filter((name) => /translate|transform|transition|duration|starting:|animate-/.test(name))).toEqual(
        [],
      );
    }
  });

  it('closes on backdrop and close button, but not on the dialog', () => {
    const onClose = jest.fn();
    render(
      <PasskeySheet title="Receive" onClose={onClose}>
        Content
      </PasskeySheet>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Receive' });
    fireEvent.mouseDown(dialog);
    expect(onClose).not.toHaveBeenCalled();
    if (!dialog.parentElement) throw new Error('Missing backdrop');
    fireEvent.mouseDown(dialog.parentElement);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('prevents Tab in a dialog without enabled controls', () => {
    render(<PasskeySheet title="Locked" onClose={() => undefined} />);
    screen.getByRole('button', { name: 'Close' }).setAttribute('disabled', '');
    const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('closes safely when no element held focus before opening', () => {
    const active = jest.spyOn(document, 'activeElement', 'get').mockReturnValue(null);
    const { unmount } = render(<PasskeySheet title="Settings" onClose={() => undefined} />);
    active.mockRestore();
    expect(() => unmount()).not.toThrow();
  });

  it('does not focus an origin that was removed with the underlying screen', () => {
    const previous = document.createElement('button');
    document.body.appendChild(previous);
    previous.focus();
    const focus = jest.spyOn(previous, 'focus');
    const { unmount } = render(<PasskeySheet title="Enter recipient" onClose={() => undefined} />);
    previous.remove();
    unmount();
    expect(focus).not.toHaveBeenCalled();
  });

  it('restores an explicitly supplied focus target', () => {
    const origin = document.createElement('button');
    document.body.appendChild(origin);
    const { unmount } = render(
      <PasskeySheet title="Address book" onClose={() => undefined} returnFocus={origin} />,
    );
    unmount();
    expect(origin).toHaveFocus();
    origin.remove();
  });
});
