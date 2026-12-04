#!/usr/bin/env python3
"""Rename Verbatim's internal 'yogurt' code names to 'verbatim' (constitution Principle VII).

Run after merging upstream Yogurt changes:  python3 app/scripts/rename-from-upstream.py . [--dry]
It is idempotent: a second run changes nothing.

Kept on purpose (upstream Yogurt edition's runtime contract, branding and credits):
plain 'Yogurt' words and translations, yogurt.db, yogurt.desktop, so.yogurt.*, _yogurt._tcp,
yogurt.so / FrigadeHQ/yogurt URLs, yogurt-mcp / yogurt-mcp-relay (registered in AI apps),
the phone pairing protocol (yogurt-pair-v1, yogurt-v1, yogurt-v2), signing profile names,
yogurt-bin (Linux launcher of the upstream 'yogurt' executable), localStorage keys yogurt.*.
yogurt-id (front matter in exported notes).
"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(sys.argv[1])
DRY = '--dry' in sys.argv

SKIP_PREFIXES = ('ios/', 'specs/', 'patches/', 'app/resources/licenses/', 'catalog/', 'reports/', 'research_notes/')
SKIP_FILES = {'app/scripts/rename-from-upstream.py', 'THIRD_PARTY_NOTICES.md', 'pnpm-lock.yaml', 'LICENSE', '.specify/memory/constitution.md'}

KEEP_AFTER_DASH = r'(?!mcp|id\b|pair-v|v1\b|v2\b|notary|signing|github-signing|bin\b)'

RULES = [
    # environment variables
    (re.compile(r'\bYOGURT_'), 'VERBATIM_'),
    # the preload API on window
    (re.compile(r"exposeInMainWorld\('yogurt'"), "exposeInMainWorld('verbatim'"),
    (re.compile(r'interface Window \{ yogurt:'), 'interface Window { verbatim:'),
    (re.compile(r'(?<!\bso)\.yogurt\b(?!\.(db|desktop|so|corner-menu|work|out|exe|app|ios|test)\b)(?!-)'), '.verbatim'),
    # workspace packages
    (re.compile(r'@yogurt/'), '@verbatim/'),
    # helpers, temp-dir prefixes, test ids: yogurt-<x> (lower case only)
    (re.compile(r'\blibyogurt-'), 'libverbatim-'),
    (re.compile(r'(?<![A-Za-z0-9_.])yogurt-' + KEEP_AFTER_DASH), 'verbatim-'),
    (re.compile(r'(?<=[a-z0-9])-yogurt\b(?![.-])'), '-verbatim'),
    # code identifiers
    (re.compile(r'Yogurt(?=[A-Z])(?!Kit)'), 'Verbatim'),   # YogurtApi, YogurtModels; YogurtKit is the iOS app's
    (re.compile(r'(?<=[a-z])(?<!\\n)(?<!\\t)(?<!\\r)Yogurt\b'), 'Verbatim'),  # AboutYogurt, not '\nYogurt'
    (re.compile(r'\byogurt(?=[A-Z])'), 'verbatim'),        # yogurtPreview, yogurtProcesses
    (re.compile(r'\byogurt_'), 'verbatim_'),               # test names
    # window events, the diarize helper's C++ namespace, window stubs in tests
    (re.compile(r'(?<![A-Za-z0-9_.-])yogurt:(?=[a-z])'), 'verbatim:'),
    (re.compile(r'namespace yogurt\b'), 'namespace verbatim'),
    (re.compile(r'\byogurt::'), 'verbatim::'),
    (re.compile(r'(?m)(^\s*|[{,]\s*)yogurt(\s*:\s*\{)'), r'\1verbatim\2'),
    (re.compile(r'"name": "yogurt"'), '"name": "verbatim"'),
]


# a line carrying this marker is left as it is (e.g. a check that no Yogurt name is left)
KEEP_MARK = 'rename-from-upstream: keep'


def apply_rules(text):
    for rx, repl in RULES:
        text = rx.sub(repl, text)
    return text


def tracked_files():
    out = subprocess.run(['git', 'ls-files'], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return [p for p in out.splitlines() if p]


def wanted(path):
    if path in SKIP_FILES or path.startswith(SKIP_PREFIXES):
        return False
    return True


def rename_text(paths):
    changed = 0
    for rel in paths:
        if not wanted(rel):
            continue
        f = ROOT / rel
        try:
            text = f.read_text(encoding='utf-8')
        except (UnicodeDecodeError, IsADirectoryError, FileNotFoundError):
            continue
        new = ''.join(line if KEEP_MARK in line else apply_rules(line) for line in text.splitlines(keepends=True))
        if new != text:
            changed += 1
            if DRY:
                for a, b in zip(text.splitlines(), new.splitlines()):
                    if a != b:
                        print(f'{rel}: {a.strip()[:110]}\n{" " * len(rel)}→ {b.strip()[:110]}')
            else:
                f.write_text(new, encoding='utf-8')
    print(f'text files changed: {changed}', file=sys.stderr)


PATH_RULES = [
    (re.compile(r'(?<![A-Za-z])yogurt-(audio|system|mac|diarize)'), r'verbatim-\1'),
    (re.compile(r'libyogurt-'), 'libverbatim-'),
    (re.compile(r'AboutYogurt'), 'AboutVerbatim'),
    (re.compile(r'aboutYogurt'), 'aboutVerbatim'),
]


def rename_paths(paths):
    moves = {}
    for rel in paths:
        if not wanted(rel):
            continue
        new = rel
        for rx, repl in PATH_RULES:
            new = rx.sub(repl, new)
        if new != rel:
            moves[rel] = new
    for old, new in sorted(moves.items()):
        print(f'mv {old} -> {new}')
        if not DRY:
            (ROOT / new).parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(['git', 'mv', old, new], cwd=ROOT, check=True)
    print(f'paths moved: {len(moves)}', file=sys.stderr)


if __name__ == '__main__':
    files = tracked_files()
    rename_paths(files)
    rename_text(tracked_files() if not DRY else files)
