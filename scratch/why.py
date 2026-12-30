# why.py <log> [from] [to]: every failure once: case, error, locator, expected, received, line of the spec.
import re
import sys
t = re.sub(r'\x1b\[[0-9;]*m', '', open(sys.argv[1], errors='replace').read())
lo, hi = (int(x) for x in (sys.argv[2:4] + ['0', '99'][len(sys.argv) - 2:])[:2])
out = []
for part in re.split(r'\n\s+(?=\d+\) \[chromium\] › )', t)[1:]:
    head = part.split('\n')[0][:150].strip(' ─')
    if 'Error' not in part:
        continue
    keep = []
    for line in part.split('\n')[1:]:
        s = line.strip()
        if re.match(r'(Error:|Expected|Received|Locator:|TimeoutError|Test timeout|\S.*Timeout)', s) or re.match(r'> *\d+ \||at .*\.ts:\d+', s):
            if 'npx ' in s or s in keep:
                continue
            keep.append(s[:170])
        if len(keep) >= 9:
            break
    out.append(head + '\n   ' + '\n   '.join(keep))
print(len(out))
print('\n'.join(out[lo:hi]))
