import CCRelayKit
import CryptoTokenKit
import UIKit

@MainActor
final class ReadModel: ObservableObject {
    enum Step: Equatable {
        case idle // opened without a link
        case pin
        case waitingForCard
        case reading
        case done
        case failed(String)
    }

    @Published private(set) var step: Step = .idle
    @Published var pin = ""
    @Published private(set) var pinError: String?

    private var session: ReadSession?
    private var task: Task<Void, Never>?

    func open(_ link: URL) {
        // A card reading in progress keeps going; otherwise a new link starts over.
        guard step != .waitingForCard, step != .reading else { return }
        pin = ""
        pinError = nil
        do {
            session = try ReadSession(link: link)
            step = .pin
        } catch {
            session = nil
            step = .failed("\(error)")
        }
    }

    func start() {
        guard step == .pin, let session else { return }
        guard PinSwap.isValid(pin) else {
            pinError = "O PIN da morada tem de ter entre 4 e 8 algarismos."
            return
        }
        let typed = pin
        pin = ""
        self.session = nil // the link's token works once
        step = .waitingForCard
        task = Task { await read(session, pin: typed) }
    }

    func cancel() {
        switch step {
        case .pin:
            session = nil
            pin = ""
            step = .failed("Leitura cancelada.")
        case .waitingForCard:
            task?.cancel()
        default:
            break
        }
    }

    private func read(_ session: ReadSession, pin: String) async {
        // Keep the screen on, and finish the card reading if the user switches back to the browser mid-way.
        let app = UIApplication.shared
        app.isIdleTimerDisabled = true
        var background = UIBackgroundTaskIdentifier.invalid
        background = app.beginBackgroundTask(withName: "CC read") {
            app.endBackgroundTask(background)
            background = .invalid
        }
        defer {
            app.isIdleTimerDisabled = false
            if background != .invalid { app.endBackgroundTask(background) }
        }

        do {
            let card = try await waitForCard()
            step = .reading
            try await CardRelay(card: card, pin: pin).run(session: session)
            step = .done // the page shows the result
        } catch is CancellationError {
            step = .failed("Leitura cancelada.")
        } catch {
            step = .failed("\(error)")
        }
    }

    /// Unlike the Mac app, waits for the reader and card to be plugged in.
    private func waitForCard() async throws -> TKSmartCard {
        while true {
            do {
                return try await CardRelay.findCard()
            } catch CardRelay.Failure.noCard {
                try await Task.sleep(nanoseconds: 1_000_000_000)
            }
        }
    }
}
