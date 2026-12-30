# redunit.py: each fault alone, then the unit tests that have to see it; prints the number of red cases per fault.
import re
import subprocess

H = 'src/components/home/'
T = H + 'wallet/passkey-transfer.tsx'
V = H + 'wallet/passkey-send-views.tsx'
D = H + 'wallet/passkey-desk.tsx'
G = H + 'wallet/passkey-send-glass.tsx'
B = H + 'wallet-buy/wallet-buy-flow.tsx'
S = H + 'wallet-sell/wallet-sell-flow.tsx'
SEND = 'passkey-(transfer|send-glass|send-code|glass-pages)'
FAULTS = [
    ('no fault', None, None, None, 'connect-wrapper|passkey-desk|' + SEND + '|wallet-(buy-flow|sell-flow|trade)'),
    ('send views loaded with the page', T, "} from './passkey-send-views';", "} from './passkey-send-glass';", 'connect-wrapper'),
    ('desk asks for the code also without glass', D, 'if (glass) void preloadSendGlass();', 'void preloadSendGlass();', 'passkey-(desk|send-code)'),
    ('desk never asks for the code', D, 'if (glass) void preloadSendGlass();', '', 'passkey-(desk|send-code)'),
    ('a failed load is kept', V, '    views = sendViews();\n  }', '  }', 'passkey-send-code'),
    ('the preloaded code is not used', V, '(ready ? ready[name] : views[name])', 'views[name]', 'passkey-send-code'),
    ('every error counts as a failed load', V, 'if (!(this.state.error instanceof SendCodeFailed)) throw this.state.error;', '', 'passkey-send-code'),
    ('Back from Scan only changes the stage', T, "          ? leaveScan\n", "          ? () => setStage('amount')\n", SEND),
    ('leaving Scan keeps the pending check', T, 'function leaveScan(): void {\n    destinationGenRef.current += 1;\n', 'function leaveScan(): void {\n', SEND),
    ('leaving Scan keeps the busy state', T, "    setChecking(false);\n    setDestinationError(undefined);\n    setStage('amount');\n  }\n", "    setDestinationError(undefined);\n    setStage('amount');\n  }\n", SEND),
    ('the reason of the amount is optional', G, '<p className="wtk-micro">{hint}</p>', '<p className="wtk-micro wtk-optional">{hint}</p>', SEND),
    ('the line of the rate is optional with glass', S, "${glass ? '' : 'wtk-optional '}", 'wtk-optional ', 'wallet-sell-flow'),
    ('the line of the rate changed without glass', S, "${glass ? '' : 'wtk-optional '}", '', 'wallet-sell-flow'),
    ('Buy button on too early without glass', B, 'disabled={primary.disabled}', 'disabled={glass && primary.disabled}', 'wallet-buy-flow'),
    ('Sell button on too early without glass', S, 'disabled={primary.disabled}', 'disabled={glass && primary.disabled}', 'wallet-sell-flow'),
    ('failed catalogue hidden without glass', B, "if (quote.catalog === 'failed')", "if (quote.catalog === 'failed' && glass)", 'wallet-buy-flow'),
    ('failed lists hidden without glass', S, 'return quote.listsFailed ?', 'return quote.listsFailed && glass ?', 'wallet-sell-flow'),
]
for name, path, old, new, tests in FAULTS:
    before = None
    if path:
        before = open(path).read()
        if before.count(old) != 1:
            print(f'{name}: NOT APPLIED ({before.count(old)} places)')
            continue
        open(path, 'w').write(before.replace(old, new))
    run = subprocess.run(['npm', 'run', 'test', '--', '--silent', '--forceExit', '--maxWorkers=6', rf'src/__tests__/({tests})\.test'],
                         capture_output=True, text=True)
    out = run.stdout + run.stderr
    total = re.search(r'^Tests:.*$', out, re.M)
    odd = ' REFERENCE ERROR' if 'ReferenceError' in out else ''
    odd += ' SUITE DID NOT RUN' if 'Test suite failed to run' in out else ''
    print(f'{name}: {total.group(0) if total else "no result"}{odd}', flush=True)
    if before is not None:
        open(path, 'w').write(before)
