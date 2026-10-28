#!/usr/bin/env bash
# One-time setup so the Mac mini's CI user can cross-compile the Windows
# overlay (.github/workflows/release-overlay.yml). Idempotent: safe to rerun.
#
# Homebrew belongs to the owner's account, so its formulas are installed from
# there; the Rust toolchain and cargo-xwin live in the `ci` user's home.
# From the owner's account on the Mac mini:
#
#   brew install nsis llvm lld
#   cd /tmp && git -C ~/Desktop/wasfun.lol show origin/main:scripts/setup-overlay-cross-build.sh | sudo -u ci -H bash
#
# cargo-xwin downloads the Microsoft CRT and Windows SDK (~1.1 GB, under
# Microsoft's license) on the first build, into ~/Library/Caches/cargo-xwin.

set -euo pipefail

# sudo keeps the caller's working directory, which `ci` cannot read; rustup and
# cargo refuse to start there ("Could not locate working directory").
cd "$HOME"

TARGET=x86_64-pc-windows-msvc
unset CARGO_HOME RUSTUP_HOME
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/opt/homebrew/opt/llvm/bin:/opt/homebrew/opt/lld/bin:$PATH"

echo "user: $(id -un)"
missing=""
for tool in makensis clang-cl lld-link; do
  command -v "$tool" >/dev/null || missing="$missing $tool"
done
if [ -n "$missing" ]; then
  echo "missing from Homebrew:$missing. From the owner's account run: brew install nsis llvm lld" >&2
  exit 1
fi

# The release workflow only looks in ~/.cargo/bin, so a rustup or cargo-xwin
# found elsewhere on PATH does not count (on Oct 28 one did, and the release
# then found no Rust at all).
for tool in rustup cargo-xwin; do
  found="$(command -v "$tool" || true)"
  [ -n "$found" ] && [ "$found" != "$HOME/.cargo/bin/$tool" ] && echo "note: ignoring $tool at $found"
done
if [ ! -x "$HOME/.cargo/bin/rustup" ]; then
  echo "installing rustup for $(id -un) into $HOME/.cargo"
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs |
    env -u CARGO_HOME -u RUSTUP_HOME sh -s -- -y --profile minimal --no-modify-path
fi
"$HOME/.cargo/bin/rustup" toolchain install stable --profile minimal
"$HOME/.cargo/bin/rustup" target add "$TARGET"

if [ ! -x "$HOME/.cargo/bin/cargo-xwin" ]; then
  "$HOME/.cargo/bin/cargo" install --locked cargo-xwin
fi

echo "ready:"
ls "$HOME/.cargo/bin/rustup" "$HOME/.cargo/bin/cargo-xwin"
"$HOME/.cargo/bin/rustup" target list --installed | grep -x "$TARGET"
rustc --version
cargo xwin --version
makensis -VERSION
echo
clang-cl --version | head -n 1
lld-link --version
