"""Swing measurements from the full-rate pose (9.5-16.5 s). One swing in the clip."""
import cv2, numpy as np, pandas as pd, warnings, json
from horizon import horizon
warnings.filterwarnings("ignore")
d = pd.read_csv("pose_full.csv").copy()
t = d.t.values; N = len(d)

# ---- scale: 6 ft = 72 in; height at address = upright crown-to-heel px x depth ratio ---------
H_UP = 968.0                                  # median crown-to-heel, upright frames 16.8-17.8 s
depth_ratio = (1546.5 - 837.6) / (1404.0 - 798.0)   # feet-below-horizon at address vs upright
H_ADDR = H_UP * depth_ratio
PX_IN = H_ADDR / 72.0
HIPW_ADDR = float(np.load("hipw_up.npy")) * depth_ratio   # true hip-landmark width in px at address depth

# ---- camera motion: phone tilt from the horizon, shift from a patch of mat -------------------
rolls, shifts = [], []
ref = None
for k in range(N):
    f = f"full/g{k:04d}.jpg"
    a, b = horizon(f); rolls.append(np.arctan(a))
    g = cv2.cvtColor(cv2.imread(f), cv2.COLOR_BGR2GRAY)[1350:1650, 60:330].astype(np.float32)
    if ref is None: ref = g
    (dx, dy), _ = cv2.phaseCorrelate(ref, g, cv2.createHanningWindow(g.shape[::-1], cv2.CV_32F))
    shifts.append((dx, dy))
rolls = np.convolve(np.pad(rolls, 4, mode="edge"), np.ones(9) / 9, "valid")
shifts = np.array(shifts)

def P(name):
    x = d[name + "_x"].values - shifts[:, 0] - 540; y = d[name + "_y"].values - shifts[:, 1] - 960
    c, s = np.cos(rolls), np.sin(rolls)
    return np.stack([x * c + y * s, -x * s + y * c], 1)
def mid(a, b): return (P(a) + P(b)) / 2
def sm(a, n=3):
    k = np.ones(n) / n
    return np.stack([np.convolve(np.pad(a[:, i], n // 2, mode="edge"), k, "valid") for i in range(a.shape[1])], 1)

sh, hip = mid("left_shoulder", "right_shoulder"), mid("left_hip", "right_hip")
hands = sm(mid("left_wrist", "right_wrist")); head = sm(mid("left_ear", "right_ear"))

# ---- key moments -------------------------------------------------------------------------------
pre = (t >= 9.5) & (t <= 10.3)
disp = np.linalg.norm(hands - hands[pre].mean(0), axis=1) / PX_IN
i2 = np.where((disp > 2.0) & (t > 10.3))[0][0]
i0 = i2
while i0 > 0 and disp[i0 - 1] < disp[i0] and disp[i0 - 1] > 0.5: i0 -= 1
win = np.where((t > t[i2]) & (t < 13.6))[0]
i_top = win[np.argmin(hands[win, 1])]
top_y = hands[i_top, 1]
after = np.where((t > t[i_top]) & ((hands[:, 1] - top_y) / PX_IN > 1.0))[0][0]   # 1 in below the top
i_ds = after
while i_ds > i_top and hands[i_ds - 1, 1] < hands[i_ds, 1] and (hands[i_ds - 1, 1] - top_y) / PX_IN > 0.25: i_ds -= 1
T_IMP = 13.75; i_imp = int(np.argmin(np.abs(t - 13.733)))
A = np.arange(max(0, i0 - 15), i0)            # address = 0.5 s before takeaway

def spine(i):
    v = sh[i] - hip[i]; return np.degrees(np.arctan2(abs(v[0]), -v[1]))
def knee(i, s):
    a = P(s + "_hip")[i] - P(s + "_knee")[i]; b = P(s + "_ankle")[i] - P(s + "_knee")[i]
    return 180 - np.degrees(np.arccos(a @ b / np.linalg.norm(a) / np.linalg.norm(b)))
head_a = head[A].mean(0)
def hd(i): return (head[i] - head_a) / PX_IN          # +x = away from ball, +y = down
sw = np.arange(i0, i_imp + 1)
dist = np.linalg.norm((head[sw] - head_a) / PX_IN, axis=1); km = int(np.argmax(dist))

# ---- hip turn: (1) MediaPipe 3D estimate, (2) projected hip width vs true width ---------------
def W(n): return np.stack([d[n + "_wx"], d[n + "_wy"], d[n + "_wz"]], 1)
hv = W("right_hip") - W("left_hip")
yaw = np.degrees(np.unwrap(np.arctan2(hv[:, 2], hv[:, 0]))); yaw_s = np.convolve(np.pad(yaw, 2, mode="edge"), np.ones(5) / 5, "valid")
yaw_a = yaw_s[A].mean()
proj = np.abs(P("right_hip")[:, 0] - P("left_hip")[:, 0])
alpha = np.degrees(np.arccos(np.clip(proj / HIPW_ADDR, 0, 1)))   # angle of hip line out of the picture plane
alpha_s = np.convolve(np.pad(alpha, 2, mode="edge"), np.ones(5) / 5, "valid")
al_a = alpha_s[A].mean()

r = dict(
    px_per_in=PX_IN, height_px_addr=H_ADDR, cam_shift_max_px=float(np.abs(shifts[: i_imp + 1]).max()),
    roll_deg_range=(float(np.degrees(rolls[: i_imp + 1].min())), float(np.degrees(rolls[: i_imp + 1].max()))),
    takeaway=t[i0], top=t[i_top], ds_start=t[i_ds], impact=T_IMP,
    backswing=t[i_top] - t[i0], pause=t[i_ds] - t[i_top], downswing=T_IMP - t[i_ds],
    spine_addr=np.mean([spine(i) for i in A]), spine_top=spine(i_top), spine_imp=spine(i_imp),
    lead_knee=(np.mean([knee(i, "right") for i in A]), knee(i_top, "right"), knee(i_imp, "right")),
    trail_knee=(np.mean([knee(i, "left") for i in A]), knee(i_top, "left"), knee(i_imp, "left")),
    head_top=tuple(hd(i_top)), head_imp=tuple(hd(i_imp)), head_max=float(dist[km]), head_max_t=float(t[sw][km]),
    hip3d_top=yaw_s[i_top] - yaw_a, hip3d_imp=yaw_s[i_imp] - yaw_a, hip3d_max_back=float((yaw_s[i0:i_imp] - yaw_a).max()),
    hipw_addr=al_a, hipw_top=alpha_s[i_top], hipw_imp=alpha_s[i_imp],
)
r["tempo"] = r["backswing"] / r["downswing"]
for k, v in r.items(): print(f"{k:16s}", np.round(v, 2) if not isinstance(v, tuple) else tuple(np.round(v, 2)))
print("ball-check: mat shift at 13.73 s =", shifts[i_imp].round(1), "(ball moved -2.4,-21.5 px between 10.4 and 13.7 s)")
print("hip3d every 3 frames takeaway->impact:", np.round(yaw_s[i0:i_imp + 1:3] - yaw_a))
print("hip width angle every 3 frames:", np.round(alpha_s[i0:i_imp + 1:3] - al_a))
json.dump({k: (list(v) if isinstance(v, tuple) else float(v)) for k, v in r.items()}, open("measures.json", "w"), indent=1)
np.save("keyframes.npy", np.array([i0, i_top, i_ds, i_imp]))
