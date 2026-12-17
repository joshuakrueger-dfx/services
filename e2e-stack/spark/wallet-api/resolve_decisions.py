#!/usr/bin/env python3
"""The conflicts of abe0dfc2 (G1, the on-chain fallback of a BIP-21 lightning value) merged after c61d93e0 (D2, third-party
LNURL servers), both on 36bab14f. Usage: resolve_decisions.py <wallet-api checkout> (conflict style diff3).

- test/destination/destination.spec.ts, "pays the address instead when the lightning value would be refused": D2 makes
  `https://evil.example/...` and `alice@lightning.example` third-party servers that are paid, so the integration (HEAD)
  replaced them by values that stay refused (`https://127.0.0.1/...`, `alice@printer.local`); G1 expects each refused
  value to be answered as the on-chain fallback with its reason. Kept: G1's table and expectation, with HEAD's two
  values; both are refused with the reason hostNotAllowed (an IP literal and a local name are no public LNURL host).
- tools/README-mutations.md and tools/mutations-l.json: both lines number new mutations D11 to D14 (D2) and D11 to D15
  (G1). Kept as integrated (HEAD), as documents are; G1's mutations are not renumbered here.
"""
import re
import subprocess
import sys

W = sys.argv[1]
SPEC = 'test/destination/destination.spec.ts'
BLOCK = re.compile(r'^<<<<<<< [^\n]*\n(.*?)^\|\|\|\|\|\|\| [^\n]*\n(.*?)^=======\n(.*?)^>>>>>>> [^\n]*\n', re.S | re.M)


def take_theirs(match: re.Match) -> str:
    theirs = match.group(3)
    return (
        theirs.replace("encodeLnurl('https://evil.example/lnurlp/x')", "encodeLnurl('https://127.0.0.1/lnurlp/x')")
        .replace("'alice%40lightning.example'", "'alice%40printer.local'")
    )


path = f'{W}/{SPEC}'
text = open(path, encoding='utf-8').read()
blocks = BLOCK.findall(text)
if len(blocks) != 2 or 'fallback' not in blocks[1][2] or '127.0.0.1' not in blocks[0][0]:
    sys.exit(f'resolve_decisions: {SPEC}: not the two expected hunks')
open(path, 'w', encoding='utf-8').write(BLOCK.sub(take_theirs, text))
subprocess.run(['git', '-C', W, 'add', SPEC], check=True)
print(f'   G1 expectation with the values D2 still refuses: {SPEC}')

for doc in ('tools/README-mutations.md', 'tools/mutations-l.json'):
    subprocess.run(['git', '-C', W, 'checkout', '--ours', '--', doc], check=True)
    subprocess.run(['git', '-C', W, 'add', doc], check=True)
    print(f'   mutation list, integration\'s side: {doc}')
