"""Per-frame data for the coach video: smoothed joints, live numbers, club and ball paths."""
import json, cv2, numpy as np, pandas as pd
from scipy.signal import savgol_filter
from scipy.interpolate import PchipInterpolator
from horizon import horizon

pa = pd.read_csv("pose_all.csv"); N = len(pa); t = pa.t.values
J = ["nose", "left_ear", "right_ear", "left_shoulder", "right_shoulder", "left_elbow", "right_elbow", "left_wrist",
     "right_wrist", "left_hip", "right_hip", "left_knee", "right_knee", "left_ankle", "right_ankle"]
P = {j: np.stack([savgol_filter(pa[j + "_x"].values, 5, 2), savgol_filter(pa[j + "_y"].values, 5, 2)], 1) for j in J}

# key moments (from the measurement step)
M = json.load(open("measures.json"))
T_TA, T_TOP, T_DS, T_IMP = M["takeaway"], M["top"], M["ds_start"], 13.75
hands = (P["left_wrist"] + P["right_wrist"]) / 2
after = (t > T_IMP) & (t < 16.5)
T_FIN = float(t[after][np.argmin(hands[after, 1])])          # hands highest in the follow-through = finish
print("finish at", T_FIN)

# ---- camera roll + shift (for live angles and head movement) -----------------------------------
roll = np.full(N, np.radians(1.95)); shift = np.zeros((N, 2))
ref = None
for k in range(210):
    f = int(round((9.5 + k / 30) * 30)); img = f"full/g{k:04d}.jpg"
    a, _ = horizon(img); roll[f] = np.arctan(a)
    g = cv2.cvtColor(cv2.imread(img), cv2.COLOR_BGR2GRAY)[1350:1650, 60:330].astype(np.float32)
    if ref is None: ref = g
    (dx, dy), _ = cv2.phaseCorrelate(ref, g, cv2.createHanningWindow(g.shape[::-1], cv2.CV_32F))
    shift[f] = (dx, dy)
roll = savgol_filter(roll, 9, 1)

def lev(j):   # levelled, shake-corrected coordinates
    x = P[j][:, 0] - shift[:, 0] - 540; y = P[j][:, 1] - shift[:, 1] - 960
    c, s = np.cos(roll), np.sin(roll)
    return np.stack([x * c + y * s, -x * s + y * c], 1)
L = {j: lev(j) for j in J}
sh = (L["left_shoulder"] + L["right_shoulder"]) / 2; hp = (L["left_hip"] + L["right_hip"]) / 2
v = sh - hp; spine = np.degrees(np.arctan2(np.abs(v[:, 0]), -v[:, 1]))
def knee(s):
    a = L[s + "_hip"] - L[s + "_knee"]; b = L[s + "_ankle"] - L[s + "_knee"]
    cosv = (a * b).sum(1) / np.linalg.norm(a, axis=1) / np.linalg.norm(b, axis=1)
    return 180 - np.degrees(np.arccos(np.clip(cosv, -1, 1)))
lead_knee, trail_knee = knee("right"), knee("left")          # left-handed: lead = right side
PX_IN = M["px_per_in"]
A = (t >= T_TA - 0.5) & (t < T_TA)
head = (L["left_ear"] + L["right_ear"]) / 2
head = np.stack([savgol_filter(head[:, 0], 7, 2), savgol_filter(head[:, 1], 7, 2)], 1)
head_mv = np.linalg.norm(head - head[A].mean(0), axis=1) / PX_IN
wv = np.stack([pa["right_hip_wx"] - pa["left_hip_wx"], pa["right_hip_wz"] - pa["left_hip_wz"]], 1)
yaw = np.degrees(np.unwrap(np.arctan2(wv[:, 1], wv[:, 0]))); yaw = savgol_filter(yaw, 9, 2)
hip_turn = yaw - yaw[A].mean()          # + = turned back (closed), - = open toward target

# ---- club path: hand-placed clubhead points, joined with a monotone spline ----------------------
CLUB = [(10.2, 320, 1555), (10.4, 339, 1555), (10.6, 424, 1500), (10.8, 567, 1324), (11.0, 742, 976),
        (11.2, 945, 503), (11.4, 970, 215), (11.6, 870, 155), (11.8, 727, 303), (12.0, 609, 485),
        (12.2, 533, 642), (12.4, 588, 660), (12.6, 591, 648), (12.8, 573, 648), (12.9, 600, 648),
        (13.0, 642, 476), (13.1, 703, 388), (13.2, 770, 303), (13.3, 836, 248), (13.4, 906, 303),
        (13.467, 900, 436), (13.533, 748, 821), (13.6, 564, 1279), (13.633, 467, 1361), (13.667, 370, 1561),
        (13.7, 345, 1552), (13.733, 352, 1524), (13.767, 370, 1448), (13.8, 424, 1330), (13.867, 512, 1158),
        (13.933, 621, 982), (14.2, 891, 394), (14.3, 948, 227), (14.5, 1000, -150), (14.7, 850, -200),
        (14.9, 670, 306), (15.1, 585, 458), (15.2, 567, 458)]
ct, cx, cy = map(np.array, zip(*CLUB))
fx, fy = PchipInterpolator(ct, cx), PchipInterpolator(ct, cy)
club = {}
for f in range(N):
    if 10.2 <= t[f] <= 15.2: club[f] = (float(fx(t[f])), float(fy(t[f])))
# ball: on the mat until impact (detected), then the launch points found after impact
BALL_FLIGHT = [(13.767, 377, 1446), (13.8, 416, 1235), (13.833, 433, 1129), (13.867, 448, 1045),
               (13.9, 460, 973), (13.933, 470, 912)]
ball = {}
LOW, HIGH = np.array([18, 150, 70]), np.array([33, 255, 255])
last = (373, 1470)
for k in range(210):
    tt = 9.5 + k / 30; f = int(round(tt * 30))
    if tt > 13.74: break
    im = cv2.imread(f"full/g{k:04d}.jpg")
    x0, y0 = int(last[0] - 60), int(last[1] - 60)
    m = cv2.inRange(cv2.cvtColor(im[y0:y0 + 120, x0:x0 + 120], cv2.COLOR_BGR2HSV), LOW, HIGH)
    n, lab, st, cen = cv2.connectedComponentsWithStats(m)
    cs = [cen[i] for i in range(1, n) if st[i, 4] >= 15]
    if cs:
        c = min(cs, key=lambda q: np.hypot(q[0] - 60, q[1] - 60)); last = (x0 + c[0], y0 + c[1])
    ball[f] = (float(last[0]), float(last[1]))

out = dict(N=N, T_TA=T_TA, T_TOP=T_TOP, T_DS=T_DS, T_IMP=T_IMP, T_FIN=T_FIN,
           joints={j: P[j].round(1).tolist() for j in J},
           spine=spine.round(1).tolist(), lead_knee=lead_knee.round(1).tolist(), trail_knee=trail_knee.round(1).tolist(),
           head_mv=head_mv.round(2).tolist(), hip_turn=hip_turn.round(1).tolist(),
           club={str(k): v for k, v in club.items()}, ball={str(k): v for k, v in ball.items()},
           ball_flight=BALL_FLIGHT, M=M)
json.dump(out, open("track.json", "w"))
i_imp = int(np.argmin(np.abs(t - 13.733))); i_top = int(np.argmin(np.abs(t - T_TOP)))
print("check spine addr/top/imp", spine[A].mean().round(1), spine[i_top].round(1), spine[i_imp].round(1))
print("head max takeaway->impact", head_mv[(t >= T_TA) & (t <= 13.733)].max().round(2))
print("hip turn top / impact", hip_turn[i_top].round(1), hip_turn[i_imp].round(1))
print("ball frames", len(ball), "club frames", len(club))
