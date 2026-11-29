import { Component, type ErrorInfo, type ReactNode } from 'react';
import { firebaseConfig } from '../firebase';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
}

export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '', isQuotaError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error.message || 'Terjadi kesalahan pada aplikasi.';
    const isQuotaError =
      raw.includes('Quota exceeded') ||
      raw.includes('resource-exhausted') ||
      raw.includes('Free daily read units');
    return {
      hasError: true,
      message: raw,
      isQuotaError,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let parsedError = this.state.message;
    try {
      const json = JSON.parse(this.state.message) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (json && json.error) {
        parsedError = `${json.error} (${json.operationType ?? 'op'} · ${json.path ?? '-'})`;
      }
    } catch {
      // keep raw message
    }

    const quotaUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-dvh bg-[#f8f9fa] flex items-center justify-center p-4 text-[#212529]">
        <div className="max-w-lg w-full bg-white border border-[#dee2e6] rounded-xl shadow-sm p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#f8d7da] text-[#d01f3c] flex items-center justify-center shrink-0">
              <i className="bi bi-exclamation-triangle-fill text-lg" />
            </div>
            <div>
              <h2 className="m-0 text-base font-bold text-[#212529]">
                {this.state.isQuotaError
                  ? 'Kuota Harian Database Tercapai'
                  : 'Terjadi Gangguan Akses Database'}
              </h2>
              <p className="m-0 text-xs text-[#6c757d]">
                Portal Vendor SiCepat Ekspres
              </p>
            </div>
          </div>

          <p className="m-0 text-sm text-[#495057] leading-relaxed">
            {this.state.isQuotaError
              ? 'Batas penggunaan harian gratis Firestore telah tercapai. Kuota akan direset keesokan harinya, atau Anda dapat meningkatkan paket di Firebase Console.'
              : 'Permintaan ke database Firestore gagal diproses. Silakan muat ulang halaman atau masuk ulang dengan akun Google terverifikasi.'}
          </p>

          {this.state.isQuotaError && (
            <a
              href={quotaUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#d01f3c] hover:underline"
            >
              <span>Buka Halaman Kuota Firebase Console</span>
              <i className="bi bi-box-arrow-up-right" />
            </a>
          )}

          <div className="bg-[#f8f9fa] border border-[#dee2e6] rounded-lg p-3 text-xs font-mono text-[#6c757d] break-all max-h-36 overflow-y-auto">
            {parsedError}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-xs font-semibold bg-[#d01f3c] hover:bg-[#bb1a35] text-white rounded-lg border-0 cursor-pointer"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      </div>
    );
  }
}
