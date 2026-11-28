import RoomPlan
import SwiftUI

@main
struct RoomScanApp: App {
    var body: some Scene {
        WindowGroup { ContentView() }
    }
}

struct CaptureScreen: UIViewControllerRepresentable {
    let onFinish: (Result<URL, Error>) -> Void
    func makeUIViewController(context: Context) -> CaptureViewController {
        let vc = CaptureViewController()
        vc.onFinish = onFinish
        return vc
    }
    func updateUIViewController(_ vc: CaptureViewController, context: Context) {}
}

struct ContentView: View {
    @AppStorage("endpoint") private var endpoint = "http://YOUR-MAC-IP:8791/api/scan"
    @State private var scans: [ScanSummary] = ScanStore.list()
    @State private var capturing = false
    @State private var message = ""
    @State private var busy = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button {
                        capturing = true
                    } label: {
                        Label("New scan", systemImage: "camera.metering.matrix")
                            .font(.headline)
                    }
                    .disabled(!RoomCaptureSession.isSupported)
                    if !RoomCaptureSession.isSupported {
                        Text("This device has no LiDAR.").foregroundStyle(.red)
                    }
                }
                Section("Computer") {
                    TextField("Upload URL", text: $endpoint)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .font(.footnote.monospaced())
                    Button("Test connection") { run { await ScanStore.ping(url) } }
                }
                if !message.isEmpty {
                    Section { Text(message).font(.footnote) }
                }
                Section("Scans") {
                    ForEach(scans) { scan in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(scan.id).font(.footnote.monospaced())
                            Text(summary(scan)).font(.caption).foregroundStyle(.secondary)
                            Button("Send to computer") {
                                run {
                                    do { return try await ScanStore.upload(scan, to: url) }
                                    catch { return "Upload failed: \(error.localizedDescription)" }
                                }
                            }
                            .font(.caption)
                        }
                    }
                }
            }
            .navigationTitle("RoomScan")
            .disabled(busy)
        }
        .fullScreenCover(isPresented: $capturing) {
            CaptureScreen { result in
                capturing = false
                scans = ScanStore.list()
                switch result {
                case .success(let dir):
                    message = "Saved \(dir.lastPathComponent). Sending…"
                    if let scan = scans.first(where: { $0.url.lastPathComponent == dir.lastPathComponent }) {
                        run {
                            do { return try await ScanStore.upload(scan, to: url) }
                            catch { return "Saved on phone. Upload failed: \(error.localizedDescription)" }
                        }
                    }
                case .failure(let error):
                    message = error.localizedDescription
                }
            }
            .ignoresSafeArea()
        }
    }

    private var url: URL { URL(string: endpoint) ?? URL(string: "http://127.0.0.1")! }

    private func summary(_ s: ScanSummary) -> String {
        let c = s.counts
        return String(format: "%.0f s · %d photos · walls %d · doors %d · objects %d",
                      s.scanSeconds, s.frameCount, c["walls"] ?? 0, c["doors"] ?? 0, c["objects"] ?? 0)
    }

    private func run(_ work: @escaping () async -> String) {
        busy = true
        Task {
            let text = await work()
            await MainActor.run {
                message = text
                busy = false
            }
        }
    }
}
