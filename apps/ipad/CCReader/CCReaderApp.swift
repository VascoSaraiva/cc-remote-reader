import SwiftUI

// iPad reader app. Opens from the website's ccreader:// link, asks for the address PIN, waits for
// the card, relays it to the service (CCRelayKit), then sends the user back to the browser.

@main
struct CCReaderApp: App {
    @StateObject private var model = ReadModel()

    var body: some Scene {
        WindowGroup {
            ReadView(model: model)
                .onOpenURL { model.open($0) }
        }
    }
}
