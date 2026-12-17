#!/bin/bash
# Build "LOL 重播.app" in ~/Applications and make it the default app for .rofl files,
# so a double-click opens a replay through open_replay.sh. Run again after editing.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
app="$HOME/Applications/LOL 重播.app"
id="lol.wasfun.replay-opener"
uti="lol.wasfun.rofl"
mkdir -p "$HOME/Applications"
rm -rf "$app"

script="$(mktemp -d)/opener.applescript"
cat > "$script" <<'EOF'
on open theFiles
	set launcher to POSIX path of (path to resource "open_replay.sh")
	repeat with f in theFiles
		try
			do shell script "/bin/bash " & quoted form of launcher & " " & quoted form of POSIX path of f
		on error msg
			display dialog msg buttons {"好"} default button 1 with title "LOL 重播" with icon caution
		end try
	end repeat
end open

on run
	set folder to POSIX file ((POSIX path of (path to home folder)) & "Documents/League of Legends/Replays/")
	try
		set f to choose file with prompt "選一個 .rofl 重播檔" default location folder
	on error number -128
		return
	end try
	open {f}
end run
EOF
osacompile -o "$app" "$script"
cp "$here/open_replay.sh" "$app/Contents/Resources/open_replay.sh"

plist="$app/Contents/Info.plist"
pb() { /usr/libexec/PlistBuddy -c "$1" "$plist"; }
pb "Set :CFBundleIdentifier $id" 2>/dev/null || pb "Add :CFBundleIdentifier string $id"
pb "Delete :CFBundleDocumentTypes" 2>/dev/null || true
pb "Add :CFBundleDocumentTypes array"
pb "Add :CFBundleDocumentTypes:0 dict"
pb "Add :CFBundleDocumentTypes:0:CFBundleTypeName string 'League of Legends Replay'"
pb "Add :CFBundleDocumentTypes:0:CFBundleTypeRole string Viewer"
pb "Add :CFBundleDocumentTypes:0:LSHandlerRank string Owner"
pb "Add :CFBundleDocumentTypes:0:LSItemContentTypes array"
pb "Add :CFBundleDocumentTypes:0:LSItemContentTypes:0 string $uti"
pb "Add :UTExportedTypeDeclarations array"
pb "Add :UTExportedTypeDeclarations:0 dict"
pb "Add :UTExportedTypeDeclarations:0:UTTypeIdentifier string $uti"
pb "Add :UTExportedTypeDeclarations:0:UTTypeDescription string 'League of Legends Replay'"
pb "Add :UTExportedTypeDeclarations:0:UTTypeConformsTo array"
pb "Add :UTExportedTypeDeclarations:0:UTTypeConformsTo:0 string public.data"
pb "Add :UTExportedTypeDeclarations:0:UTTypeTagSpecification dict"
pb "Add :UTExportedTypeDeclarations:0:UTTypeTagSpecification:public.filename-extension array"
pb "Add :UTExportedTypeDeclarations:0:UTTypeTagSpecification:public.filename-extension:0 string rofl"
codesign --force --deep --sign - "$app"

/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
swift - "$uti" "$id" <<'EOF'
import Foundation
import CoreServices
let a = CommandLine.arguments
let status = LSSetDefaultRoleHandlerForContentType(a[1] as CFString, .all, a[2] as CFString)
if status != 0 { print("LSSetDefaultRoleHandlerForContentType failed: \(status)"); exit(1) }
EOF
# After a game crash macOS asks "reopen windows?" in a modal the game never shows,
# and every later launch hangs there with no window (seen 2026-12-18).
defaults write com.riotgames.LeagueofLegends.GameClient ApplePersistenceIgnoreState -bool YES
echo "installed $app as the default app for .rofl"
