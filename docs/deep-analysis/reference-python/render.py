"""Coach video: 1080x1350. Clip scaled to 760x1350 on the left, 320 px data panel on the right."""
import sys, json, math, subprocess, numpy as np, cairocffi as cairo

SRC = "/mnt/user-data/uploads/IMG_3730.mov"
OUT = sys.argv[1] if len(sys.argv) > 1 else "coach.mp4"
STILLS = [int(a) for a in sys.argv[2:]]
W, H, VW = 1080, 1350, 760
SX, SY = VW / 1080, H / 1920
D = json.load(open("track.json")); N = D["N"]; M = D["M"]
T_TA, T_TOP, T_DS, T_IMP, T_FIN = D["T_TA"], D["T_TOP"], D["T_DS"], D["T_IMP"], D["T_FIN"]
J = {k: np.array(v) for k, v in D["joints"].items()}
club = {int(k): v for k, v in D["club"].items()}; ball = {int(k): v for k, v in D["ball"].items()}
BF = D["ball_flight"]
PX_IN = M["px_per_in"]

LEAD, TRAIL, BACK = (1.0, 0.55, 0.1), (0.13, 0.83, 0.93), (1, 1, 1)
CLUBC, BALLC = (0.86, 1.0, 0.0), (1.0, 0.23, 0.19)
GREEN, RED, GREY = (0.19, 0.82, 0.35), (1.0, 0.27, 0.23), (0.42, 0.45, 0.5)
PANEL = (0.055, 0.067, 0.086)

def S(p): return (p[0] * SX, p[1] * SY)
def ft(f): return f / 30.0

def font(ctx, size, bold=False, display=False):
    ctx.select_font_face("Inter Display" if display else "Inter", cairo.FONT_SLANT_NORMAL,
                         cairo.FONT_WEIGHT_BOLD if bold else cairo.FONT_WEIGHT_NORMAL)
    ctx.set_font_size(size)

def text(ctx, s, x, y, size, col=(1, 1, 1), bold=False, align="l", display=False, alpha=1.0):
    font(ctx, size, bold, display)
    ext = ctx.text_extents(s)
    if align == "r": x -= ext[4]
    elif align == "c": x -= ext[4] / 2
    ctx.set_source_rgba(*col, alpha); ctx.move_to(x, y); ctx.show_text(s)

def rrect(ctx, x, y, w, h, r):
    ctx.new_sub_path(); ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0); ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi); ctx.arc(x + r, y + r, r, math.pi, 1.5 * math.pi); ctx.close_path()

def stroke_line(ctx, pts, col, w, alpha=1.0, outline=True):
    ctx.new_path()
    if outline:
        ctx.set_source_rgba(0, 0, 0, 0.45 * alpha); ctx.set_line_width(w + 4)
        ctx.move_to(*pts[0]); [ctx.line_to(*p) for p in pts[1:]]; ctx.stroke()
    ctx.set_source_rgba(*col, alpha); ctx.set_line_width(w)
    ctx.move_to(*pts[0]); [ctx.line_to(*p) for p in pts[1:]]; ctx.stroke()

def dot(ctx, p, col, r=6.5):
    ctx.new_path()
    ctx.set_source_rgba(0, 0, 0, 0.55); ctx.arc(*p, r + 2.5, 0, 2 * math.pi); ctx.fill()
    ctx.set_source_rgb(*col); ctx.arc(*p, r, 0, 2 * math.pi); ctx.fill()
    ctx.set_source_rgba(1, 1, 1, 0.9); ctx.set_line_width(1.5); ctx.arc(*p, r, 0, 2 * math.pi); ctx.stroke()

def phase(t):
    if t < T_TA: return "ADDRESS", (0.55, 0.58, 0.63)
    if t < T_TOP: return "BACKSWING", (0.23, 0.51, 0.96)
    if t < T_DS: return "TOP", (0.66, 0.33, 0.97)
    if t < T_IMP: return "DOWNSWING", (0.96, 0.62, 0.04)
    if t < T_IMP + 0.3: return "IMPACT", (1.0, 0.27, 0.23)
    if t < T_FIN: return "FOLLOW-THROUGH", (0.08, 0.72, 0.65)
    if t < T_FIN + 1.0: return "FINISH", GREEN
    return "SWING DONE", (0.55, 0.58, 0.63)

CHECKS = [  # name, detail, pass, reveal time
    ("Set-up posture", "36° forward · pro ~40°", True, T_TA),
    ("Backswing time", "2.03 s · pro ~0.8 s", False, T_TOP),
    ("Trail knee loads", "12° straighter · pro ~8°", True, T_TOP),
    ("Hip turn at top", "18–28° · pro ~45°", False, T_TOP),
    ("Head steady", "1.6 in (4 cm) · pro ~1.2 in", True, T_IMP),
    ("Downswing time", "1.08 s · pro ~0.3 s", False, T_IMP),
    ("Tempo", "1.9 : 1 · pro 3 : 1", False, T_IMP),
    ("Posture held", "stood up 9° · pro holds it", False, T_IMP),
    ("Hips open at impact", "13° · pro ~36°", False, T_IMP),
]

def mark(ctx, x, y, state, pop):
    ctx.new_path(); r = 13 * pop
    if state is None:
        ctx.set_source_rgb(*GREY); ctx.set_line_width(2); ctx.arc(x, y, 12, 0, 2 * math.pi); ctx.stroke(); return
    ctx.set_source_rgb(*(GREEN if state else RED)); ctx.arc(x, y, r, 0, 2 * math.pi); ctx.fill()
    ctx.set_source_rgb(1, 1, 1); ctx.set_line_width(3 * pop); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    if state:
        ctx.move_to(x - 6 * pop, y); ctx.line_to(x - 1.5 * pop, y + 5 * pop); ctx.line_to(x + 6.5 * pop, y - 5 * pop)
    else:
        ctx.move_to(x - 5 * pop, y - 5 * pop); ctx.line_to(x + 5 * pop, y + 5 * pop)
        ctx.move_to(x + 5 * pop, y - 5 * pop); ctx.line_to(x - 5 * pop, y + 5 * pop)
    ctx.stroke(); ctx.set_line_cap(cairo.LINE_CAP_BUTT)

def fidx(tt): return int(round(tt * 30))

def draw_overlay(ctx, f):
    t = ft(f)
    ctx.save(); ctx.rectangle(0, 0, VW, H); ctx.clip()
    # --- club path (grows from takeaway) and ball ---
    fade = 1.0 if t < 16.9 else max(0.0, 1 - (t - 16.9) / 0.6)
    if t >= T_TA and fade > 0:
        ks = [k for k in sorted(club) if ft(k) >= T_TA - 0.05 and k <= f]
        if len(ks) > 1:
            pts = [S(club[k]) for k in ks]
            ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
            for w, a in ((16, 0.18), (9, 0.35)):
                ctx.set_source_rgba(*CLUBC, a * fade); ctx.set_line_width(w)
                ctx.move_to(*pts[0]); [ctx.line_to(*p) for p in pts[1:]]; ctx.stroke()
            ctx.set_source_rgba(*CLUBC, fade); ctx.set_line_width(4)
            ctx.move_to(*pts[0]); [ctx.line_to(*p) for p in pts[1:]]; ctx.stroke()
            if f in club and t <= 15.2:
                p = S(club[f]); ctx.set_source_rgba(*CLUBC, fade); ctx.arc(*p, 8, 0, 2 * math.pi); ctx.fill()
                ctx.set_source_rgba(0, 0, 0, 0.6 * fade); ctx.set_line_width(2); ctx.arc(*p, 8, 0, 2 * math.pi); ctx.stroke()
    if f in ball and t >= 10.2:
        p = S(ball[f]); ctx.set_source_rgba(*BALLC, 1); ctx.set_line_width(3.5); ctx.arc(*p, 17, 0, 2 * math.pi); ctx.stroke()
    if T_IMP - 0.02 <= t and fade > 0:
        pts = [S((x, y)) for (tt, x, y) in BF if tt <= t + 1e-6]
        if t < T_IMP + 0.4:               # impact burst at the ball
            k = (t - T_IMP) / 0.4; p = S(BF[0][1:])
            ctx.set_source_rgba(1, 1, 1, (1 - k) * 0.9); ctx.set_line_width(4); ctx.arc(*p, 18 + 40 * k, 0, 2 * math.pi); ctx.stroke()
        if len(pts) > 1:
            ctx.set_line_cap(cairo.LINE_CAP_ROUND)
            ctx.set_source_rgba(*BALLC, 0.3 * fade); ctx.set_line_width(12)
            ctx.move_to(*pts[0]); [ctx.line_to(*q) for q in pts[1:]]; ctx.stroke()
            ctx.set_source_rgba(*BALLC, fade); ctx.set_line_width(4)
            ctx.move_to(*pts[0]); [ctx.line_to(*q) for q in pts[1:]]; ctx.stroke()
            q = pts[-1]; ctx.set_source_rgba(*BALLC, fade); ctx.arc(*q, 7, 0, 2 * math.pi); ctx.fill()
    # --- body ---
    g = lambda n: S(J[n][f])
    mid = lambda a, b: ((g(a)[0] + g(b)[0]) / 2, (g(a)[1] + g(b)[1]) / 2)
    shm, hpm, hd = mid("left_shoulder", "right_shoulder"), mid("left_hip", "right_hip"), mid("left_ear", "right_ear")
    ctx.set_line_join(cairo.LINE_JOIN_ROUND); ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    stroke_line(ctx, [g("left_shoulder"), g("right_shoulder")], BACK, 2.5, 0.75)
    stroke_line(ctx, [g("left_hip"), g("right_hip")], BACK, 2.5, 0.75)
    stroke_line(ctx, [hpm, shm, hd], BACK, 4.5)                           # back
    for side, col in (("left", TRAIL), ("right", LEAD)):
        stroke_line(ctx, [g(side + "_shoulder"), g(side + "_elbow"), g(side + "_wrist")], col, 5)   # arm
        stroke_line(ctx, [g(side + "_hip"), g(side + "_knee"), g(side + "_ankle")], col, 5)         # leg
    for side, col in (("left", TRAIL), ("right", LEAD)):
        for j in ("shoulder", "elbow", "wrist", "hip", "knee", "ankle"):
            dot(ctx, g(side + "_" + j), col)
    dot(ctx, hd, BACK, 5.5)
    # --- result flash: 1 s at the finish ---
    if T_FIN <= t < T_FIN + 1.0:
        k = t - T_FIN; a = min(1, k / 0.12, (1.0 - k) / 0.12)
        ctx.set_source_rgba(1, 1, 1, 0.25 * a * (1 if int(k * 30) % 10 < 5 else 0.4)); ctx.rectangle(0, 0, VW, H); ctx.fill()
        cw, ch = 560, 300; cx, cy = (VW - cw) / 2, 330
        rrect(ctx, cx, cy, cw, ch, 22); ctx.set_source_rgba(0.04, 0.05, 0.07, 0.9 * a); ctx.fill()
        rrect(ctx, cx, cy, cw, ch, 22); ctx.set_source_rgba(*GREEN, a); ctx.set_line_width(3); ctx.stroke()
        text(ctx, "SWING 1 RESULT", VW / 2, cy + 58, 26, (0.75, 0.78, 0.82), True, "c", alpha=a)
        text(ctx, "3 of 9 checks green", VW / 2, cy + 128, 44, (1, 1, 1), True, "c", True, alpha=a)
        text(ctx, "Tempo 1.9 : 1  ·  pro 3 : 1", VW / 2, cy + 190, 28, (1, 0.8, 0.3), True, "c", alpha=a)
        text(ctx, "Ball struck at 13.75 s", VW / 2, cy + 240, 24, (0.8, 0.82, 0.86), False, "c", alpha=a)
    ctx.restore()

def draw_panel(ctx, f):
    t = ft(f); x0 = VW
    ctx.set_source_rgb(*PANEL); ctx.rectangle(x0, 0, W - VW, H); ctx.fill()
    ctx.set_source_rgba(1, 1, 1, 0.08); ctx.rectangle(x0, 0, 2, H); ctx.fill()
    L, R = x0 + 22, W - 22
    text(ctx, "GOLF", L, 62, 46, (1, 1, 1), True, display=True)
    text(ctx, "%.2f s" % t, R, 60, 18, (0.6, 0.63, 0.68), align="r")
    text(ctx, "Swing 1 · left-handed", L, 92, 17, (0.6, 0.63, 0.68))
    ph, pc = phase(t)
    font(ctx, 17, True); pw = ctx.text_extents(ph)[4] + 30
    rrect(ctx, L, 112, pw, 34, 17); ctx.set_source_rgb(*pc); ctx.fill()
    text(ctx, ph, L + 15, 135, 17, (1, 1, 1), True)
    # live numbers
    y = 190
    text(ctx, "LIVE", L, y, 14, (0.5, 0.53, 0.58), True)
    tl = min(t, T_FIN)
    fl = fidx(tl); fs = fidx(min(max(t, T_TA), 13.733))
    rows = [("Spine angle", "%.0f°" % D["spine"][fl]),
            ("Lead knee bend", "%.0f°" % D["lead_knee"][fl]),
            ("Trail knee bend", "%.0f°" % D["trail_knee"][fl])]
    if t >= T_TA:
        hm = D["head_mv"][fs]; rows.append(("Head move", "%.1f in (%.0f cm)" % (hm, hm * 2.54)))
        ht = D["hip_turn"][fs]; rows.append(("Hip turn", "%.0f° %s" % (abs(ht), "back" if ht >= 0 else "open")))
    else:
        rows += [("Head move", "—"), ("Hip turn", "—")]
    bs = 0.0 if t < T_TA else min(t, T_TOP) - T_TA
    rows.append(("Backswing", "%.2f s" % bs if t >= T_TA else "—"))
    ds = None if t < T_DS else min(t, T_IMP) - T_DS
    rows.append(("Downswing", "%.2f s" % ds if ds is not None else "—"))
    rows.append(("Tempo", "%.1f : 1" % ((T_TOP - T_TA) / (T_IMP - T_DS)) if t >= T_IMP else "—"))
    for i, (k, v) in enumerate(rows):
        yy = y + 36 + i * 38
        text(ctx, k, L, yy, 18, (0.82, 0.84, 0.88))
        text(ctx, v, R, yy, 19, (1, 1, 1), True, "r")
        ctx.set_source_rgba(1, 1, 1, 0.06); ctx.rectangle(L, yy + 13, R - L, 1); ctx.fill()
    # checks
    y = 540
    n_done = sum(1 for c in CHECKS if t >= c[3]); n_ok = sum(1 for c in CHECKS if t >= c[3] and c[2])
    text(ctx, "CHECKS", L, y, 14, (0.5, 0.53, 0.58), True)
    if n_done: text(ctx, "%d/%d green" % (n_ok, n_done), R, y, 14, (0.5, 0.53, 0.58), True, "r")
    for i, (name, det, ok, tr) in enumerate(CHECKS):
        yy = y + 28 + i * 70
        shown = t >= tr
        pop = 1.0 if not shown else min(1.0, 0.4 + (t - tr) / 0.2 * 0.8) if t - tr < 0.2 else 1.0
        if shown and t - tr < 0.12: pop = 1.25 - (t - tr)      # small overshoot pop
        mark(ctx, L + 13, yy + 20, ok if shown else None, max(0.6, pop))
        text(ctx, name, L + 38, yy + 16, 18, (1, 1, 1) if shown else (0.55, 0.58, 0.63), True)
        text(ctx, det if shown else "waiting…", L + 38, yy + 40, 15, (0.72, 0.75, 0.8) if shown else (0.42, 0.45, 0.5))
    # legend
    y = 1262
    ctx.set_source_rgba(1, 1, 1, 0.08); ctx.rectangle(L, y - 34, R - L, 1); ctx.fill()
    for i, (c, s) in enumerate(((LEAD, "Lead (right)"), (TRAIL, "Trail (left)"), (CLUBC, "Clubhead"), (BALLC, "Ball"))):
        xx = L + (i % 2) * 145; yy = y + (i // 2) * 32
        ctx.new_path(); ctx.set_source_rgb(*c); ctx.set_line_width(5); ctx.move_to(xx, yy - 6); ctx.line_to(xx + 22, yy - 6); ctx.stroke()
        text(ctx, s, xx + 30, yy, 15, (0.72, 0.75, 0.8))

def main():
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", SRC, "-vf", f"scale={VW}:{H}:flags=bicubic",
                            "-f", "rawvideo", "-pix_fmt", "bgra", "-"], stdout=subprocess.PIPE)
    enc = None
    if not STILLS:
        enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{W}x{H}",
                                "-r", "30", "-i", "-", "-i", SRC, "-map", "0:v:0", "-map", "1:a:0",
                                "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", "-pix_fmt", "yuv420p",
                                "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", OUT], stdin=subprocess.PIPE)
    canvas = np.zeros((H, W, 4), np.uint8); canvas[..., 3] = 255
    surf = cairo.ImageSurface.create_for_data(memoryview(canvas.reshape(-1)), cairo.FORMAT_ARGB32, W, H, W * 4)
    f = 0
    while True:
        buf = dec.stdout.read(VW * H * 4)
        if len(buf) < VW * H * 4: break
        if STILLS and f not in STILLS:
            f += 1
            if f > max(STILLS): break
            continue
        canvas[:, :VW] = np.frombuffer(buf, np.uint8).reshape(H, VW, 4); canvas[:, :VW, 3] = 255
        surf.flush(); surf.mark_dirty()
        ctx = cairo.Context(surf); ctx.set_antialias(cairo.ANTIALIAS_BEST)
        draw_overlay(ctx, f); draw_panel(ctx, f); surf.flush()
        if STILLS:
            import cv2; cv2.imwrite(f"still_{f}.png", canvas[..., :3].copy())
        else:
            enc.stdin.write(canvas.tobytes())
        f += 1
    dec.stdout.close()
    if enc: enc.stdin.close(); enc.wait()
    print("frames", f)

main()
