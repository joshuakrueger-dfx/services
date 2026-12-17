#!/usr/bin/env python3
"""Resolves the conflicts of wallet-api merges in which both sides only add (integrate-wallet-api.sh).

Usage: resolve_blocks.py <checkout> <file>...

Each conflict hunk of a named file is resolved by one rule, and a hunk no rule covers stops the script:

- Both sides (and the common ancestor) are import lines only: one import per module, with the names of both sides (the integration's names
  first, then the names the incoming branch adds). `import type` lines stay apart from value imports.
- Both sides open blocks of the same kind at the same indentation (`describe(`, `it(`, `test(`, a comment line
  before one of them): both blocks are kept, the integration's first. When each side ends with its own closing line,
  they are kept as they are; when the closing line after the hunk closes the last block of either side, the
  integration's block is closed by a copy of it.
- Anything else: both sides are kept, the integration's first, when neither side has a line the other side changed
  (both sides only add lines at the same place). A hunk with a common ancestor that is not empty is not of that kind
  and stops the script.

The file is written without conflict markers and added to the index by the caller.
"""
import re
import sys
from pathlib import Path

IMPORT = re.compile(r"^import (type )?\{([^}]*)\} from '([^']+)';$")
BLOCK = re.compile(r"^(\s*)(describe|it|test)(\.each\([^)]*\))?\(")


def parse_imports(lines):
    """Answers [(type, names, module)] when the lines are only imports (one-line or multi-line), else None."""
    text = " ".join(line.strip() for line in lines if line.strip())
    if not text:
        return []
    parts = [p.strip() + ";" for p in text.split(";") if p.strip()]
    result = []
    for part in parts:
        part = re.sub(r"\{\s+", "{ ", part)
        part = re.sub(r",?\s+\}", " }", part)
        match = IMPORT.match(part)
        if not match:
            return None
        names = [n.strip() for n in match.group(2).split(",") if n.strip()]
        result.append((match.group(1) or "", names, match.group(3)))
    return result


def merge_imports(ours, theirs):
    order = []
    merged = {}
    for kind, names, module in ours + theirs:
        key = (kind, module)
        if key not in merged:
            merged[key] = []
            order.append(key)
        for name in names:
            if name not in merged[key]:
                merged[key].append(name)
    return [f"import {kind}{{ {', '.join(merged[(kind, module)])} }} from '{module}';\n" for kind, module in order]


def first_block(lines):
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("//") or stripped.startswith("/*") or stripped.startswith("*"):
            continue
        match = BLOCK.match(line)
        return match.group(1) if match else None
    return None


def resolve(path):
    lines = Path(path).read_text().splitlines(keepends=True)
    out = []
    i = 0
    hunks = 0
    while i < len(lines):
        if not lines[i].startswith("<<<<<<< "):
            out.append(lines[i])
            i += 1
            continue
        hunks += 1
        ours, base, theirs = [], [], []
        i += 1
        target = ours
        while not lines[i].startswith(">>>>>>> "):
            if lines[i].startswith("||||||| "):
                target = base
            elif lines[i].startswith("======="):
                target = theirs
            else:
                target.append(lines[i])
            i += 1
        i += 1
        ours_imports = parse_imports(ours)
        theirs_imports = parse_imports(theirs)
        if ours_imports is not None and theirs_imports is not None and parse_imports(base) is not None:
            out.extend(merge_imports(ours_imports, theirs_imports))
            continue
        if any(line.strip() for line in base):
            sys.exit(f"STOP {path}: hunk {hunks} changes lines of the common ancestor; no rule")
        indent_ours = first_block(ours)
        indent_theirs = first_block(theirs)
        if indent_ours is not None and indent_ours == indent_theirs:
            close = f"{indent_ours}}});"
            closing = lines[i].rstrip("\n") if i < len(lines) else ""
            ends = [next((l.rstrip("\n") for l in reversed(side) if l.strip()), "") for side in (ours, theirs)]
            if ends == [close, close]:
                # Each side holds whole blocks: both are kept as they are.
                out.extend(ours)
                if ours and ours[-1].strip() and theirs and theirs[0].strip():
                    out.append("\n")
                out.extend(theirs)
                continue
            if closing != close:
                sys.exit(f"STOP {path}: hunk {hunks} is not followed by the closing line of its blocks")
            out.extend(ours)
            out.append(close + "\n")
            out.append("\n")
            out.extend(theirs)
            continue
        out.extend(ours)
        out.extend(theirs)
    Path(path).write_text("".join(out))
    print(f"   resolved {hunks} hunk(s) by rule: {path}")


def main():
    root = Path(sys.argv[1])
    for name in sys.argv[2:]:
        resolve(root / name)


if __name__ == "__main__":
    main()
