// capshelper: reads or sets the macOS Caps Lock state through IOKit (IOHIDGet/SetModifierLockState).
// Usage: capshelper get | on | off | toggle
// Prints the resulting state as 0 or 1. Exit code 2 if the HID system could not be opened.
import Foundation
import IOKit
import IOKit.hid

func connect() -> io_connect_t {
    let service = IOServiceGetMatchingService(kIOMainPortDefault, IOServiceMatching(kIOHIDSystemClass))
    if service == 0 { return 0 }
    var conn: io_connect_t = 0
    let kr = IOServiceOpen(service, mach_task_self_, UInt32(kIOHIDParamConnectType), &conn)
    IOObjectRelease(service)
    return kr == KERN_SUCCESS ? conn : 0
}

let arg = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "get"
let conn = connect()
if conn == 0 { print("error"); exit(2) }
var state = false
IOHIDGetModifierLockState(conn, Int32(kIOHIDCapsLockState), &state)
if arg == "toggle" || arg == "on" || arg == "off" {
    let next = arg == "toggle" ? !state : (arg == "on")
    let kr = IOHIDSetModifierLockState(conn, Int32(kIOHIDCapsLockState), next)
    if kr != KERN_SUCCESS { print("error"); IOServiceClose(conn); exit(3) }
    state = next
}
IOServiceClose(conn)
print(state ? "1" : "0")
