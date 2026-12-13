import glob, csv, cv2, mediapipe as mp
files = sorted(glob.glob("full/g*.jpg"))
pose = mp.solutions.pose.Pose(static_image_mode=True, model_complexity=1, min_detection_confidence=0.5)
names = [l.name.lower() for l in mp.solutions.pose.PoseLandmark]
rows = []
for k, f in enumerate(files):
    img = cv2.imread(f); h, w = img.shape[:2]
    res = pose.process(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    row = {"k": k, "t": round(9.5 + k / 30, 4), "ok": int(res.pose_landmarks is not None)}
    for j, n in enumerate(names):
        if res.pose_landmarks:
            lm = res.pose_landmarks.landmark[j]; wl = res.pose_world_landmarks.landmark[j]
            row.update({n + "_x": lm.x * w, n + "_y": lm.y * h, n + "_v": lm.visibility,
                        n + "_wx": wl.x, n + "_wy": wl.y, n + "_wz": wl.z})
    rows.append(row)
keys = sorted({k for r in rows for k in r}, key=lambda s: (s not in ("k", "t", "ok"), s))
with open("pose_full.csv", "w", newline="") as fh:
    wr = csv.DictWriter(fh, fieldnames=keys); wr.writeheader(); wr.writerows(rows)
print(len(rows), sum(r["ok"] for r in rows))
