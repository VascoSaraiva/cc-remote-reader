import AppKit
import CCRelayKit

// Mac reader app (same role as the iPad app). Opens from the website's ccreader:// link, asks for
// the address PIN, relays the card to the service, then quits.

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var handled = false

    func applicationWillFinishLaunching(_ notification: Notification) {
        NSAppleEventManager.shared().setEventHandler(
            self, andSelector: #selector(handleURL(_:reply:)),
            forEventClass: AEEventClass(kInternetEventClass), andEventID: AEEventID(kAEGetURL))
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // Opened directly instead of from the page: explain and quit.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [self] in
            if !handled {
                alert("Abra esta app a partir da página de leitura (botão \"Ler Cartão de Cidadão\").")
                NSApp.terminate(nil)
            }
        }
    }

    @objc func handleURL(_ event: NSAppleEventDescriptor, reply: NSAppleEventDescriptor) {
        guard !handled else { return }
        handled = true
        NSApp.activate(ignoringOtherApps: true)

        guard let string = event.paramDescriptor(forKeyword: keyDirectObject)?.stringValue,
              let url = URL(string: string) else { return finish("Link inválido.") }
        let session: ReadSession
        do { session = try ReadSession(link: url) } catch { return finish("\(error)") }
        guard let pin = askPin() else { return finish(nil) }

        Task {
            do {
                let card = try await CardRelay.findCard()
                try await CardRelay(card: card, pin: pin, log: { print($0) }).run(session: session)
                await MainActor.run { finish(nil) } // the page shows the result
            } catch {
                await MainActor.run { finish("\(error)") }
            }
        }
    }

    private func askPin() -> String? {
        let field = NSSecureTextField(frame: NSRect(x: 0, y: 0, width: 220, height: 24))
        let a = NSAlert()
        a.messageText = "PIN da morada"
        a.informativeText = "Introduza o PIN da morada do Cartão de Cidadão. O PIN fica neste dispositivo."
        a.accessoryView = field
        a.addButton(withTitle: "Ler cartão")
        a.addButton(withTitle: "Cancelar")
        a.window.initialFirstResponder = field
        while true {
            guard a.runModal() == .alertFirstButtonReturn else { return nil }
            if PinSwap.isValid(field.stringValue) { return field.stringValue }
            a.informativeText = "O PIN da morada tem de ter entre 4 e 8 algarismos."
        }
    }

    private func finish(_ error: String?) {
        if let error { alert(error) }
        NSApp.terminate(nil)
    }

    private func alert(_ text: String) {
        let a = NSAlert()
        a.messageText = "Leitura do Cartão de Cidadão"
        a.informativeText = text
        a.runModal()
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
