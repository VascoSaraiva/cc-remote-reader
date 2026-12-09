import Foundation
@preconcurrency import Dispatch
import Network

/// Connection to the CC reader service's relay socket (TLS in production, plain TCP on loopback for
/// local tests), after a one-time token frame.
///
/// Every message, both ways, is a 2-byte big-endian length followed by that many bytes (the vpcd
/// protocol). A 1-byte message from the server is a control code: 0 power off, 1 power on,
/// 2 reset, 4 send ATR. Anything longer is a command APDU, answered with the response APDU.

final class RelayConnection {
    enum Message {
        case powerOff, powerOn, reset, getATR
        case apdu(Data)
    }

    enum Failure: Error, CustomStringConvertible {
        case connect(String), closed, idle, io(String)
        var description: String {
            switch self {
            case .connect(let s): return "Não foi possível ligar ao servidor de leitura: \(s)"
            case .closed: return "O servidor de leitura fechou a ligação."
            case .idle: return "Sem resposta do servidor de leitura durante 60 segundos."
            case .io(let s): return "Erro de rede: \(s)"
            }
        }
    }

    private let connection: NWConnection
    private let queue = DispatchQueue(label: "ccreader.relay")
    private let idleTimeout: TimeInterval

    init(host: String, port: UInt16, tls: Bool, idleTimeout: TimeInterval = 60) {
        let tcp = NWProtocolTCP.Options()
        tcp.noDelay = true
        let parameters = tls ? NWParameters(tls: NWProtocolTLS.Options(), tcp: tcp) : NWParameters(tls: nil, tcp: tcp)
        connection = NWConnection(host: NWEndpoint.Host(host), port: NWEndpoint.Port(rawValue: port)!, using: parameters)
        self.idleTimeout = idleTimeout
    }

    deinit { connection.cancel() }

    func open() async throws {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            var resumed = false
            let resume: (Result<Void, Error>) -> Void = { result in
                guard !resumed else { return }
                resumed = true
                continuation.resume(with: result)
            }
            connection.stateUpdateHandler = { state in
                switch state {
                case .ready: resume(.success(()))
                case .failed(let error): resume(.failure(Failure.connect(error.localizedDescription)))
                case .waiting(let error): resume(.failure(Failure.connect(error.localizedDescription)))
                case .cancelled: resume(.failure(Failure.closed))
                default: break
                }
            }
            connection.start(queue: queue)
            queue.asyncAfter(deadline: .now() + 15) { resume(.failure(Failure.connect("tempo esgotado"))) }
        }
    }

    func close() { connection.cancel() }

    func send(_ data: Data) async throws {
        let framed = Data([UInt8(data.count >> 8), UInt8(data.count & 0xFF)]) + data
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            connection.send(content: framed, completion: .contentProcessed { error in
                if let error { continuation.resume(throwing: Failure.io(error.localizedDescription)) }
                else { continuation.resume() }
            })
        }
    }

    func receive() async throws -> Message {
        let header = try await readExactly(2)
        let length = Int(header[0]) << 8 | Int(header[1])
        let body = try await readExactly(length)
        if length == 1 {
            switch body[0] {
            case 0: return .powerOff
            case 1: return .powerOn
            case 2: return .reset
            case 4: return .getATR
            default: throw Failure.io("código de controlo desconhecido \(body[0])")
            }
        }
        return .apdu(body)
    }

    private func readExactly(_ count: Int) async throws -> Data {
        var buffer = Data()
        while buffer.count < count {
            buffer += try await readChunk(max: count - buffer.count)
        }
        return buffer
    }

    private func readChunk(max: Int) async throws -> Data {
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Data, Error>) in
            var resumed = false
            let resume: (Result<Data, Error>) -> Void = { result in
                guard !resumed else { return }
                resumed = true
                continuation.resume(with: result)
            }
            let idle = DispatchWorkItem { [connection] in
                resume(.failure(Failure.idle))
                connection.cancel()
            }
            queue.asyncAfter(deadline: .now() + idleTimeout, execute: idle)
            connection.receive(minimumIncompleteLength: 1, maximumLength: max) { data, _, isComplete, error in
                idle.cancel()
                if let data, !data.isEmpty { resume(.success(data)) }
                else if let error { resume(.failure(Failure.io(error.localizedDescription))) }
                else { resume(.failure(Failure.closed)) } // nothing more will come
            }
        }
    }
}
