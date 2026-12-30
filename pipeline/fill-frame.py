"""Crop letterbox bars and fill a 9:16 frame.
  python pipeline/fill-frame.py detect <jpg>          -> prints crop=w:h:x:y or none
  python pipeline/fill-frame.py cropjpg <in> <out>     -> filled 360x640 jpeg
"""
import sys
import cv2
import numpy as np

def band(im):
    gray = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    row = gray.mean(axis=1)
    # White or near-white bars, and also near-black bars.
    content = np.where((row < 210) & (row > 18))[0]
    if content.size == 0:
        return None
    top, bot = int(content[0]), int(content[-1])
    h, w = gray.shape
    if bot - top + 1 >= h * 0.78:
        return None
    return 0, top, w, bot - top + 1

def detect(path):
    im = cv2.imread(path)
    if im is None:
        print('none')
        return
    found = band(im)
    if not found:
        print('none')
        return
    x, y, w, h = found
    print(f'{w}:{h}:{x}:{y}')

def cropjpg(src, dest):
    im = cv2.imread(src)
    if im is None:
        raise SystemExit('no image')
    found = band(im)
    if found:
        x, y, w, h = found
        im = im[y:y + h, x:x + w]
    ih, iw = im.shape[:2]
    target_ratio = 9 / 16
    if iw / ih > target_ratio:
        new_w = max(1, int(ih * target_ratio))
        left = max(0, (iw - new_w) // 2)
        im = im[:, left:left + new_w]
    else:
        new_h = max(1, int(iw / target_ratio))
        top = max(0, (ih - new_h) // 2)
        im = im[top:top + new_h, :]
    im = cv2.resize(im, (360, 640), interpolation=cv2.INTER_AREA)
    cv2.imwrite(dest, im, [int(cv2.IMWRITE_JPEG_QUALITY), 86])

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'detect':
        detect(sys.argv[2])
    elif cmd == 'cropjpg':
        cropjpg(sys.argv[2], sys.argv[3])
    else:
        raise SystemExit('usage: fill-frame.py detect|cropjpg ...')
