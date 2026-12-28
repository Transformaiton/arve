"""Scan merged footage for shots that should not stay in the edit.
  python pipeline/assemble-scan.py <video> <out.json> [yunet.onnx]
Writes {"duration", "ranges": [{"start", "end", "reason"}]} with reasons:
  black     the picture is almost black
  white     the picture is almost blank white
  blur      the picture is too soft to read
  no-face   a talking-head stretch with no face, when the rest of the video has one
Needs only FFmpeg and the standard library. Face detection runs when OpenCV and the YuNet model are available.
"""
import json, subprocess, sys
from pathlib import Path

video, output = sys.argv[1], sys.argv[2]
model = sys.argv[3] if len(sys.argv) > 3 else ''
STEP = 0.5
WIDTH, HEIGHT = 160, 284

probe = json.loads(subprocess.run(
    ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'json', video],
    capture_output=True, check=True, text=True).stdout)
duration = float(probe['format']['duration'])

raw = subprocess.run(
    ['ffmpeg', '-v', 'error', '-i', video, '-vf', f'fps={1 / STEP},scale={WIDTH}:{HEIGHT},format=gray', '-f', 'rawvideo', '-'],
    capture_output=True, check=True).stdout
frame_size = WIDTH * HEIGHT
frames = [raw[i:i + frame_size] for i in range(0, len(raw) - frame_size + 1, frame_size)]

def mean(buf):
    return sum(buf) / max(1, len(buf))

def blur_score(buf):
    # Neighbour difference: a sharp frame changes a lot from pixel to pixel.
    total, n = 0, 0
    for y in range(0, HEIGHT, 2):
        row = y * WIDTH
        for x in range(0, WIDTH - 1, 2):
            total += abs(buf[row + x] - buf[row + x + 1])
            n += 1
    return total / max(1, n)

def variance(buf):
    avg = mean(buf)
    return sum((p - avg) ** 2 for p in buf[::8]) / max(1, len(buf[::8]))

faces = None
if model and Path(model).exists():
    try:
        import cv2
        cap = cv2.VideoCapture(video)
        fps = cap.get(cv2.CAP_PROP_FPS) or 30
        w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        scale = 640 / max(w, h, 1)
        size = (max(1, round(w * scale)), max(1, round(h * scale)))
        detector = cv2.FaceDetectorYN.create(model, '', size, 0.6, 0.3, 50)
        faces, index = [], 0
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            t = index / fps
            if not faces or t + 1e-6 >= len(faces) * STEP:
                _, found = detector.detect(cv2.resize(frame, size))
                faces.append(found is not None and len(found) > 0)
            index += 1
        cap.release()
    except Exception:
        faces = None

face_share = (sum(1 for hit in faces if hit) / len(faces)) if faces else 0
talking = face_share >= 0.3

samples = []
for i, buf in enumerate(frames):
    t = i * STEP
    light = mean(buf)
    sharp = blur_score(buf)
    spread = variance(buf)
    reason = None
    if light < 18:
        reason = 'black'
    elif light > 242:
        reason = 'white'
    elif spread > 18 and sharp < 4.2:
        reason = 'blur'
    elif talking and faces and i < len(faces) and not faces[i]:
        reason = 'no-face'
    samples.append((t, reason))

ranges, start, reason = [], None, None
for t, why in samples + [(duration, None)]:
    if why != reason:
        if reason and start is not None and t - start >= 0.8:
            ranges.append({'start': round(start, 3), 'end': round(min(t, duration), 3), 'reason': reason})
        start, reason = (t, why) if why else (None, None)

Path(output).write_text(json.dumps({'duration': round(duration, 3), 'talking': talking, 'faceShare': round(face_share, 3), 'ranges': ranges}, indent=1) + '\n')
print(f'Scanned {len(frames)} frames; {len(ranges)} bad stretch(es).')
