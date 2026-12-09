import Foundation

/// Swaps the server's placeholder address PIN for the real one, typed on this device, and keeps
/// the server away from the card's other PINs.
///
/// The server-side SDK verifies the address PIN (reference 0x83) with a placeholder, because the
/// real PIN must never leave the device holding the card. Over the contact interface the card
/// takes VERIFY in clear: `00 20 00 83 08 <PIN as ASCII digits, padded with FF to 8 bytes>`.

public enum PinSwap {
    public static let addressPinRef: UInt8 = 0x83

    public enum Action: Equatable {
        case forward(Data)
        case replyLocally(Data)
    }

    static let refused = Data([0x69, 0x82]) // security status not satisfied

    public static func apply(to apdu: Data, pin: String?) -> Action {
        let b = [UInt8](apdu)
        guard b.count >= 4, b[0] & 0x0C == 0 else {
            return .forward(apdu)
        }

        let hasData = !(b.count == 4 || (b.count == 5 && b[4] == 0x00))

        switch b[1] {
        case 0x20 where b[2] == 0x00 && b[3] == addressPinRef:
            guard hasData else { return .forward(apdu) }
            guard b[0] == 0x00, let pin = pin, let encoded = encode(pin) else { return .replyLocally(refused) }
            return .forward(Data([0x00, 0x20, 0x00, addressPinRef, 0x08]) + encoded)
        case 0x20:
            return hasData ? .replyLocally(refused) : .forward(apdu)
        case 0x24, 0x2C:
            return .replyLocally(refused)
        default:
            return .forward(apdu)
        }
    }

    static func encode(_ pin: String) -> Data? {
        guard (4...8).contains(pin.count), pin.allSatisfy({ $0.isASCII && $0.isNumber }) else { return nil }
        var bytes = [UInt8](pin.utf8)
        bytes += [UInt8](repeating: 0xFF, count: 8 - bytes.count)
        return Data(bytes)
    }

    public static func isValid(_ pin: String) -> Bool { encode(pin) != nil }
}
