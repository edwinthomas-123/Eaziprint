import './utils/leafletPatch';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Patch CSSStyleSheet to prevent CORS security errors when libraries like dom-to-image read cross-origin rules
try {
  const originalCssRules = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'cssRules');
  if (originalCssRules && originalCssRules.get) {
    const originalGet = originalCssRules.get;
    Object.defineProperty(CSSStyleSheet.prototype, 'cssRules', {
      get() {
        try {
          return originalGet.call(this);
        } catch (e) {
          console.warn('Gracefully bypassed CORS restriction on CSSStyleSheet.cssRules:', e);
          return [];
        }
      },
      enumerable: true,
      configurable: true,
    });
  }
} catch (e) {
  console.error('Failed to patch CSSStyleSheet.cssRules:', e);
}

try {
  const originalRules = Object.getOwnPropertyDescriptor(CSSStyleSheet.prototype, 'rules');
  if (originalRules && originalRules.get) {
    const originalGet = originalRules.get;
    Object.defineProperty(CSSStyleSheet.prototype, 'rules', {
      get() {
        try {
          return originalGet.call(this);
        } catch (e) {
          return [];
        }
      },
      enumerable: true,
      configurable: true,
    });
  }
} catch (e) {
  console.error('Failed to patch CSSStyleSheet.rules:', e);
}

import React, { Component, ReactNode } from 'react';

function isDynamicChunkError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '');
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('ChunkLoadError')
  );
}

function reloadOnceForStaleChunks(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const lastReload = Number(sessionStorage.getItem('eaziprints_chunk_reload_ts') || '0');
    if (Date.now() - lastReload > 15_000) {
      sessionStorage.setItem('eaziprints_chunk_reload_ts', String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {}
  return false;
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    reloadOnceForStaleChunks();
  });
}

interface ErrorBoundaryProps {
  children?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class RootErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  props: ErrorBoundaryProps;
  state: ErrorBoundaryState = { hasError: false, error: null };

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.props = props;
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[EaziPrints] Startup rendering error:', error, errorInfo);
    if (isDynamicChunkError(error)) {
      reloadOnceForStaleChunks();
    }
  }

  handleReload = () => {
    try {
      sessionStorage.removeItem('eaziprints_chunk_reload_ts');
    } catch (_) {}
    window.location.reload();
  };

  handleGoHome = () => {
    window.location.href = window.location.protocol === 'file:' ? '#/' : '/';
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#f8f9fb',
          color: '#0f172a',
          padding: '24px',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          textAlign: 'center'
        }}>
          <h1 style={{ fontSize: '20px', fontWeight: 700, margin: '0 0 8px 0', letterSpacing: '-0.02em' }}>
            Something went wrong
          </h1>
          <p style={{ color: '#64748b', fontSize: '14px', maxWidth: '400px', margin: '0 0 24px 0', lineHeight: 1.5 }}>
            Please reload the page to continue using EaziPrints.
          </p>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              onClick={this.handleReload}
              style={{
                backgroundColor: '#0f172a',
                color: '#ffffff',
                border: 'none',
                padding: '10px 20px',
                borderRadius: '10px',
                fontWeight: 600,
                fontSize: '13px',
                cursor: 'pointer'
              }}
            >
              Reload Page
            </button>
            <button
              onClick={this.handleGoHome}
              style={{
                backgroundColor: '#ffffff',
                color: '#334155',
                border: '1px solid #cbd5e1',
                padding: '10px 20px',
                borderRadius: '10px',
                fontWeight: 600,
                fontSize: '13px',
                cursor: 'pointer'
              }}
            >
              Go Home
            </button>
          </div>

          {this.state.error?.message && (
            <div style={{
              marginTop: '24px',
              padding: '10px 14px',
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              fontSize: '12px',
              fontFamily: 'monospace',
              color: '#b91c1c',
              maxWidth: '480px',
              textAlign: 'left',
              wordBreak: 'break-word'
            }}>
              {this.state.error.message}
            </div>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </StrictMode>,
);
