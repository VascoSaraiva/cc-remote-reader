// swift-tools-version:5.9
import PackageDescription

// Mac reader app: opens from the website's ccreader:// link (packaged by build.sh).
let package = Package(
    name: "CCReaderMac",
    platforms: [.macOS(.v13)],
    dependencies: [
        .package(path: "../shared"),
    ],
    targets: [
        .executableTarget(
            name: "CCReaderMac",
            dependencies: [.product(name: "CCRelayKit", package: "shared")],
            path: ".",
            exclude: ["build.sh", "ccreader.entitlements"],
            sources: ["main.swift"]
        ),
    ],
    swiftLanguageVersions: [.v5]
)
