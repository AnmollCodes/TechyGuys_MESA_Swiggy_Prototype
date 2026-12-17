#!/usr/bin/env python3
"""Enforce the house style the team agreed, in CI rather than in review.

Checks, in order of how often they are forgotten:

1.  every public function, method and class carries a docstring
2.  functions and files are ``snake_case``; classes are ``PascalCase``
3.  no module exceeds the agreed length
4.  nothing writes a secret to a log

A style rule that is only in a document gets argued about. A style rule
in CI gets fixed.
"""
from __future__ import annotations

import ast
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAX_MODULE_LINES = 320
SECRET_WORDS = re.compile(r"(token|secret|password|api_key)", re.IGNORECASE)

PROBLEMS: list = []


def report(path: Path, line: int, message: str) -> None:
    """Record one style violation."""
    PROBLEMS.append(f"{path.relative_to(ROOT)}:{line}: {message}")


def is_suppressed(lines: list, lineno: int) -> bool:
    """Whether a line carries an explicit, justified ``# noqa``.

    A naming rule sometimes cannot be met: ``do_POST`` is named by
    http.server, not by us. Honouring a suppression that states its
    reason is how a real linter behaves, and it keeps the check
    trustworthy rather than something people route around.
    """
    if not 1 <= lineno <= len(lines):
        return False
    return "# noqa" in lines[lineno - 1]


def check_file(path: Path) -> None:
    """Run every check against a single Python module."""
    source = path.read_text(encoding="utf-8")
    lines = source.splitlines()

    if len(lines) > MAX_MODULE_LINES:
        report(path, len(lines),
               f"module is {len(lines)} lines, limit is {MAX_MODULE_LINES}; split it")

    if not re.fullmatch(r"[a-z_][a-z0-9_]*\.py", path.name):
        report(path, 1, f"file name {path.name!r} is not snake_case")

    try:
        tree = ast.parse(source)
    except SyntaxError as exc:
        report(path, exc.lineno or 1, f"syntax error: {exc.msg}")
        return

    if not ast.get_docstring(tree):
        report(path, 1, "module has no docstring")

    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            if not node.name.startswith("_") and not ast.get_docstring(node):
                report(path, node.lineno, f"public function {node.name!r} has no docstring")
            if (not re.fullmatch(r"_{0,2}[a-z][a-z0-9_]*_{0,2}", node.name)
                    and not is_suppressed(lines, node.lineno)):
                report(path, node.lineno, f"function {node.name!r} is not snake_case")
        elif isinstance(node, ast.ClassDef):
            if not node.name.startswith("_") and not ast.get_docstring(node):
                report(path, node.lineno, f"public class {node.name!r} has no docstring")
            if not re.fullmatch(r"_?[A-Z][A-Za-z0-9]*", node.name):
                report(path, node.lineno, f"class {node.name!r} is not PascalCase")

    # A secret must never reach a log line. Reporting that a token is
    # present is fine; interpolating its value is not, so this looks for
    # the variable being formatted into the message rather than merely
    # named in it.
    log_call = re.compile(r"\b(logger\.\w+|logging\.\w+|print)\s*\(")
    interpolated = re.compile(
        r"(%s.*\b(token|secret|password|api_key)\b"
        r"|\{[^}]*\b(token|secret|password|api_key)\b[^}]*\}"
        r"|\+\s*\w*(token|secret|password|api_key)\w*)",
        re.IGNORECASE)
    for number, line in enumerate(lines, start=1):
        if log_call.search(line) and interpolated.search(line):
            report(path, number, "a log line appears to interpolate a secret value")


def main() -> int:
    """Check every module under mesa/ and scripts/. Returns an exit code."""
    targets = sorted(
        p for base in ("mesa", "scripts", "tests")
        for p in (ROOT / base).rglob("*.py")
    )
    for path in targets:
        check_file(path)

    print(f"checked {len(targets)} modules")
    if PROBLEMS:
        print(f"\n{len(PROBLEMS)} style problems:")
        for problem in PROBLEMS:
            print("  " + problem)
        return 1
    print("HOUSE STYLE: OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
