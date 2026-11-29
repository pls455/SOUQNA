import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '../lib/errorReporting';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  stack: string;
}

// Catches any render/effect crash so the whole app never whitescreens.
// Shows a reloadable fallback with the error message (helps support).
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, stack: '' };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('app-error-boundary', error, info.componentStack);
    reportError(error.message || 'render crash', `${error.stack || ''}\n${info.componentStack || ''}`);
    this.setState({ stack: info.componentStack || '' });
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#F6F4EE] p-6 text-center" dir="rtl">
          <div className="text-5xl">⚠️</div>
          <h1 className="text-xl font-black text-[#1E2D20]">حدث خطأ غير متوقع</h1>
          <p className="text-sm text-stone-500 max-w-md">
            حدثت مشكلة أثناء عرض هذه الصفحة. أعد تحميل الصفحة، وإذا تكرر الخطأ تواصل مع الدعم.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-6 py-3 rounded-full bg-[#1E2D20] text-white text-sm font-black"
          >
            إعادة تحميل الصفحة
          </button>
          <details className="mt-4 max-w-lg text-left" dir="ltr">
            <summary className="text-xs text-stone-400 cursor-pointer">Error details</summary>
            <pre className="mt-2 text-[11px] text-red-700 whitespace-pre-wrap break-all bg-white rounded-xl p-3 border border-red-100">
              {String(this.state.error?.message || this.state.error)}
              {'\n\n'}
              {this.state.stack.slice(0, 800)}
            </pre>
          </details>
        </div>
      );
    }
    return this.props.children;
  }
}
