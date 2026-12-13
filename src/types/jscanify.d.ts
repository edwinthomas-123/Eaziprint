declare module 'jscanify/client' {
  export default class jscanify {
    constructor();
    highlightPaper(image: HTMLCanvasElement | HTMLImageElement): HTMLCanvasElement;
    extractPaper(image: HTMLCanvasElement | HTMLImageElement, resultWidth: number, resultHeight: number): HTMLCanvasElement;
  }
}

declare module '../utils/jscanify' {
  export default class jscanify {
    constructor();
    highlightPaper(image: HTMLCanvasElement | HTMLImageElement): HTMLCanvasElement;
    extractPaper(image: HTMLCanvasElement | HTMLImageElement, resultWidth: number, resultHeight: number): HTMLCanvasElement;
  }
}

