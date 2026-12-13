import glob, cv2, numpy as np, mediapipe as mp
pose = mp.solutions.pose.Pose(static_image_mode=True, model_complexity=1, enable_segmentation=True)
L = mp.solutions.pose.PoseLandmark
out = []
for f in sorted(glob.glob("up/u*.jpg")):
    img = cv2.imread(f); h, w = img.shape[:2]
    r = pose.process(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    lm = r.pose_landmarks.landmark
    p = lambda i: np.array([lm[i].x * w, lm[i].y * h])
    m = (r.segmentation_mask > 0.5).astype(np.uint8)
    ear = (p(L.LEFT_EAR) + p(L.RIGHT_EAR)) / 2
    cols = slice(int(ear[0] - 60), int(ear[0] + 60))
    ys = np.where(m[:, cols].any(1))[0]
    crown = ys.min()
    heel = max(p(L.LEFT_HEEL)[1], p(L.RIGHT_HEEL)[1], p(L.LEFT_FOOT_INDEX)[1], p(L.RIGHT_FOOT_INDEX)[1])
    Hpx = heel - crown
    seg = lambda a, b: np.linalg.norm(p(a) - p(b))
    thigh = (seg(L.LEFT_HIP, L.LEFT_KNEE) + seg(L.RIGHT_HIP, L.RIGHT_KNEE)) / 2
    shank = (seg(L.LEFT_KNEE, L.LEFT_ANKLE) + seg(L.RIGHT_KNEE, L.RIGHT_ANKLE)) / 2
    torso = np.linalg.norm((p(L.LEFT_SHOULDER) + p(L.RIGHT_SHOULDER)) / 2 - (p(L.LEFT_HIP) + p(L.RIGHT_HIP)) / 2)
    out.append((Hpx, thigh / Hpx, shank / Hpx, torso / Hpx))
    print(f, "crown", crown, "heel", round(heel), "H px", round(Hpx), "ratios thigh %.3f shank %.3f torso %.3f" % out[-1][1:])
o = np.array(out)
np.save("ratios.npy", np.median(o[:, 1:], 0)); print("median ratios", np.median(o[:, 1:], 0).round(3))
cv2.imwrite("mask_check.jpg", cv2.resize(np.dstack([m * 255] * 3) // 2 + img // 2, (360, 640)))
# hip landmark width when upright (hips roughly square to the camera)
hw = []
for f in sorted(glob.glob("up/u*.jpg")):
    img = cv2.imread(f); h, w = img.shape[:2]
    lm = pose.process(cv2.cvtColor(img, cv2.COLOR_BGR2RGB)).pose_landmarks.landmark
    hw.append(abs(lm[L.LEFT_HIP].x - lm[L.RIGHT_HIP].x) * w)
print("upright hip width px", np.round(hw, 1), "median", np.median(hw))
np.save("hipw_up.npy", np.median(hw))
