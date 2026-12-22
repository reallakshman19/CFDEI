"""Same identifier grammar as the connected request schema; no auth/storage dependencies."""
IDENTIFIER = r"^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$"
PATCH = r"^[A-Za-z_][A-Za-z0-9_]{0,95}$"
STL_ID = r"^[0-9a-f]{32}\.stl$"
