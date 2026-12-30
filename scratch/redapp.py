# redapp.py <app>: four faults the corrected full-stack checks have to see (glass design on).
import sys
r = sys.argv[1] + '/src/components/home/wallet/'


def sub(f, a, b):
    s = open(r + f).read()
    assert s.count(a) == 1, (f, s.count(a), a[:60])
    open(r + f, 'w').write(s.replace(a, b))


RELOAD = "(performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming)?.type === 'reload'"
# A wrong amount on the review.
sub('passkey-send-glass.tsx', 'data-testid="passkey-review-amount">\n            {amount}\n',
    'data-testid="passkey-review-amount">\n            {amount.replace(\'12345\', \'12346\')}\n')
# The page of the address carries the title of the look without glass.
sub('passkey-wallet-routes.ts', "  if (glass && page === 'receive-address') return WALLET_TITLES.receive;\n", '')
# After a reload Receive has no address to copy.
sub('passkey-receive-code.tsx', '<div className="passkey-receive-buttons">',
    '<div className="passkey-receive-buttons" style={{ display: ' + RELOAD + " ? 'none' : undefined }}>")
# The first tap of a page load on the dock is lost.
sub('passkey-wallet-actions.tsx', "              onClick={() => {\n                if (action === 'Scan')",
    '              onClick={() => {\n                const w = window as unknown as { tapped?: boolean };\n'
    '                if (!w.tapped) {\n                  w.tapped = true;\n                  return;\n                }\n'
    "                if (action === 'Scan')")
