// Glow Lyrics renderer for exports: one transparent 1080x1920 PNG per video frame (blank frames are links to one
// empty PNG). Same maths as the Editor preview (editor/lyrics.tsx, glowStyle): words ease in one by one with blur,
// rise and scale; a breathing white + warm + tint glow; the English line unblurs in under it; the block fades,
// blurs and drifts up on exit. Words only ever come from what Ashish pasted.
// Usage: lyric_glow <job.json> <out_dir>
//   job = {"fps":30,"duration":s,"pos":"high"|"low","tint":[r,g,b],"lines":[{"top","bottom","start","end"}]}
import AppKit
import CoreImage
import Foundation

struct Line: Decodable { let top: String; let bottom: String; let start: Double; let end: Double }
struct Job: Decodable { let fps: Double; let duration: Double; let pos: String; let tint: [Double]?; let lines: [Line] }

let args = CommandLine.arguments
guard args.count == 3, let data = FileManager.default.contents(atPath: args[1]),
      let job = try? JSONDecoder().decode(Job.self, from: data) else { FileHandle.standardError.write("usage: lyric_glow job.json out_dir\n".data(using: .utf8)!); exit(2) }
let out = URL(fileURLWithPath: args[2]); try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)

let W = 1080.0, H = 1920.0, cqw = W / 100
let maxW = W * 0.78
let tint = (job.tint ?? [255, 170, 120]).map { $0 / 255 }
func font(_ names: [String], _ size: Double) -> NSFont { for n in names { if let f = NSFont(name: n, size: size) { return f } }; return NSFont.boldSystemFont(ofSize: size) }
// Same font stacks as the preview: rounded display face for the lyric line (system fallback covers Devanagari etc.).
let topFont = font(["Baloo2-ExtraBold", "ArialRoundedMTBold", "AvenirNext-Heavy"], 7.78 * cqw)   // ~84px
let botFont = font(["Poppins-SemiBold", "AvenirNext-DemiBold", "HelveticaNeue-Medium"], 4.07 * cqw)  // ~44px
let GAP = 1.3 * cqw, ENTER = 0.3, EXIT = 0.35, EN_DELAY = 0.35, EN_DUR = 0.45

func ease(_ x: Double) -> Double { let p = min(1, max(0, x)); return 1 - pow(1 - p, 3) }
/// Word start times spread evenly over the first 70% of the line (max 0.38 s apart). Matches wordStarts() in lyrics.tsx.
func wordStarts(_ n: Int, _ s: Double, _ e: Double) -> [Double] {
    let step = min(0.38, 0.7 * (e - s) / Double(max(n, 1))); return (0..<n).map { s + Double($0) * step }
}

let ci = CIContext(options: [.useSoftwareRenderer: false])
/// White text image of a string (premultiplied RGBA), padded so blur and glow have room.
func textImage(_ s: String, _ f: NSFont, pad: Double) -> CIImage {
    let a = NSAttributedString(string: s, attributes: [.font: f, .foregroundColor: NSColor.white])
    let sz = a.size(); let w = Int(ceil(sz.width + 2 * pad)), h = Int(ceil(sz.height + 2 * pad))
    let cs = CGColorSpace(name: CGColorSpace.sRGB)!
    let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
    a.draw(at: NSPoint(x: pad, y: pad - f.descender * 0.0)); NSGraphicsContext.current = nil
    return CIImage(cgImage: ctx.makeImage()!)
}
func colored(_ img: CIImage, _ r: Double, _ g: Double, _ b: Double, _ a: Double) -> CIImage {
    img.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: 0, z: 0, w: 0),
        "inputBVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputAVector": CIVector(x: 0, y: 0, z: 0, w: CGFloat(a)),
        "inputBiasVector": CIVector(x: CGFloat(r), y: CGFloat(g), z: CGFloat(b), w: 0)])
        .applyingFilter("CIPremultiply")
}
func blur(_ img: CIImage, _ r: Double) -> CIImage { r < 0.3 ? img : img.clampedToExtent().applyingGaussianBlur(sigma: r / 2).cropped(to: img.extent.insetBy(dx: -r * 2, dy: -r * 2)) }
/// Glow stack from the CSS: 0 0 8 white .95k, 0 0 22 warm .8k, 0 0 48 tint .6k, 0 4 14 plum .55, 0 1 3 plum .5, then the text.
func glowWord(_ t: CIImage, k: Double, alpha: Double, extraBlur: Double) -> CIImage {
    let base = blur(t, extraBlur)
    var acc = colored(blur(base, 14), 90 / 255, 25 / 255, 45 / 255, 0.55 * alpha).transformed(by: CGAffineTransform(translationX: 0, y: -4))
    acc = colored(blur(base, 3), 90 / 255, 25 / 255, 45 / 255, 0.5 * alpha).transformed(by: CGAffineTransform(translationX: 0, y: -1)).composited(over: acc)
    acc = colored(blur(base, 48), tint[0], tint[1], tint[2], min(1, 0.6 * k) * alpha).composited(over: acc)
    acc = colored(blur(base, 22), 1, 236 / 255, 210 / 255, min(1, 0.8 * k) * alpha).composited(over: acc)
    acc = colored(blur(base, 8), 1, 1, 1, min(1, 0.95 * k) * alpha).composited(over: acc)
    return colored(base, 1, 1, 1, alpha).composited(over: acc)
}

struct Placed { let word: String; let x: Double; let y: Double; let w: Double; let h: Double; let img: CIImage }   // x,y: top-left in a y-down frame
let SPACE = NSAttributedString(string: " ", attributes: [.font: topFont]).size().width
let PAD = 60.0
/// Greedy word wrap, centred rows. Returns placed words and the block height.
func layout(_ words: [String]) -> ([Placed], Double) {
    let sizes = words.map { NSAttributedString(string: $0, attributes: [.font: topFont]).size() }
    var rows: [[Int]] = [[]]; var rw = 0.0
    for (i, s) in sizes.enumerated() {
        let add = (rows[rows.count - 1].isEmpty ? 0 : SPACE) + s.width
        if rw + add > maxW && !rows[rows.count - 1].isEmpty { rows.append([i]); rw = s.width } else { rows[rows.count - 1].append(i); rw += add }
    }
    let lh = topFont.pointSize * 1.18; var placed: [Placed] = []
    for (r, row) in rows.enumerated() {
        let total = row.enumerated().reduce(0.0) { $0 + sizes[$1.element].width + ($1.offset > 0 ? SPACE : 0) }
        var x = (W - total) / 2
        for i in row { placed.append(Placed(word: words[i], x: x, y: Double(r) * lh, w: sizes[i].width, h: sizes[i].height, img: textImage(words[i], topFont, pad: PAD))); x += sizes[i].width + SPACE }
    }
    return (placed, Double(rows.count) * lh)
}

struct Prepared { let line: Line; let words: [Placed]; let starts: [Double]; let topH: Double; let bot: CIImage?; let botSize: CGSize }
let prepared: [Prepared] = job.lines.map { l in
    let ws = l.top.split(separator: " ").map(String.init)
    let (pl, h) = layout(ws)
    let bs = NSAttributedString(string: l.bottom, attributes: [.font: botFont]).size()
    return Prepared(line: l, words: pl, starts: wordStarts(ws.count, l.start, l.end), topH: ws.isEmpty ? 0 : h,
                    bot: l.bottom.isEmpty ? nil : textImage(l.bottom, botFont, pad: PAD), botSize: bs)
}

let cs = CGColorSpace(name: CGColorSpace.sRGB)!
let blank = out.appendingPathComponent("blank.png")
do { let ctx = CGContext(data: nil, width: Int(W), height: Int(H), bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
     let d = CGImageDestinationCreateWithURL(blank as CFURL, "public.png" as CFString, 1, nil)!; CGImageDestinationAddImage(d, ctx.makeImage()!, nil); CGImageDestinationFinalize(d) }

let N = Int((job.duration * job.fps).rounded())
var drawn = 0
for f in 0..<N {
    let t = Double(f) / job.fps
    let url = out.appendingPathComponent(String(format: "f%05d.png", f))
    try? FileManager.default.removeItem(at: url)
    let live = prepared.filter { t >= $0.line.start && t < $0.line.end + EXIT }
    if live.isEmpty { try? FileManager.default.linkItem(at: blank, to: url); continue }
    var frame = CIImage(color: .clear).cropped(to: CGRect(x: 0, y: 0, width: W, height: H))
    let k = 0.9 + 0.1 * sin(t * 2.2)
    for p in live {
        let x = min(1, max(0, (t - p.line.end) / EXIT))                          // exit progress
        let blockA = 1 - x, blockBlur = 8 * x, blockUp = 12 * x
        let blockH = p.topH + (p.bot != nil ? GAP + p.botSize.height : 0)
        let y0 = (job.pos == "low" ? H * 0.78 - blockH : H * 0.12) - blockUp   // y-down top of the block
        for (i, w) in p.words.enumerated() {
            let pr = (t - p.starts[i]) / ENTER; if pr <= 0 { continue }
            let q = ease(pr)
            let kk = k * (1 + 0.6 * (1 - q))                                       // glow boosted while entering
            var img = glowWord(w.img, k: kk, alpha: q * blockA, extraBlur: 8 * (1 - q) + blockBlur)
            let sc = 0.9 + 0.1 * q
            let cx = w.img.extent.midX, cy = w.img.extent.midY
            img = img.transformed(by: CGAffineTransform(translationX: -cx, y: -cy).concatenating(CGAffineTransform(scaleX: sc, y: sc)).concatenating(CGAffineTransform(translationX: cx, y: cy)))
            let ty = y0 + w.y + 14 * (1 - q)                                        // y-down
            let fx = w.x - PAD, fy = H - (ty + w.h) - PAD   // image line box starts PAD above its bottom edge
            frame = img.transformed(by: CGAffineTransform(translationX: fx, y: fy)).composited(over: frame)
        }
        if let b = p.bot {
            let q2 = ease((t - p.line.start - EN_DELAY) / EN_DUR)
            if q2 > 0 {
                let img = glowWord(b, k: k * 0.7, alpha: 0.95 * q2 * blockA, extraBlur: 6 * (1 - q2) + blockBlur)
                let ty = y0 + p.topH + GAP
                let fx = (W - p.botSize.width) / 2 - PAD
                let fy = H - (ty + p.botSize.height) - PAD
                frame = img.transformed(by: CGAffineTransform(translationX: fx, y: fy)).composited(over: frame)
            }
        }
    }
    guard let cg = ci.createCGImage(frame.cropped(to: CGRect(x: 0, y: 0, width: W, height: H)), from: CGRect(x: 0, y: 0, width: W, height: H), format: .RGBA8, colorSpace: cs),
          let d = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else { exit(1) }
    CGImageDestinationAddImage(d, cg, nil); CGImageDestinationFinalize(d); drawn += 1
}
print("frames \(N) drawn \(drawn)")
