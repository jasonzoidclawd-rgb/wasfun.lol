#!/bin/bash
# The macOS account the project lead's model runs as. Run once from Jason's account
# (safe to re-run):
#
#   sudo bash deploy/mac-mini/setup-lead-user.sh
#
# What it does, and nothing else:
#  - creates the hidden user wasfunlead with its own group (not staff, so Jason's home,
#    which staff may read, is closed to it), no password, no login shell, home
#    /Users/wasfunlead readable only by itself
#  - creates /opt/wasfunlead/bin, owned by Jason, so the lead cannot change the script
#    that runs it; copies lead-run.sh and project-lead.sb there
#  - adds /etc/sudoers.d/wasfunlead: Jason's account, and only it, may start that one
#    script as wasfunlead without a password (checked with visudo before it is installed)
#  - puts wasfunlead on cron.deny and at.deny, so a run cannot leave a scheduled job
#  - installs this checkout's project-lead.sh and project_lead.py as the lead's check
# Undo: sudo rm /etc/sudoers.d/wasfunlead; sudo dscl . -delete /Users/wasfunlead;
# sudo dscl . -delete /Groups/wasfunlead; sudo rm -rf /Users/wasfunlead /opt/wasfunlead
# After an undo the lead stops (its check exits 7, "account is not set up") until this is
# run again; the wasfunlead lines in cron.deny and at.deny stay and do nothing.
# Note: run from a checkout that is not main, this installs that checkout's lead-run.sh,
# project-lead.sb, project-lead.sh and project_lead.py; the lead's first check after the
# branch merges replaces them with main's.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "run with sudo: sudo bash $0" >&2; exit 1; }
OWNER=${SUDO_USER:-}
[ -n "$OWNER" ] && [ "$OWNER" != root ] || { echo "run with sudo from Jason's account" >&2; exit 1; }
U=wasfunlead
LH=/Users/$U
BIN=/opt/wasfunlead/bin
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

# a user and group half made by an earlier run that stopped: remove them and start over
if ! dscl . -read "/Users/$U" UniqueID >/dev/null 2>&1 || ! dscl . -read "/Users/$U" PrimaryGroupID >/dev/null 2>&1 \
  || ! dscl . -read "/Groups/$U" PrimaryGroupID >/dev/null 2>&1; then
  dscl . -delete "/Users/$U" 2>/dev/null || true
  dscl . -delete "/Groups/$U" 2>/dev/null || true
fi
if ! dscl . -read "/Users/$U" >/dev/null 2>&1; then
  used=$( { dscl . -list /Users UniqueID; dscl . -list /Groups PrimaryGroupID; } | awk '{print $2}')
  id=""
  for n in $(seq 400 499); do
    if ! grep -qx "$n" <<<"$used"; then id=$n; break; fi
  done
  [ -n "$id" ] || { echo "no free id between 400 and 499" >&2; exit 1; }
  dscl . -create "/Groups/$U"
  dscl . -create "/Groups/$U" PrimaryGroupID "$id"
  dscl . -create "/Groups/$U" RealName "wasfun.lol project lead"
  dscl . -create "/Users/$U"
  dscl . -create "/Users/$U" UniqueID "$id"
  dscl . -create "/Users/$U" PrimaryGroupID "$id"
  dscl . -create "/Users/$U" UserShell /usr/bin/false
  dscl . -create "/Users/$U" NFSHomeDirectory "$LH"
  dscl . -create "/Users/$U" RealName "wasfun.lol project lead"
  dscl . -create "/Users/$U" Password '*'
  dscl . -create "/Users/$U" IsHidden 1
  echo "created user $U with id $id"
fi
gid=$(dscl . -read "/Users/$U" PrimaryGroupID | awk '{print $2}')
[ "$gid" != 20 ] || { echo "$U is in staff; refusing" >&2; exit 1; }
[ "$(dscl . -read "/Groups/$U" PrimaryGroupID | awk '{print $2}')" = "$gid" ] \
  || { echo "group $U does not match the user's group; refusing" >&2; exit 1; }
if dsmemberutil checkmembership -U "$U" -G staff | grep -q 'is a member'; then
  echo "$U is in staff; refusing" >&2; exit 1
fi

install -d -m 0700 -o "$U" -g "$gid" "$LH"
install -d -m 0755 -o root -g wheel /opt/wasfunlead
install -d -m 0755 -o "$OWNER" -g wheel "$BIN"
install -m 0755 -o "$OWNER" -g wheel "$HERE/lead-run.sh" "$BIN/lead-run.sh"
install -m 0644 -o "$OWNER" -g wheel "$HERE/project-lead.sb" "$BIN/project-lead.sb"

for f in /usr/lib/cron/cron.deny /usr/lib/cron/at.deny; do
  touch "$f"; grep -qx "$U" "$f" || echo "$U" >> "$f"
done

tmp=$(mktemp)
printf '%s ALL=(%s) NOPASSWD: %s\n' "$OWNER" "$U" "$BIN/lead-run.sh" > "$tmp"
visudo -cqf "$tmp" || { rm -f "$tmp"; echo "sudoers line failed visudo; nothing installed" >&2; exit 1; }
install -m 0440 -o root -g wheel "$tmp" /etc/sudoers.d/wasfunlead
rm -f "$tmp"

# the lead's check script, as Jason (its launchd agent already points here)
OH=$(dscl . -read "/Users/$OWNER" NFSHomeDirectory | awk '{print $2}')
if [ -d "$OH/.wasfun-lead/bin" ]; then
  install -m 0755 -o "$OWNER" -g staff "$HERE/project-lead.sh" "$OH/.wasfun-lead/bin/project-lead.sh"
  install -m 0644 -o "$OWNER" -g staff "$HERE/../../scripts/project_lead.py" "$OH/.wasfun-lead/bin/project_lead.py"
fi
echo "done. Check it: bash $HERE/setup-project-lead.sh --probe"
