"""Configuration loading.

No module in this codebase hardcodes a tunable value. Everything that
could reasonably differ between a demo, a pilot and production lives in
``config.yaml`` and is read through here.

The loader deliberately avoids a YAML dependency: the file uses a small,
regular subset of YAML, and parsing it in the standard library keeps the
service installable with Flask alone. If the config grows beyond this
subset, swap in PyYAML and delete ``_parse_yaml``; the public surface of
this module will not change.
"""
from __future__ import annotations

import logging
import os
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Union

logger = logging.getLogger(__name__)

DEFAULT_CONFIG_PATH = Path(__file__).resolve().parent.parent / "config.yaml"

Scalar = Union[str, int, float, bool, None]


def _coerce(token: str) -> Scalar:
    """Turn a YAML scalar into the Python value it denotes."""
    token = token.strip()
    if token in ("", "~", "null"):
        return None
    if token in ("true", "True", "yes"):
        return True
    if token in ("false", "False", "no"):
        return False
    if re.fullmatch(r"-?\d+", token):
        return int(token)
    if re.fullmatch(r"-?\d*\.\d+", token):
        return float(token)
    return token.strip("'\"")


def _parse_inline(body: str) -> Any:
    """Parse an inline flow mapping or sequence, e.g. ``{a: 1, b: 2}``."""
    body = body.strip()
    if body.startswith("{") and body.endswith("}"):
        out: Dict[str, Any] = {}
        for part in _split_top_level(body[1:-1]):
            if ":" in part:
                k, v = part.split(":", 1)
                out[k.strip()] = _coerce(v)
        return out
    if body.startswith("[") and body.endswith("]"):
        return [_coerce(p) for p in _split_top_level(body[1:-1]) if p.strip()]
    return _coerce(body)


def _split_top_level(body: str) -> List[str]:
    """Split on commas that are not nested inside brackets or braces."""
    parts, depth, current = [], 0, ""
    for ch in body:
        if ch in "[{":
            depth += 1
        elif ch in "]}":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(current)
            current = ""
        else:
            current += ch
    if current.strip():
        parts.append(current)
    return parts


def _parse_yaml(text: str) -> Dict[str, Any]:
    """Parse the indentation-based subset of YAML this project uses.

    Supports nested mappings, sequences of scalars and sequences of
    inline mappings. It does not support anchors, multi-line strings or
    flow collections spanning lines, none of which the config needs.

    A key with no value on its own line may introduce either a mapping or
    a sequence. Rather than guess and patch it up afterwards, the parser
    looks at the next meaningful line and creates the right container
    once.
    """
    lines = []
    for raw in text.splitlines():
        stripped_comment = _strip_comment(raw)
        if stripped_comment.strip():
            lines.append((len(stripped_comment) - len(stripped_comment.lstrip()),
                          stripped_comment.strip()))

    root: Dict[str, Any] = {}
    # (indent, container). The deepest entry is the active container.
    stack: List[tuple] = [(-1, root)]

    for index, (indent, content) in enumerate(lines):
        while len(stack) > 1 and indent <= stack[-1][0]:
            stack.pop()
        container = stack[-1][1]

        if content.startswith("- "):
            if isinstance(container, list):
                container.append(_parse_inline(content[2:]))
            continue

        if ":" not in content:
            continue

        key, _, rest = content.partition(":")
        key, rest = key.strip(), rest.strip()

        if rest:
            container[key] = _parse_inline(rest)
            continue

        # Look ahead: the first deeper line decides mapping or sequence.
        child: Any = {}
        for next_indent, next_content in lines[index + 1:]:
            if next_indent <= indent:
                break
            if next_content.startswith("- "):
                child = []
            break
        container[key] = child
        stack.append((indent, child))

    return root


def _strip_comment(line: str) -> str:
    """Remove a trailing comment, leaving ``#`` inside quotes alone."""
    out, quote = [], None
    for ch in line:
        if quote:
            if ch == quote:
                quote = None
        elif ch in "\"'":
            quote = ch
        elif ch == "#":
            break
        out.append(ch)
    return "".join(out)


@lru_cache(maxsize=4)
def load_config(path: Union[str, Path, None] = None) -> Dict[str, Any]:
    """Load and cache the configuration.

    Args:
        path: Override the config location. Defaults to ``config.yaml``
            beside the package, or ``$MESA_CONFIG`` when set.

    Returns:
        The parsed configuration as nested dictionaries.

    Raises:
        FileNotFoundError: The configuration file does not exist. Failing
            loudly is correct: a service running on silent defaults is
            worse than one that refuses to start.
    """
    resolved = Path(path or os.environ.get("MESA_CONFIG") or DEFAULT_CONFIG_PATH)
    if not resolved.exists():
        raise FileNotFoundError(f"configuration not found at {resolved}")
    config = _parse_yaml(resolved.read_text(encoding="utf-8"))
    logger.debug("configuration loaded from %s", resolved)
    return config


def configure_logging(level: str = None) -> None:
    """Set up logging once, at the level the configuration asks for.

    Secrets and proprietary payloads are never logged anywhere in this
    codebase; see ``mesa/mcp/client.py`` for how tokens are handled.
    """
    resolved = level or load_config().get("app", {}).get("log_level", "INFO")
    logging.basicConfig(
        level=getattr(logging, str(resolved).upper(), logging.INFO),
        format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
        datefmt="%H:%M:%S",
    )
