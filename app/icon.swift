// Draws the app icon: swift icon.swift, then Hogwatch.icns is new.
import AppKit
let dir = "/tmp/Hogwatch.iconset"
try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
func draw(_ px: Int, _ name: String) {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: px, pixelsHigh: px, bitsPerSample: 8, samplesPerPixel: 4,
                               hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let s = CGFloat(px) / 100
    func p(_ x: CGFloat, _ y: CGFloat) -> NSPoint { NSPoint(x: x * s, y: y * s) }
    let tile = NSBezierPath(roundedRect: NSRect(x: 10 * s, y: 10 * s, width: 80 * s, height: 80 * s), xRadius: 18 * s, yRadius: 18 * s)
    NSGradient(starting: NSColor(white: 0.20, alpha: 1), ending: NSColor(white: 0.08, alpha: 1))!.draw(in: tile, angle: -90)
    let f = NSBezierPath()                       // the flame
    f.move(to: p(50, 20))
    f.curve(to: p(28, 43), controlPoint1: p(36, 20), controlPoint2: p(28, 30))
    f.curve(to: p(40, 64), controlPoint1: p(28, 53), controlPoint2: p(36, 57))
    f.curve(to: p(47, 53), controlPoint1: p(42, 60), controlPoint2: p(44, 55))
    f.curve(to: p(53, 81), controlPoint1: p(52, 60), controlPoint2: p(54, 70))
    f.curve(to: p(72, 43), controlPoint1: p(65, 72), controlPoint2: p(72, 58))
    f.curve(to: p(50, 20), controlPoint1: p(72, 30), controlPoint2: p(64, 20))
    NSGradient(starting: NSColor(red: 1, green: 0.72, blue: 0.2, alpha: 1), ending: NSColor(red: 0.93, green: 0.27, blue: 0.13, alpha: 1))!.draw(in: f, angle: 90)
    let g = NSBezierPath()                       // the light part inside
    g.move(to: p(50, 24))
    g.curve(to: p(41, 36), controlPoint1: p(44, 24), controlPoint2: p(41, 30))
    g.curve(to: p(51, 52), controlPoint1: p(41, 43), controlPoint2: p(48, 45))
    g.curve(to: p(60, 36), controlPoint1: p(55, 47), controlPoint2: p(60, 43))
    g.curve(to: p(50, 24), controlPoint1: p(60, 30), controlPoint2: p(56, 24))
    NSColor(red: 1, green: 0.93, blue: 0.68, alpha: 1).setFill(); g.fill()
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(dir)/\(name).png"))
}
for n in [16, 32, 128, 256, 512] { draw(n, "icon_\(n)x\(n)"); draw(n * 2, "icon_\(n)x\(n)@2x") }
