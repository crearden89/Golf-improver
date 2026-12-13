"""Reference implementation of the Deep analysis metrics (spec section 6).

Runs on the golden fixture (tracked joints + camera roll/shift + ball track) and writes the
expected numbers that the app's TypeScript port must reproduce. Pure maths, no images:
    python3 reference_metrics.py ../golden/cam-2026-12-13.landmarks.json ../golden/cam-2026-12-13.expected.json

Conventions: image pixels, y down. Every pixel threshold in the spec is written for a 1920 px
tall frame and scaled by frameHeight / 1920. Distances shown to the golfer are in cm.
"""
import json, math, sys
import numpy as np

CM_PER_IN = 2.54


def centred_mean(a, n):
    """Centred moving average of odd width n along axis 0, edges padded by repeating."""
    k = n // 2
    pad = np.concatenate([np.repeat(a[:1], k, 0), a, np.repeat(a[-1:], k, 0)])
    c = np.cumsum(np.concatenate([np.zeros_like(a[:1]), pad]), 0)
    return (c[n:] - c[:-n]) / n


def run(fx):
    fps, H, W = fx["fps"], fx["frameHeight"], fx["frameWidth"]
    N = len(fx["cameraRollRad"])
    t = np.arange(N) / fps
    roll = np.array(fx["cameraRollRad"]); shift = np.array(fx["cameraShiftPx"])
    lm = {k: centred_mean(np.array(v, float), 3) for k, v in fx["landmarks"].items()}

    # 1. level the picture: remove camera shake, then rotate out the phone tilt about the frame centre
    def lev(name):
        p = lm[name] - shift - [W / 2, H / 2]
        c, s = np.cos(roll), np.sin(roll)
        return np.stack([p[:, 0] * c + p[:, 1] * s, -p[:, 0] * s + p[:, 1] * c], 1)
    L = {k: lev(k) for k in lm}
    mid = lambda a, b: (L[a] + L[b]) / 2
    hands, shoulders, hips = mid("left_wrist", "right_wrist"), mid("left_shoulder", "right_shoulder"), mid("left_hip", "right_hip")
    head = mid("left_ear", "right_ear")

    # 2. scale
    px_per_cm = fx["heightPxAtAddress"] / fx["heightCm"]

    # 3. find the swing: first frame with hands above shoulder line (+50 px @1920)
    up = np.where(hands[:, 1] < shoulders[:, 1] + 50 * H / 1920)[0]
    i_up = int(up[0])
    # address = the 0.5 s just before the hands start moving: walk back from i_up while the
    # 9-frame mean hand speed is above 0.5 cm per frame (tracking jitter is ~0.3-0.7 per frame)
    speed = np.r_[0, np.linalg.norm(np.diff(hands, axis=0), axis=1)] / px_per_cm
    speed9 = centred_mean(speed[:, None], 9)[:, 0]
    i = i_up
    while i > 15 and speed9[i - 1] > 0.5:
        i -= 1
    A = np.arange(i - 15, i)                          # address window (0.5 s)
    a_hands = hands[A].mean(0)
    disp = np.linalg.norm(hands - a_hands, axis=1) / px_per_cm
    i2 = A[-1] + 1 + int(np.argmax(disp[A[-1] + 1:] > 5.0))           # 5 cm clear of address
    i_ta = i2
    while i_ta > A[-1] + 1 and disp[i_ta - 1] < disp[i_ta] and disp[i_ta - 1] > 1.3:
        i_ta -= 1

    # 4. impact from the ball: midpoint of last-on-mat and first-gone frames
    t_imp = (fx["ballLastOnMatTime"] + fx["ballFirstGoneTime"]) / 2
    i_imp = int(round(fx["ballLastOnMatTime"] * fps))                  # last frame with the ball on the mat
    audio_gap = abs(fx.get("audioPeakTime", t_imp) - t_imp)

    # 5. top = hands highest between takeaway and impact; downswing start = hands start dropping
    seg = np.arange(i_ta, i_imp)
    i_top = int(seg[np.argmin(hands[seg, 1])])
    top_y = hands[i_top, 1]
    drop = (hands[:, 1] - top_y) / px_per_cm
    i_ds = i_top + int(np.argmax(drop[i_top:] > 2.5))
    while i_ds > i_top and hands[i_ds - 1, 1] < hands[i_ds, 1] and drop[i_ds - 1] > 0.6:
        i_ds -= 1
    after = np.arange(i_imp + 1, min(N, i_imp + 1 + 2 * fps))
    i_fin = int(after[np.argmin(hands[after, 1])])

    # 6. angles
    def spine(ix):
        v = shoulders[ix] - hips[ix]
        return np.degrees(np.arctan2(np.abs(v[..., 0]), -v[..., 1]))
    def knee(side, ix):
        a = L[side + "_hip"][ix] - L[side + "_knee"][ix]; b = L[side + "_ankle"][ix] - L[side + "_knee"][ix]
        cosv = (a * b).sum(-1) / np.linalg.norm(a, axis=-1) / np.linalg.norm(b, axis=-1)
        return 180 - np.degrees(np.arccos(np.clip(cosv, -1, 1)))
    lead, trail = ("right", "left") if fx["handedness"] == "left" else ("left", "right")

    # 7. head: ear midpoint, distance from its address position, takeaway to impact
    a_head = head[A].mean(0)
    hv = (head - a_head) / px_per_cm
    sw = np.arange(i_ta, i_imp + 1)
    hd = np.linalg.norm(hv[sw], axis=1); k_max = int(np.argmax(hd))

    # 8. hip turn from 3D world landmarks: yaw of the hip line about the vertical axis
    w = {k: np.array(v) for k, v in fx["world"].items()}
    hl = w["right_hip"] - w["left_hip"]
    yaw = np.degrees(np.unwrap(np.arctan2(hl[:, 2], hl[:, 0])))
    yaw = centred_mean(yaw[:, None], 5)[:, 0]
    yaw_rel = yaw - yaw[A].mean()
    s = 1.0 if yaw_rel[i_top] >= 0 else -1.0                           # backswing direction defines "back"
    hip_back = float((s * yaw_rel[i_ta:i_top + 1]).max())
    hips_open = float(-s * yaw_rel[i_imp])

    back = (i_top - i_ta) / fps; down = t_imp - i_ds / fps
    m = {
        "pxPerCm": px_per_cm,
        "times": {"takeaway": i_ta / fps, "top": i_top / fps, "downswingStart": i_ds / fps, "impact": t_imp,
                  "finish": i_fin / fps, "addressWindow": [A[0] / fps, A[-1] / fps], "audioImpactGap": audio_gap},
        "frames": {"takeaway": int(i_ta), "top": i_top, "downswingStart": int(i_ds), "impact": i_imp, "finish": i_fin},
        "backswingS": back, "pauseS": (i_ds - i_top) / fps, "downswingS": down, "tempo": back / down,
        "spineDeg": {"address": float(spine(A).mean()), "top": float(spine(i_top)), "impact": float(spine(i_imp))},
        "leadKneeDeg": {"address": float(knee(lead, A).mean()), "top": float(knee(lead, i_top)), "impact": float(knee(lead, i_imp))},
        "trailKneeDeg": {"address": float(knee(trail, A).mean()), "top": float(knee(trail, i_top)), "impact": float(knee(trail, i_imp))},
        "headMaxCm": float(hd[k_max]), "headMaxTime": float(sw[k_max] / fps),
        "headAtImpactCm": float(np.linalg.norm(hv[i_imp])),
        "hipTurnBackDeg": hip_back, "hipsOpenAtImpactDeg": hips_open,
    }
    m["trailKneeStraightenDeg"] = m["trailKneeDeg"]["address"] - m["trailKneeDeg"]["top"]
    m["spineLossDeg"] = m["spineDeg"]["address"] - m["spineDeg"]["impact"]

    # 9. the nine checks (spec section 7)
    checks = [
        ("setupBend", 30 <= m["spineDeg"]["address"] <= 45),
        ("headSteady", m["headMaxCm"] <= 5.0),
        ("trailKneeLoads", m["trailKneeStraightenDeg"] >= 5.0),
        ("backswingTime", m["backswingS"] <= 1.2),
        ("downswingTime", m["downswingS"] <= 0.5),
        ("tempo", 2.5 <= m["tempo"] <= 3.5),
        ("postureHeld", m["spineLossDeg"] <= 5.0),
        ("hipTurnBack", m["hipTurnBackDeg"] >= 35.0),
        ("hipsOpenAtImpact", m["hipsOpenAtImpactDeg"] >= 25.0),
    ]
    m["checks"] = {k: bool(v) for k, v in checks}
    m["score"] = sum(m["checks"].values())
    return m


def rnd(o):
    if isinstance(o, dict): return {k: rnd(v) for k, v in o.items()}
    if isinstance(o, list): return [rnd(v) for v in o]
    if isinstance(o, float): return round(o, 3)
    return o


if __name__ == "__main__":
    fx = json.load(open(sys.argv[1]))
    m = rnd(run(fx))
    tol = {"times.*": 0.07, "backswingS": 0.07, "downswingS": 0.07, "tempo": 0.15, "spineDeg.*": 1.5,
           "leadKneeDeg.*": 3.0, "trailKneeDeg.*": 3.0, "headMaxCm": 0.5, "hipTurnBackDeg": 5.0,
           "hipsOpenAtImpactDeg": 5.0, "pxPerCm": 0.05, "score": 0, "checks.*": 0}
    out = {"source": "reference_metrics.py on cam-2026-12-13.landmarks.json", "expected": m, "tolerance": tol}
    json.dump(out, open(sys.argv[2], "w"), indent=1)
    print(json.dumps(m, indent=1))
