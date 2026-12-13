"""Clubhead path through the swing: candidate shaft lines per frame + smoothest-path selection (Viterbi)."""
import cv2, numpy as np, pandas as pd, json

pa = pd.read_csv("pose_all.csv")
T0, T1 = 10.2, 15.2

def line_map(img):
    g = None
    for ch in cv2.split(img):
        ch = cv2.GaussianBlur(ch, (3, 3), 0)
        d = cv2.absdiff(ch, cv2.blur(ch, (13, 13)))
        g = d if g is None else cv2.max(g, d)
    return (g > 26).astype(np.uint8) * 255

def candidates(img, hx, hy):
    b = line_map(img)
    segs = cv2.HoughLinesP(b, 1, np.pi / 360, 45, minLineLength=70, maxLineGap=8)
    out = []
    if segs is None: return out
    h = np.array([hx, hy])
    for x0, y0, x1, y1 in segs.reshape(-1, 4):
        p0, p1 = np.array([x0, y0], float), np.array([x1, y1], float)
        d0, d1 = np.linalg.norm(p0 - h), np.linalg.norm(p1 - h)
        near, far = (p0, p1) if d0 < d1 else (p1, p0)
        v = far - near; L = np.linalg.norm(v); u = v / L; w = h - near
        perp = abs(u[0] * w[1] - u[1] * w[0])
        if perp > 80 or min(d0, d1) > 180 or -(u @ w) < -60: continue
        if abs(u[1]) < 0.12 and min(y0, y1) > 1250: continue     # mat edges
        if max(y0, y1) > 1700: continue
        out.append((far[0], far[1], L))
    # keep the longest few distinct ones
    out.sort(key=lambda c: -c[2])
    keep = []
    for c in out:
        if all(np.hypot(c[0] - k[0], c[1] - k[1]) > 25 for k in keep): keep.append(c)
        if len(keep) == 8: break
    return keep

frames = []
for k in range(210):
    t = 9.5 + k / 30
    if not (T0 - 1e-6 <= t <= T1 + 1e-6): continue
    f = int(round(t * 30)); r = pa.iloc[f]
    hx = (r.left_wrist_x + r.right_wrist_x) / 2; hy = (r.left_wrist_y + r.right_wrist_y) / 2
    img = cv2.imread(f"full/g{k:04d}.jpg")
    frames.append(dict(f=f, t=t, hx=hx, hy=hy, c=candidates(img, hx, hy)))

# Viterbi: states = candidates + "missing"; cost = jump distance relative to hand movement, reward length
MISS = 140.0
prev_cost, back = None, []
for i, fr in enumerate(frames):
    S = fr["c"] + [None]
    cost = np.zeros(len(S))
    for s, c in enumerate(S):
        cost[s] = MISS if c is None else -min(c[2], 500) * 0.15
    if prev_cost is None:
        prev_cost = cost; back.append([0] * len(S)); prevS = S; continue
    new, bk = np.zeros(len(S)), []
    for s, c in enumerate(S):
        best, arg = 1e18, 0
        for q, pc in enumerate(prevS):
            if c is None or pc is None: tr = 0.0
            else:
                # club moves with the hands; allow larger jumps when the hands move fast
                dh = np.hypot(fr["hx"] - frames[i - 1]["hx"], fr["hy"] - frames[i - 1]["hy"])
                tr = max(0.0, np.hypot(c[0] - pc[0], c[1] - pc[1]) - 3 * dh - 40)
            v = prev_cost[q] + tr
            if v < best: best, arg = v, q
        new[s] = best + cost[s]; bk.append(arg)
    prev_cost, prevS = new, S; back.append(bk)

# backtrack
s = int(np.argmin(prev_cost)); path = []
for i in range(len(frames) - 1, -1, -1):
    S = frames[i]["c"] + [None]
    path.append(S[s]); s = back[i][s] if i > 0 else s
path = path[::-1]
rows = [dict(f=fr["f"], t=round(fr["t"], 3), hx=fr["hx"], hy=fr["hy"],
             cx=(p[0] if p else np.nan), cy=(p[1] if p else np.nan)) for fr, p in zip(frames, path)]
d = pd.DataFrame(rows); d.to_csv("club_auto.csv", index=False)
print("chosen", d.cx.notna().sum(), "of", len(d))
