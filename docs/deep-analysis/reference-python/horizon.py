import cv2, numpy as np, sys
def horizon(path):
    im = cv2.imread(path); H, S, V = cv2.split(cv2.cvtColor(im, cv2.COLOR_BGR2HSV))
    g = ((H > 30) & (H < 55) & (S > 90) & (V > 130))
    xs, ys = [], []
    for x in list(range(20, 350, 10)) + list(range(760, 1060, 10)):
        idx = np.where(g[400:900, x])[0]
        if len(idx): xs.append(x); ys.append(400 + idx[0])
    xs, ys = np.array(xs), np.array(ys); a, b = np.polyfit(xs, ys, 1)
    k = np.abs(ys - (a * xs + b)) < 10; a, b = np.polyfit(xs[k], ys[k], 1)
    return a, b
for p in sys.argv[1:]:
    a, b = horizon(p); print(p, "slope %.4f roll %.2f deg, y at x=540: %.1f" % (a, np.degrees(np.arctan(a)), a * 540 + b))
