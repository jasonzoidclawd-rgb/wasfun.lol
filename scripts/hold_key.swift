// Hold one key for a number of seconds (macOS), for replay_clips.py --hold-key.
//
// In a League replay, holding C with a champion selected shows that champion's
// full stats panel (owner, 2026-11-21). The key goes to the frontmost app, which
// during a recording is the replay. Usage: hold_key <virtual keycode> <seconds>
// (C is keycode 8). Needs Accessibility permission for the calling process.
import ApplicationServices
import Foundation

let args = CommandLine.arguments
guard args.count == 3, let code = UInt16(args[1]), let seconds = Double(args[2]) else {
    FileHandle.standardError.write("usage: hold_key <keycode> <seconds>\n".data(using: .utf8)!)
    exit(2)
}
guard AXIsProcessTrusted() else {
    FileHandle.standardError.write("no Accessibility permission: the key would be dropped\n".data(using: .utf8)!)
    exit(3)
}
let source = CGEventSource(stateID: .hidSystemState)
func post(_ down: Bool, repeatFlag: Bool) {
    let event = CGEvent(keyboardEventSource: source, virtualKey: code, keyDown: down)
    if repeatFlag { event?.setIntegerValueField(.keyboardEventAutorepeat, value: 1) }
    event?.post(tap: .cghidEventTap)
}
post(true, repeatFlag: false)
let end = Date().addingTimeInterval(seconds)
usleep(500_000)
while Date() < end {
    post(true, repeatFlag: true)  // what a held physical key sends
    usleep(33_000)
}
post(false, repeatFlag: false)
