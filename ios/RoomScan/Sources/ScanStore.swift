import Foundation
import UIKit

struct ScanSummary: Identifiable {
    let id: String
    let url: URL
    let meta: [String: Any]
    var counts: [String: Int] { meta["counts"] as? [String: Int] ?? [:] }
    var scanSeconds: Double { meta["scanSeconds"] as? Double ?? 0 }
    var frameCount: Int {
        if let c = counts["frames"] { return c }
        return (meta["frames"] as? [Any])?.count ?? 0
    }
}

enum ScanStore {
    static var root: URL {
        let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        let dir = docs.appendingPathComponent("scans", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static func list() -> [ScanSummary] {
        let dirs = (try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []
        return dirs.compactMap { dir in
            guard let data = try? Data(contentsOf: dir.appendingPathComponent("meta.json")),
                  let meta = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
            return ScanSummary(id: dir.lastPathComponent, url: dir, meta: meta)
        }.sorted { $0.id > $1.id }
    }

    static func deviceModel() -> String {
        var info = utsname()
        uname(&info)
        return withUnsafePointer(to: &info.machine) {
            $0.withMemoryRebound(to: CChar.self, capacity: 1) { String(cString: $0) }
        }
    }

    /// Streams multipart POST of every file in the scan folder to a temporary file
    /// (constant RAM even for 250 high-res frames) and uploads via URLSession.
    static func upload(_ scan: ScanSummary, to endpoint: URL) async throws -> String {
        let boundary = "rs-\(UUID().uuidString)"
        let tempURL = FileManager.default.temporaryDirectory.appendingPathComponent("upload_\(UUID().uuidString).bin")
        FileManager.default.createFile(atPath: tempURL.path, contents: nil)
        defer { try? FileManager.default.removeItem(at: tempURL) }

        let fh = try FileHandle(forWritingTo: tempURL)
        func writeStr(_ s: String) throws {
            if let d = s.data(using: .utf8) { try fh.write(contentsOf: d) }
        }

        try writeStr("--\(boundary)\r\nContent-Disposition: form-data; name=\"scanId\"\r\n\r\n\(scan.id)\r\n")
        let fm = FileManager.default
        let enumerator = fm.enumerator(at: scan.url, includingPropertiesForKeys: [.isRegularFileKey])
        var fileCount = 0
        while let file = enumerator?.nextObject() as? URL {
            guard (try? file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true,
                  let data = try? Data(contentsOf: file, options: .mappedIfSafe) else { continue }
            let rel = file.path.replacingOccurrences(of: scan.url.path + "/", with: "")
            try writeStr("--\(boundary)\r\nContent-Disposition: form-data; name=\"files\"; filename=\"\(rel)\"\r\n")
            try writeStr("Content-Type: application/octet-stream\r\n\r\n")
            try fh.write(contentsOf: data)
            try writeStr("\r\n")
            fileCount += 1
        }
        try writeStr("--\(boundary)--\r\n")
        try fh.close()

        let totalBytes = (try? fm.attributesOfItem(atPath: tempURL.path)[.size] as? NSNumber)?.doubleValue ?? 0
        var req = URLRequest(url: endpoint, timeoutInterval: 180)
        req.httpMethod = "POST"
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")

        let started = Date()
        let (data, resp) = try await URLSession.shared.upload(for: req, fromFile: tempURL)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        let text = String(data: data, encoding: .utf8) ?? ""
        guard code == 200 else { throw ScanError.message("Server \(code): \(text.prefix(200))") }
        return String(format: "Sent %d files (%.1f MB) in %.1f s", fileCount, totalBytes / 1_000_000, Date().timeIntervalSince(started))
    }

    static func ping(_ endpoint: URL) async -> String {
        var comps = URLComponents(url: endpoint, resolvingAgainstBaseURL: false)!
        comps.path = "/api/ping"
        let started = Date()
        do {
            let (_, resp) = try await URLSession.shared.data(for: URLRequest(url: comps.url!, timeoutInterval: 6))
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            return String(format: "HTTP %d in %.0f ms", code, Date().timeIntervalSince(started) * 1000)
        } catch {
            return "Not reachable: \(error.localizedDescription)"
        }
    }
}
