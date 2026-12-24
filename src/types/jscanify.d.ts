declare module 'jscanify/client' {
  export interface JscanifyPoint {
    x: number;
    y: number;
  }

  export interface JscanifyCorners {
    topLeftCorner?: JscanifyPoint | null;
    topRightCorner?: JscanifyPoint | null;
    bottomLeftCorner?: JscanifyPoint | null;
    bottomRightCorner?: JscanifyPoint | null;
  }

  export interface JscanifyHighlightOptions {
    color?: string;
    thickness?: number;
  }

  export default class jscanify {
    constructor();
    findPaperContour(img: any): any | null;
    getCornerPoints(contour: any, img?: any): JscanifyCorners;
    highlightPaper(
      image: HTMLCanvasElement | HTMLImageElement,
      options?: JscanifyHighlightOptions
    ): HTMLCanvasElement | null;
    extractPaper(
      image: HTMLCanvasElement | HTMLImageElement,
      resultWidth: number,
      resultHeight: number,
      cornerPoints?: JscanifyCorners
    ): HTMLCanvasElement | null;
  }
}

declare module '../utils/jscanify' {
  export interface JscanifyPoint {
    x: number;
    y: number;
  }

  export interface JscanifyCorners {
    topLeftCorner?: JscanifyPoint | null;
    topRightCorner?: JscanifyPoint | null;
    bottomLeftCorner?: JscanifyPoint | null;
    bottomRightCorner?: JscanifyPoint | null;
  }

  export interface JscanifyHighlightOptions {
    color?: string;
    thickness?: number;
  }

  export default class jscanify {
    constructor();
    findPaperContour(img: any): any | null;
    getCornerPoints(contour: any, img?: any): JscanifyCorners;
    highlightPaper(
      image: HTMLCanvasElement | HTMLImageElement,
      options?: JscanifyHighlightOptions
    ): HTMLCanvasElement | null;
    extractPaper(
      image: HTMLCanvasElement | HTMLImageElement,
      resultWidth: number,
      resultHeight: number,
      cornerPoints?: JscanifyCorners
    ): HTMLCanvasElement | null;
  }
}
