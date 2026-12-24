/*! jscanify v1.4.3-hardened | (c) ColonelParrot and other contributors | MIT License */

function distance(p1, p2) {
  return Math.hypot(p1.x - p2.x, p1.y - p2.y);
}

function getCv() {
  return typeof window !== 'undefined' ? window.cv : null;
}

export default class jscanify {
  constructor() {}

  /**
   * Finds the largest paper/card contour within an OpenCV Mat.
   * Frees every intermediate WASM Mat to prevent memory leaks.
   * @param {*} img cv.Mat image to process
   * @returns largest contour cv.Mat (caller MUST .delete()) or null
   */
  findPaperContour(img) {
    const cv = getCv();
    if (!cv || !img) return null;

    const imgCanny = new cv.Mat();
    const imgBlur = new cv.Mat();
    const imgThresh = new cv.Mat();
    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    let maxContour = null;

    try {
      cv.Canny(img, imgCanny, 50, 200);
      cv.GaussianBlur(
        imgCanny,
        imgBlur,
        new cv.Size(3, 3),
        0,
        0,
        cv.BORDER_DEFAULT
      );
      cv.threshold(imgBlur, imgThresh, 0, 255, cv.THRESH_OTSU);

      cv.findContours(
        imgThresh,
        contours,
        hierarchy,
        cv.RETR_CCOMP,
        cv.CHAIN_APPROX_SIMPLE
      );

      let maxArea = 0;
      let maxContourIndex = -1;
      const count = contours.size();
      for (let i = 0; i < count; ++i) {
        const c = contours.get(i);
        const contourArea = cv.contourArea(c);
        if (contourArea > maxArea) {
          maxArea = contourArea;
          maxContourIndex = i;
        }
        c.delete();
      }

      if (maxContourIndex >= 0) {
        maxContour = contours.get(maxContourIndex);
      }
    } finally {
      imgCanny.delete();
      imgBlur.delete();
      imgThresh.delete();
      contours.delete();
      hierarchy.delete();
    }

    return maxContour;
  }

  highlightPaper(image, options) {
    const cv = getCv();
    if (!cv || !image) return null;

    const opts = options || {};
    const color = opts.color || 'orange';
    const thickness = opts.thickness || 10;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const img = cv.imread(image);
    let maxContour = null;

    try {
      maxContour = this.findPaperContour(img);
      cv.imshow(canvas, img);
      if (maxContour && ctx) {
        const {
          topLeftCorner,
          topRightCorner,
          bottomLeftCorner,
          bottomRightCorner,
        } = this.getCornerPoints(maxContour, img);

        if (
          topLeftCorner &&
          topRightCorner &&
          bottomLeftCorner &&
          bottomRightCorner
        ) {
          ctx.strokeStyle = color;
          ctx.lineWidth = thickness;
          ctx.beginPath();
          ctx.moveTo(topLeftCorner.x, topLeftCorner.y);
          ctx.lineTo(topRightCorner.x, topRightCorner.y);
          ctx.lineTo(bottomRightCorner.x, bottomRightCorner.y);
          ctx.lineTo(bottomLeftCorner.x, bottomLeftCorner.y);
          ctx.closePath();
          ctx.stroke();
        }
      }
    } finally {
      if (maxContour) maxContour.delete();
      img.delete();
    }
    return canvas;
  }

  extractPaper(image, resultWidth, resultHeight, cornerPoints) {
    const cv = getCv();
    if (!cv || !image) return null;

    const canvas = document.createElement('canvas');
    const img = cv.imread(image);
    let maxContour = null;
    let warpedDst = null;
    let srcTri = null;
    let dstTri = null;
    let M = null;

    try {
      maxContour = cornerPoints ? null : this.findPaperContour(img);
      if (maxContour == null && !cornerPoints) {
        return null;
      }

      const {
        topLeftCorner,
        topRightCorner,
        bottomLeftCorner,
        bottomRightCorner,
      } = cornerPoints || this.getCornerPoints(maxContour, img);

      if (
        !topLeftCorner ||
        !topRightCorner ||
        !bottomLeftCorner ||
        !bottomRightCorner
      ) {
        return null;
      }

      warpedDst = new cv.Mat();
      const dsize = new cv.Size(resultWidth, resultHeight);
      srcTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        topLeftCorner.x,
        topLeftCorner.y,
        topRightCorner.x,
        topRightCorner.y,
        bottomLeftCorner.x,
        bottomLeftCorner.y,
        bottomRightCorner.x,
        bottomRightCorner.y,
      ]);
      dstTri = cv.matFromArray(4, 1, cv.CV_32FC2, [
        0,
        0,
        resultWidth,
        0,
        0,
        resultHeight,
        resultWidth,
        resultHeight,
      ]);

      M = cv.getPerspectiveTransform(srcTri, dstTri);
      cv.warpPerspective(
        img,
        warpedDst,
        M,
        dsize,
        cv.INTER_CUBIC,
        cv.BORDER_REPLICATE,
        new cv.Scalar()
      );

      cv.imshow(canvas, warpedDst);
      return canvas;
    } finally {
      if (maxContour) maxContour.delete();
      if (srcTri) srcTri.delete();
      if (dstTri) dstTri.delete();
      if (M) M.delete();
      if (warpedDst) warpedDst.delete();
      img.delete();
    }
  }

  getCornerPoints(contour) {
    const cv = getCv();
    if (!cv || !contour) {
      return {
        topLeftCorner: null,
        topRightCorner: null,
        bottomLeftCorner: null,
        bottomRightCorner: null,
      };
    }

    const rect = cv.minAreaRect(contour);
    const center = rect.center;

    let topLeftCorner = null;
    let topLeftCornerDist = 0;
    let topRightCorner = null;
    let topRightCornerDist = 0;
    let bottomLeftCorner = null;
    let bottomLeftCornerDist = 0;
    let bottomRightCorner = null;
    let bottomRightCornerDist = 0;

    const data = contour.data32S;
    for (let i = 0; i < data.length; i += 2) {
      const point = { x: data[i], y: data[i + 1] };
      const dist = distance(point, center);
      if (point.x < center.x && point.y < center.y) {
        if (dist > topLeftCornerDist) {
          topLeftCorner = point;
          topLeftCornerDist = dist;
        }
      } else if (point.x > center.x && point.y < center.y) {
        if (dist > topRightCornerDist) {
          topRightCorner = point;
          topRightCornerDist = dist;
        }
      } else if (point.x < center.x && point.y > center.y) {
        if (dist > bottomLeftCornerDist) {
          bottomLeftCorner = point;
          bottomLeftCornerDist = dist;
        }
      } else if (point.x > center.x && point.y > center.y) {
        if (dist > bottomRightCornerDist) {
          bottomRightCorner = point;
          bottomRightCornerDist = dist;
        }
      }
    }

    return {
      topLeftCorner,
      topRightCorner,
      bottomLeftCorner,
      bottomRightCorner,
    };
  }
}

if (typeof window !== 'undefined') {
  window.jscanify = jscanify;
}
