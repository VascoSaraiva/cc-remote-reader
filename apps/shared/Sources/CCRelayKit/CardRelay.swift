import CryptoTokenKit
import Foundation

/// Relays card commands between the service's virtual reader and the real card, without
/// interpreting them, except for the address PIN swap.

public final class CardRelay {
    public enum Failure: Error, CustomStringConvertible {
        case noReaderAccess, noCard, session(String), transmit(String)
        public var description: String {
            switch self {
            case .noReaderAccess: return "Sem acesso aos leitores de cartões."
            case .noCard: return "Nenhum cartão encontrado. Insira o Cartão de Cidadão no leitor."
            case .session(let s): return "Não foi possível abrir o cartão: \(s)"
            case .transmit(let s): return "Falha na comunicação com o cartão: \(s)"
            }
        }
    }

    /// Sent by the server worker when it's done (CLA FF: never a valid card command).
    static let endOfRead = Data([0xFF, 0xEE, 0x00, 0x00])

    private let card: TKSmartCard
    private let pin: String?
    private let log: (String) -> Void

    public init(card: TKSmartCard, pin: String?, log: @escaping (String) -> Void = { _ in }) {
        self.card = card
        self.pin = pin
        self.log = log
    }

    /// First reader slot holding a card, skipping names that contain `excluding` (e.g. the virtual reader itself).
    public static func findCard(excluding: [String] = ["Virtual PCD"]) async throws -> TKSmartCard {
        guard let manager = TKSmartCardSlotManager.default else { throw Failure.noReaderAccess }
        for name in manager.slotNames where !excluding.contains(where: { name.contains($0) }) {
            guard let slot = await manager.getSlot(withName: name), slot.state == .validCard,
                  let card = slot.makeSmartCard() else { continue }
            return card
        }
        throw Failure.noCard
    }

    /// Passes the service's commands to the card until the card reading is done. Returns the number
    /// of APDUs relayed.
    @discardableResult
    public func run(session: ReadSession) async throws -> Int {
        guard try await card.beginSession() else { throw Failure.session("beginSession returned false") }
        defer { card.endSession() }

        let atr = card.slot.atr?.bytes ?? Data()
        let server = try await session.connect()
        defer { server.close() }
        log("connected, card ATR \(atr.hex)")

        var count = 0
        while true {
            let message: RelayConnection.Message
            do {
                message = try await server.receive()
            } catch RelayConnection.Failure.closed {
                log("server closed the connection after \(count) APDUs")
                return count
            }
            switch message {
            case .powerOn, .powerOff, .reset:
                continue // the card stays powered for the whole session
            case .getATR:
                try await server.send(atr)
            case .apdu(let command) where command == CardRelay.endOfRead:
                try await server.send(Data([0x90, 0x00]))
                log("server finished after \(count) APDUs")
                return count
            case .apdu(let command):
                count += 1
                switch PinSwap.apply(to: command, pin: pin) {
                case .replyLocally(let response):
                    log("> \(command.prefix(4).hex) … refused locally") // header only: the data may be a PIN guess
                    try await server.send(response)
                case .forward(let toCard):
                    let isPinVerify = toCard.count > 5 && toCard[0] == 0x00 && toCard[1] == 0x20 && toCard[3] == PinSwap.addressPinRef
                    log("> \(isPinVerify ? "00 20 00 83 08 <PIN hidden>" : toCard.hex)")
                    let response: Data
                    do {
                        response = try await card.transmit(toCard)
                    } catch {
                        throw Failure.transmit(error.localizedDescription)
                    }
                    log("< \(response.count > 2 ? "\(response.count - 2) bytes " : "")\(response.suffix(2).hex)")
                    try await server.send(response)
                }
            }
        }
    }
}

extension Data {
    var hex: String { map { String(format: "%02X", $0) }.joined(separator: " ") }
}
