import L from 'leaflet';

/**
 * Universal Leaflet patch to prevent:
 * "Uncaught TypeError: Cannot read properties of undefined (reading '_leaflet_pos')"
 * 
 * In React (especially StrictMode or route transitions), Leaflet map instances
 * can be removed while timers, animations (flyTo/panTo), resize observers,
 * or layer callbacks are still executing in the event loop.
 * Leaflet internally calls getPosition(this._mapPane), PosAnimation getPosition(el),
 * and Popup/Marker adjustPan methods without null-checking elements.
 */
export function applyLeafletPatches() {
  if (typeof window === 'undefined' || !L) return;

  // 1. Guard DomUtil.getPosition and setPosition
  if (L.DomUtil) {
    const origGetPosition = L.DomUtil.getPosition;
    L.DomUtil.getPosition = function (el: any) {
      if (!el || typeof el !== 'object') {
        return new L.Point(0, 0);
      }
      try {
        if (origGetPosition) {
          const res = origGetPosition.call(L.DomUtil, el);
          return res || new L.Point(0, 0);
        }
      } catch {
        // Fallback
      }
      return (el && el._leaflet_pos) || new L.Point(0, 0);
    };

    const origSetPosition = L.DomUtil.setPosition;
    L.DomUtil.setPosition = function (el: any, point: any) {
      if (!el || typeof el !== 'object') return;
      try {
        if (origSetPosition) {
          origSetPosition.call(L.DomUtil, el, point);
        } else {
          el._leaflet_pos = point;
        }
      } catch {
        if (el) {
          el._leaflet_pos = point;
        }
      }
    };
  }

  // 2. Guard Map.prototype._getMapPanePos (Primary root cause of _leaflet_pos error)
  if (L.Map && L.Map.prototype) {
    const origGetMapPanePos = (L.Map.prototype as any)._getMapPanePos;
    (L.Map.prototype as any)._getMapPanePos = function () {
      if (!this || !this._mapPane) {
        return new L.Point(0, 0);
      }
      try {
        if (origGetMapPanePos) {
          const pos = origGetMapPanePos.call(this);
          return pos || new L.Point(0, 0);
        }
      } catch {
        // ignore
      }
      return (this._mapPane && this._mapPane._leaflet_pos) || new L.Point(0, 0);
    };

    const origRawPanBy = (L.Map.prototype as any)._rawPanBy;
    if (origRawPanBy) {
      (L.Map.prototype as any)._rawPanBy = function (offset: any) {
        if (!this || !this._mapPane) return;
        try {
          origRawPanBy.call(this, offset);
        } catch {
          // ignore
        }
      };
    }

    const origGetPixelOrigin = (L.Map.prototype as any).getPixelOrigin;
    if (origGetPixelOrigin) {
      (L.Map.prototype as any).getPixelOrigin = function () {
        if (!this || !this._loaded || !this._pixelOrigin) {
          return new L.Point(0, 0);
        }
        try {
          return origGetPixelOrigin.call(this);
        } catch {
          return this._pixelOrigin || new L.Point(0, 0);
        }
      };
    }

    const origGetSize = (L.Map.prototype as any).getSize;
    if (origGetSize) {
      (L.Map.prototype as any).getSize = function () {
        if (!this || !this._container) {
          return new L.Point(0, 0);
        }
        try {
          return origGetSize.call(this);
        } catch {
          return new L.Point(0, 0);
        }
      };
    }
  }

  // 3. Guard PosAnimation.prototype.run and _step
  if (L.PosAnimation && L.PosAnimation.prototype) {
    const origRun = L.PosAnimation.prototype.run;
    L.PosAnimation.prototype.run = function (el: any, newPos: any, duration: any, easeLinearity: any) {
      if (!el) return this;
      try {
        return origRun.call(this, el, newPos, duration, easeLinearity);
      } catch {
        return this;
      }
    };

    const origStep = (L.PosAnimation.prototype as any)._step;
    if (origStep) {
      (L.PosAnimation.prototype as any)._step = function (round: any) {
        if (!this._el) {
          try {
            this.stop();
          } catch {
            // ignore
          }
          return;
        }
        try {
          origStep.call(this, round);
        } catch {
          try {
            this.stop();
          } catch {
            // ignore
          }
        }
      };
    }
  }

  // 4. Guard Popup.prototype._adjustPan
  if (L.Popup && L.Popup.prototype) {
    const origAdjustPan = (L.Popup.prototype as any)._adjustPan;
    if (origAdjustPan) {
      (L.Popup.prototype as any)._adjustPan = function () {
        if (!this._container || !this._map || !(this._map as any)._mapPane) return;
        try {
          origAdjustPan.call(this);
        } catch {
          // ignore
        }
      };
    }
  }
}

// Auto-run on import
applyLeafletPatches();
