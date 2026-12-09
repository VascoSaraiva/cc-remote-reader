import Foundation

/// A card reading requested by the website through `ccreader://read?relay=tls://cc.example.com:35990&token=…`.
/// Only hosts built into the app are accepted.

public struct ReadSession {
    
    public static var allowedRelayHosts: Set<String> = {
        let hosts = Bundle.main.object(forInfoDictionaryKey: "CCRelayHosts") as? String ?? ""
        return Set(hosts.lowercased().split(whereSeparator: { $0 == " " || $0 == "," }).map(String.init))
    }()
    static let loopbackHosts: Set<String> = ["127.0.0.1", "localhost", "::1"]

    public let host: String
    public let port: UInt16
    public let tls: Bool
    public let token: String

    public enum Failure: Error, CustomStringConvertible {
        case badLink, untrustedHost(String)
        public var description: String {
            switch self {
            case .badLink: return "O link da página de leitura está incompleto."
            case .untrustedHost(let host): return "Servidor de leitura não autorizado: \(host)."
            }
        }
    }

    public init(link: URL) throws {
        let items = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ name: String) -> String? { items.first { $0.name == name }?.value }
        guard link.scheme == "ccreader", link.host == "read",
              let relayString = value("relay"), let relay = URLComponents(string: relayString),
              let scheme = relay.scheme, ["tls", "tcp"].contains(scheme),
              let host = relay.host?.lowercased(), let port = relay.port, (1...65535).contains(port),
              let token = value("token"), token.range(of: "^[a-f0-9]{32}$", options: .regularExpression) != nil
        else { throw Failure.badLink }

        let tls = scheme == "tls"
        let trusted = tls ? Self.allowedRelayHosts.contains(host) : Self.loopbackHosts.contains(host)
        guard trusted else { throw Failure.untrustedHost(host) }

        self.host = host
        self.port = UInt16(port)
        self.tls = tls
        self.token = token
    }

    func connect() async throws -> RelayConnection {
        let connection = RelayConnection(host: host, port: port, tls: tls)
        try await connection.open()
        try await connection.send(Data(token.utf8))
        return connection
    }
}
