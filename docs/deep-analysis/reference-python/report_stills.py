"""Three report stills: white body lines, lime club path + ball. Cropped around the golfer."""
import json, math, subprocess, numpy as np, cairocffi as cairo, cv2

D = json.load(open("track.json"))
J = {k: np.array(v) for k, v in D["joints"].items()}
club = {int(k): v for k, v in D["club"].items()}; ball = {int(k): v for k, v in D["ball"].items()}
ACC = (0xD4 / 255, 1.0, 0x3A / 255)
X0, Y0, X1, Y1 = 150, 120, 1050, 1700          # crop (full-res pixels)
SC = 0.8
SHOTS = [(315, "address"), (377, "top"), (412, "impact")]

def frame(f):
    out = subprocess.run(["ffmpeg", "-v", "error", "-ss", "%.4f" % (f / 30), "-i", "/mnt/user-data/uploads/IMG_3730.mov",
                          "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "bgra", "-"], capture_output=True).stdout
    return np.frombuffer(out, np.uint8).reshape(1920, 1080, 4).copy()

for f, name in SHOTS:
    img = frame(f)
    crop = np.ascontiguousarray(img[Y0:Y1, X0:X1])
    crop = np.ascontiguousarray(cv2.resize(crop, (int((X1 - X0) * SC), int((Y1 - Y0) * SC)), interpolation=cv2.INTER_AREA))
    # darken slightly so white lines read on the bright sky
    crop[..., :3] = (crop[..., :3].astype(np.float32) * 0.82).astype(np.uint8); crop[..., 3] = 255
    h, w = crop.shape[:2]
    surf = cairo.ImageSurface.create_for_data(memoryview(crop.reshape(-1)), cairo.FORMAT_ARGB32, w, h, w * 4)
    ctx = cairo.Context(surf); ctx.set_line_cap(cairo.LINE_CAP_ROUND); ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    P = lambda p: ((p[0] - X0) * SC, (p[1] - Y0) * SC)
    # club path up to this frame
    ks = [k for k in sorted(club) if k / 30 >= D["T_TA"] - 0.05 and k <= f]
    if len(ks) > 1:
        pts = [P(club[k]) for k in ks]
        for lw, a in ((12, 0.25), (4, 1.0)):
            ctx.new_path(); ctx.set_source_rgba(*ACC, a); ctx.set_line_width(lw)
            ctx.move_to(*pts[0]); [ctx.line_to(*p) for p in pts[1:]]; ctx.stroke()
    if f in club:
        ctx.new_path(); ctx.set_source_rgb(*ACC); ctx.arc(*P(club[f]), 8, 0, 2 * math.pi); ctx.fill()
    if f in ball:
        ctx.new_path(); ctx.set_source_rgb(*ACC); ctx.set_line_width(4); ctx.arc(*P(ball[f]), 18, 0, 2 * math.pi); ctx.stroke()
    g = lambda n: P(J[n][f])
    mid = lambda a, b: ((g(a)[0] + g(b)[0]) / 2, (g(a)[1] + g(b)[1]) / 2)
    def line(pts, lw=5):
        ctx.new_path(); ctx.set_source_rgba(0, 0, 0, 0.5); ctx.set_line_width(lw + 4)
        ctx.move_to(*pts[0]); [ctx.line_to(*p) for p in pts[1:]]; ctx.stroke()
        ctx.new_path(); ctx.set_source_rgb(1, 1, 1); ctx.set_line_width(lw)
        ctx.move_to(*pts[0]); [ctx.line_to(*p) for p in pts[1:]]; ctx.stroke()
    line([g("left_shoulder"), g("right_shoulder")], 3); line([g("left_hip"), g("right_hip")], 3)
    line([mid("left_hip", "right_hip"), mid("left_shoulder", "right_shoulder"), mid("left_ear", "right_ear")])
    for s in ("left", "right"):
        line([g(s + "_shoulder"), g(s + "_elbow"), g(s + "_wrist")]); line([g(s + "_hip"), g(s + "_knee"), g(s + "_ankle")])
        for j in ("shoulder", "elbow", "wrist", "hip", "knee", "ankle"):
            ctx.new_path(); ctx.set_source_rgba(0, 0, 0, 0.6); ctx.arc(*g(s + "_" + j), 8.5, 0, 2 * math.pi); ctx.fill()
            ctx.new_path(); ctx.set_source_rgb(1, 1, 1); ctx.arc(*g(s + "_" + j), 6, 0, 2 * math.pi); ctx.fill()
    surf.flush()
    cv2.imwrite(f"rep_{name}.jpg", crop[..., :3], [cv2.IMWRITE_JPEG_QUALITY, 90])
    print(name, crop.shape)
