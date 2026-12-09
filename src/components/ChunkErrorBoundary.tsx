import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { triggerControlledReload } from '../utils/swBridge';

interface ChunkErrorBoundaryProps {
  sectionTitle?: string;
  resetKey?: string;
  onRetry?: () => void;
  onHardReload?: () => void;
  children: React.ReactNode;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  offlineNotice: boolean;
}

export class ChunkErrorBoundary extends React.Component<
  ChunkErrorBoundaryProps,
  ChunkErrorBoundaryState
> {
  constructor(props: ChunkErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '', offlineNotice: false };
  }

  static getDerivedStateFromError(error: unknown): ChunkErrorBoundaryState {
    const msg = error instanceof Error ? error.message : String(error ?? 'خطای ناشناخته');
    return { hasError: true, errorMessage: msg, offlineNotice: false };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo): void {
    console.error('[Nazmyar][LazyChunkError]', {
      section: this.props.sectionTitle ?? 'بخش برنامه',
      message: error instanceof Error ? error.message : String(error),
      error,
      componentStack: errorInfo.componentStack,
    });
  }

  componentDidUpdate(prevProps: ChunkErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: '', offlineNotice: false });
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '', offlineNotice: false });
    this.props.onRetry?.();
  };

  private handleReload = (): void => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setState({ offlineNotice: true });
      return;
    }
    if (this.props.onHardReload) {
      this.props.onHardReload();
      return;
    }
    triggerControlledReload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="rounded-2xl border border-rose-200 bg-white p-6 shadow-sm dark:border-rose-900/60 dark:bg-[#1E293B]"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                خطا در بارگذاری {this.props.sectionTitle ?? 'این بخش'}
              </h2>
              <p className="mt-1 text-xs leading-6 text-slate-600 dark:text-slate-300">
                بارگذاری ماژول بخش با مشکل مواجه شد. داده‌های شما در حافظه محلی سالم هستند و سایر بخش‌های برنامه بدون اختلال کار می‌کنند.
              </p>
              {this.state.offlineNotice && (
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                  در حالت آفلاین بارگذاری مجدد کامل انجام نمی‌شود؛ پس از اتصال به اینترنت دوباره تلاش کنید یا به سایر بخش‌های ذخیره‌شده بروید.
                </p>
              )}
              {this.state.errorMessage && (
                <p
                  dir="ltr"
                  className="mt-2 rounded-lg bg-slate-100 px-3 py-1.5 font-mono text-[11px] text-slate-700 dark:bg-[#0F172A] dark:text-slate-300"
                >
                  {this.state.errorMessage}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--app-accent)] px-4 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>تلاش مجدد</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-[#334155] dark:bg-[#0F172A] dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>بارگذاری مجدد صفحه</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
