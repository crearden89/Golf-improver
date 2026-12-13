"""Pose on every frame of the clip (862 frames), decoded straight from the video."""
import subprocess, numpy as np, mediapipe as mp, csv
W, H = 1080, 1920
SRC = "/mnt/user-data/uploads/IMG_3730.mov"
p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", SRC, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
pose = mp.solutions.pose.Pose(static_image_mode=True, model_complexity=1, min_detection_confidence=0.5)
names = [l.name.lower() for l in mp.solutions.pose.PoseLandmark]
rows, n = [], 0
while True:
    buf = p.stdout.read(W * H * 3)
    if len(buf) < W * H * 3: break
    img = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
    r = pose.process(img)
    row = {"f": n, "t": round(n / 30, 4), "ok": int(r.pose_landmarks is not None)}
    if r.pose_landmarks:
        for j, nm in enumerate(names):
            lm = r.pose_landmarks.landmark[j]; wl = r.pose_world_landmarks.landmark[j]
            row.update({nm + "_x": lm.x * W, nm + "_y": lm.y * H, nm + "_v": lm.visibility,
                        nm + "_wx": wl.x, nm + "_wy": wl.y, nm + "_wz": wl.z})
    rows.append(row); n += 1
keys = ["f", "t", "ok"] + [k for k in rows[[r["ok"] for r in rows].index(1)] if k not in ("f", "t", "ok")]
with open("pose_all.csv", "w", newline="") as fh:
    w = csv.DictWriter(fh, fieldnames=keys); w.writeheader(); w.writerows(rows)
print("frames", n, "detected", sum(r["ok"] for r in rows))
