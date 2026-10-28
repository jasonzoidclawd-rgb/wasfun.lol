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

if ! command -v rustup >/dev/null; then
  echo "installing rustup for $(id -un)"
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --no-modify-path
fi
rustup toolchain install stable --profile minimal
rustup target add "$TARGET"

if ! command -v cargo-xwin >/dev/null; then
  cargo install --locked cargo-xwin
fi

echo "ready:"
rustc --version
cargo xwin --version
makensis -VERSION
echo
clang-cl --version | head -n 1
lld-link --version
