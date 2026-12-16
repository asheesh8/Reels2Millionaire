// Renders lyric cards for an export: one transparent 1080x1920 PNG per line, the line in the song's
// language on top (any script; macOS shapes Devanagari etc. properly) and the English in smaller italics below.
// Matches the Editor preview (editor/lyrics.tsx): same fonts, sizes, colours, shadow and position.
// Usage: lyric_card <job.json> <out_dir>   job = {"pos":"high"|"low","lines":[{"top":"…","bottom":"…"}]}
import AppKit
import Foundation

struct Line: Decodable { let top: String; let bottom: String }
struct Job: Decodable { let pos: String; let lines: [Line] }

let args = CommandLine.arguments
guard args.count == 3, let data = FileManager.default.contents(atPath: args[1]),
      let job = try? JSONDecoder().decode(Job.self, from: data) else {
    FileHandle.standardError.write("usage: lyric_card job.json out_dir\n".data(using: .utf8)!)
    exit(2)
}
let outDir = URL(fileURLWithPath: args[2])
try? FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)

let W = 1080.0, H = 1920.0, cqw = W / 100
let maxW = W * 0.86

func font(_ names: [String], _ size: Double) -> NSFont {
    for n in names { if let f = NSFont(name: n, size: size) { return f } }
    return NSFont.systemFont(ofSize: size)
}
let topFont = font(["Baskerville-SemiBold", "Baskerville", "Georgia-Bold"], 5.4 * cqw)
let botFont = font(["Georgia-Italic", "TimesNewRomanPS-ItalicMT"], 3.7 * cqw)

func attrs(_ f: NSFont, _ color: NSColor, _ lineHeight: Double) -> [NSAttributedString.Key: Any] {
    let p = NSMutableParagraphStyle()
    p.alignment = .center
    p.lineBreakMode = .byWordWrapping
    p.minimumLineHeight = f.pointSize * lineHeight
    p.maximumLineHeight = f.pointSize * lineHeight
    return [.font: f, .foregroundColor: color, .paragraphStyle: p]
}
let topAttrs = attrs(topFont, NSColor(srgbRed: 1, green: 0.965, blue: 0.898, alpha: 1), 1.25)      // #FFF6E5
let botAttrs = attrs(botFont, NSColor(srgbRed: 0.965, green: 0.875, blue: 0.698, alpha: 1), 1.3)   // #F6DFB2

func measure(_ s: NSAttributedString) -> CGSize {
    let r = s.boundingRect(with: CGSize(width: maxW, height: 2000), options: [.usesLineFragmentOrigin, .usesFontLeading])
    return CGSize(width: ceil(r.width), height: ceil(r.height))
}

for (i, line) in job.lines.enumerated() {
    let top = NSAttributedString(string: line.top, attributes: topAttrs)
    let bot = NSAttributedString(string: line.bottom, attributes: botAttrs)
    let ts = line.top.isEmpty ? .zero : measure(top)
    let bs = line.bottom.isEmpty ? .zero : measure(bot)
    let gap = (!line.top.isEmpty && !line.bottom.isEmpty) ? 0.8 * cqw : 0
    let block = ts.height + gap + bs.height
    let y0 = job.pos == "low" ? H * 0.78 - block : H * 0.12   // same as the preview: top 12% or bottom 22%

    let cs = CGColorSpace(name: CGColorSpace.sRGB)!
    guard let ctx = CGContext(data: nil, width: Int(W), height: Int(H), bitsPerComponent: 8, bytesPerRow: 0, space: cs,
                              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { exit(1) }
    ctx.translateBy(x: 0, y: H)
    ctx.scaleBy(x: 1, y: -1)
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: true)

    // Two shadow passes, like the preview's two text-shadows: a soft wide one and a tight one.
    for (blur, alpha) in [(1.0 * cqw, 0.7), (0.3 * cqw, 0.6)] {
        let sh = NSShadow()
        sh.shadowBlurRadius = blur
        sh.shadowOffset = NSSize(width: 0, height: -0.2 * cqw)
        sh.shadowColor = NSColor(white: 0, alpha: alpha)
        sh.set()
        if !line.top.isEmpty { top.draw(with: CGRect(x: (W - maxW) / 2, y: y0, width: maxW, height: ts.height), options: [.usesLineFragmentOrigin, .usesFontLeading]) }
        if !line.bottom.isEmpty { bot.draw(with: CGRect(x: (W - maxW) / 2, y: y0 + ts.height + gap, width: maxW, height: bs.height), options: [.usesLineFragmentOrigin, .usesFontLeading]) }
    }
    NSGraphicsContext.current = nil

    guard let img = ctx.makeImage() else { exit(1) }
    let url = outDir.appendingPathComponent(String(format: "line_%03d.png", i))
    guard let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else { exit(1) }
    CGImageDestinationAddImage(dest, img, nil)
    CGImageDestinationFinalize(dest)
}
print(job.lines.count)
