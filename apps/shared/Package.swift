// swift-tools-version:5.9
import PackageDescription

// Code shared by the reader apps: the Mac app (../mac) and the iPad app (../ipad).
let package = Package(
    name: "CCRelayKit",
    platforms: [.macOS(.v13), .iOS(.v16)],
    products: [
        .library(name: "CCRelayKit", targets: ["CCRelayKit"]),
    ],
    targets: [
        .target(name: "CCRelayKit"),
    ],
    swiftLanguageVersions: [.v5]
)
