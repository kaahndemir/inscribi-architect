import ARKit
import CoreImage
import RoomPlan
import UIKit

/// Runs one RoomPlan capture with smart motion/angle keyframe photo sampling.
/// Saves per scan folder:
///   room.json      CapturedRoom (Codable) — walls, doors, windows, openings, objects, sections
///   raw.json       CapturedRoomData (unprocessed, can be re-processed later)
///   room.usdz      parametric export, room_mesh.usdz mesh export
///   frames/*.jpg   sharp ARKit-posed camera photos evenly distributed across the walk
///   meta.json      timings, device, counts, ambient lighting, frame poses (+ hero flags)
final class CaptureViewController: UIViewController, RoomCaptureViewDelegate, RoomCaptureSessionDelegate {
    var onFinish: ((Result<URL, Error>) -> Void)?

    private static let maxFrames = 250
    private static let jpegQuality: CGFloat = 0.85
    private static let minDistMeters: Float = 0.40
    private static let minRotRadians: Float = 16.0 * .pi / 180.0
    private static let minCooldownSec: TimeInterval = 0.45
    private static let heartbeatSec: TimeInterval = 3.5
    private static let maxLinearSpeedMps: Float = 1.45
    private static let maxAngularSpeedRadps: Float = 68.0 * .pi / 180.0

    private var captureView: RoomCaptureView!
    private let sessionConfig = RoomCaptureSession.Configuration()
    private var sampleTimer: Timer?
    private var scanDir: URL!
    private var framesDir: URL!
    private var frames: [[String: Any]] = []
    private var startedAt = Date()
    private var stoppedAt: Date?
    private let ciContext = CIContext()
    private let writeQueue = DispatchQueue(label: "roomscan.write", qos: .userInitiated)
    private var finished = false
    private let status = UILabel()
    private var snapButton: UIButton!

    // Motion & keyframe state
    private var lastTickTransform: simd_float4x4?
    private var lastTickTime: TimeInterval?
    private var lastSavedTransform: simd_float4x4?
    private var lastSavedTime: TimeInterval = -999

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        let stamp = ISO8601DateFormatter().string(from: Date())
            .replacingOccurrences(of: ":", with: "")
            .replacingOccurrences(of: "-", with: "")
        scanDir = ScanStore.root.appendingPathComponent("scan_\(stamp)", isDirectory: true)
        framesDir = scanDir.appendingPathComponent("frames", isDirectory: true)
        try? FileManager.default.createDirectory(at: framesDir, withIntermediateDirectories: true)

        captureView = RoomCaptureView(frame: view.bounds)
        captureView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        captureView.captureSession.delegate = self
        captureView.delegate = self
        view.addSubview(captureView)

        let done = makeButton(title: "Done", color: .systemBlue, action: #selector(doneTapped))
        let cancel = makeButton(title: "Cancel", color: .systemGray, action: #selector(cancelTapped))
        snapButton = makeButton(title: "Snap", color: .systemOrange, action: #selector(snapTapped))

        status.textColor = .white
        status.font = .monospacedDigitSystemFont(ofSize: 13, weight: .semibold)
        status.textAlignment = .center
        status.backgroundColor = UIColor.black.withAlphaComponent(0.55)
        status.layer.cornerRadius = 10
        status.clipsToBounds = true
        status.translatesAutoresizingMaskIntoConstraints = false
        status.text = " Ready · 0/\(Self.maxFrames) photos "
        view.addSubview(status)

        NSLayoutConstraint.activate([
            done.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -16),
            done.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
            done.widthAnchor.constraint(equalToConstant: 104),
            done.heightAnchor.constraint(equalToConstant: 50),

            snapButton.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -16),
            snapButton.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            snapButton.widthAnchor.constraint(equalToConstant: 104),
            snapButton.heightAnchor.constraint(equalToConstant: 50),

            cancel.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -16),
            cancel.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
            cancel.widthAnchor.constraint(equalToConstant: 104),
            cancel.heightAnchor.constraint(equalToConstant: 50),

            status.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
            status.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            status.widthAnchor.constraint(equalToConstant: 310),
            status.heightAnchor.constraint(equalToConstant: 30),
        ])
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard RoomCaptureSession.isSupported else {
            finish(.failure(ScanError.message("This device has no LiDAR / RoomPlan support.")))
            return
        }
        UIApplication.shared.isIdleTimerDisabled = true
        startedAt = Date()
        captureView.captureSession.run(configuration: sessionConfig)
        sampleTimer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            self?.evaluateAutoFrame()
        }
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        UIApplication.shared.isIdleTimerDisabled = false
    }

    private func makeButton(title: String, color: UIColor, action: Selector) -> UIButton {
        let b = UIButton(type: .system)
        b.setTitle(title, for: .normal)
        b.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
        b.setTitleColor(.white, for: .normal)
        b.backgroundColor = color
        b.layer.cornerRadius = 12
        b.translatesAutoresizingMaskIntoConstraints = false
        b.addTarget(self, action: action, for: .touchUpInside)
        view.addSubview(b)
        return b
    }

    // MARK: smart keyframe sampling (real photos + ARKit camera pose + lighting)

    private func evaluateAutoFrame() {
        guard stoppedAt == nil, frames.count < Self.maxFrames,
              let frame = captureView.captureSession.arSession.currentFrame else { return }

        let t = Date().timeIntervalSince(startedAt)
        let cur = frame.camera.transform

        // Filter out non-normal ARKit tracking states
        guard case .normal = frame.camera.trackingState else {
            status.text = String(format: " %.0f s · %d/%d · tracking… ", t, frames.count, Self.maxFrames)
            lastTickTransform = cur
            lastTickTime = t
            return
        }

        // Measure instantaneous camera speed to reject motion-blurred frames
        var tooFast = false
        if let prev = lastTickTransform, let prevT = lastTickTime {
            let dt = max(Float(t - prevT), 0.05)
            let linSpeed = Self.translationDelta(prev, cur) / dt
            let angSpeed = Self.rotationDeltaRad(prev, cur) / dt
            if linSpeed > Self.maxLinearSpeedMps || angSpeed > Self.maxAngularSpeedRadps {
                tooFast = true
            }
        }
        lastTickTransform = cur
        lastTickTime = t

        if tooFast {
            status.text = String(format: " %.0f s · %d/%d · slower ", t, frames.count, Self.maxFrames)
            return
        }

        let sinceLast = t - lastSavedTime
        guard sinceLast >= Self.minCooldownSec else { return }

        var shouldSave = false
        if let saved = lastSavedTransform {
            let dPos = Self.translationDelta(saved, cur)
            let dRot = Self.rotationDeltaRad(saved, cur)
            if dPos >= Self.minDistMeters || dRot >= Self.minRotRadians {
                shouldSave = true
            } else if sinceLast >= Self.heartbeatSec && (dPos >= 0.08 || dRot >= (5.0 * .pi / 180.0)) {
                shouldSave = true
            }
        } else {
            shouldSave = true
        }

        if shouldSave {
            saveFrame(frame, at: t, hero: false)
        } else {
            status.text = String(format: " %.0f s · %d/%d photos ", t, frames.count, Self.maxFrames)
        }
    }

    @objc private func snapTapped() {
        guard stoppedAt == nil, frames.count < Self.maxFrames,
              let frame = captureView.captureSession.arSession.currentFrame else { return }
        let t = Date().timeIntervalSince(startedAt)
        saveFrame(frame, at: t, hero: true)
        let feedback = UIImpactFeedbackGenerator(style: .medium)
        feedback.impactOccurred()
    }

    private func saveFrame(_ frame: ARFrame, at t: TimeInterval, hero: Bool) {
        let pb = frame.capturedImage
        let w = CVPixelBufferGetWidth(pb), h = CVPixelBufferGetHeight(pb)
        let ci = CIImage(cvPixelBuffer: pb)
        guard let cg = ciContext.createCGImage(ci, from: ci.extent) else { return }

        let idx = frames.count
        let name = String(format: "f%03d.jpg", idx)
        var entry: [String: Any] = [
            "file": "frames/\(name)",
            "t": t,
            "width": w,
            "height": h,
            "orientation": "landscapeRight-sensor",
            "hero": hero,
            "transform": Self.flat(frame.camera.transform),
            "intrinsics": Self.flat(frame.camera.intrinsics),
        ]
        if let light = frame.lightEstimate {
            entry["ambientIntensity"] = light.ambientIntensity
            entry["ambientColorTemperature"] = light.ambientColorTemperature
        }
        frames.append(entry)
        lastSavedTransform = frame.camera.transform
        lastSavedTime = t

        let url = framesDir.appendingPathComponent(name)
        let quality = Self.jpegQuality
        writeQueue.async {
            if let data = UIImage(cgImage: cg).jpegData(compressionQuality: quality) {
                try? data.write(to: url, options: .atomic)
            }
        }
        let tag = hero ? "★ HERO" : "photos"
        status.text = String(format: " %.0f s · %d/%d %@ ", t, frames.count, Self.maxFrames, tag)
    }

    private static func translationDelta(_ a: simd_float4x4, _ b: simd_float4x4) -> Float {
        let pa = SIMD3<Float>(a.columns.3.x, a.columns.3.y, a.columns.3.z)
        let pb = SIMD3<Float>(b.columns.3.x, b.columns.3.y, b.columns.3.z)
        return simd_distance(pa, pb)
    }

    private static func rotationDeltaRad(_ a: simd_float4x4, _ b: simd_float4x4) -> Float {
        let qa = simd_quatf(a)
        let qb = simd_quatf(b)
        let dot = min(1.0, abs(simd_dot(qa, qb)))
        return 2.0 * acos(dot)
    }

    static func flat(_ m: simd_float4x4) -> [Float] {
        [m.columns.0, m.columns.1, m.columns.2, m.columns.3].flatMap { [$0.x, $0.y, $0.z, $0.w] }
    }

    static func flat(_ m: simd_float3x3) -> [Float] {
        [m.columns.0, m.columns.1, m.columns.2].flatMap { [$0.x, $0.y, $0.z] }
    }

    // MARK: buttons

    @objc private func doneTapped() {
        guard stoppedAt == nil else { return }
        stoppedAt = Date()
        sampleTimer?.invalidate()
        snapButton.isEnabled = false
        status.text = " processing room… "
        captureView.captureSession.stop()
    }

    @objc private func cancelTapped() {
        sampleTimer?.invalidate()
        UIApplication.shared.isIdleTimerDisabled = false
        captureView.captureSession.stop()
        try? FileManager.default.removeItem(at: scanDir)
        finish(.failure(ScanError.cancelled))
    }

    // MARK: RoomPlan delegates

    func captureSession(_ session: RoomCaptureSession, didEndWith data: CapturedRoomData, error: Error?) {
        let enc = Self.encoder()
        if let raw = try? enc.encode(data) { try? raw.write(to: scanDir.appendingPathComponent("raw.json")) }
    }

    func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: Error?) -> Bool { true }

    func captureView(didPresent processedResult: CapturedRoom, error: Error?) {
        let processedAt = Date()
        do {
            if let error { throw error }
            let enc = Self.encoder()
            try enc.encode(processedResult).write(to: scanDir.appendingPathComponent("room.json"))
            try processedResult.export(to: scanDir.appendingPathComponent("room.usdz"), exportOptions: .parametric)
            try? processedResult.export(to: scanDir.appendingPathComponent("room_mesh.usdz"), exportOptions: .mesh)
            writeQueue.sync {}
            let meta: [String: Any] = [
                "id": scanDir.lastPathComponent,
                "app": "RoomScan 0.2",
                "device": ScanStore.deviceModel(),
                "ios": UIDevice.current.systemVersion,
                "startedAt": ISO8601DateFormatter().string(from: startedAt),
                "scanSeconds": (stoppedAt ?? processedAt).timeIntervalSince(startedAt),
                "processSeconds": processedAt.timeIntervalSince(stoppedAt ?? processedAt),
                "sampling": [
                    "mode": "motion-angle-keyframe",
                    "maxFrames": Self.maxFrames,
                    "minDistMeters": Self.minDistMeters,
                    "minRotDeg": 16,
                    "jpegQuality": Self.jpegQuality,
                ],
                "counts": [
                    "walls": processedResult.walls.count,
                    "doors": processedResult.doors.count,
                    "windows": processedResult.windows.count,
                    "openings": processedResult.openings.count,
                    "objects": processedResult.objects.count,
                    "floors": processedResult.floors.count,
                    "sections": processedResult.sections.count,
                    "frames": frames.count,
                ],
                "objects": processedResult.objects.map { "\($0.category)" },
                "sections": processedResult.sections.map { "\($0.label)" },
                "frames": frames,
            ]
            let metaData = try JSONSerialization.data(withJSONObject: meta, options: [.prettyPrinted, .sortedKeys])
            try metaData.write(to: scanDir.appendingPathComponent("meta.json"))
            finish(.success(scanDir))
        } catch {
            finish(.failure(error))
        }
    }

    static func encoder() -> JSONEncoder {
        let enc = JSONEncoder()
        enc.outputFormatting = [.prettyPrinted, .sortedKeys]
        enc.nonConformingFloatEncodingStrategy = .convertToString(positiveInfinity: "inf", negativeInfinity: "-inf", nan: "nan")
        return enc
    }

    private func finish(_ result: Result<URL, Error>) {
        guard !finished else { return }
        finished = true
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = false
            self.onFinish?(result)
        }
    }
}

enum ScanError: LocalizedError {
    case cancelled
    case message(String)
    var errorDescription: String? {
        switch self {
        case .cancelled: return "Scan cancelled."
        case .message(let m): return m
        }
    }
}
