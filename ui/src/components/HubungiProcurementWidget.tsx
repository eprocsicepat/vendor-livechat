import { useState } from 'react';

interface HubungiProcurementWidgetProps {
  mode?: 'public' | 'portal';
  onOpenLiveChat: () => void;
}

export default function HubungiProcurementWidget({
  mode = 'public',
  onOpenLiveChat,
}: HubungiProcurementWidgetProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {open && (
        <div
          role="dialog"
          aria-label="Hubungi Procurement"
          className="fixed bottom-[100px] right-4 sm:bottom-[124px] sm:right-6 z-40 w-[min(340px,calc(100vw-2rem))] bg-white border border-slate-200 rounded-xl shadow-[0_12px_32px_rgba(15,23,42,0.16)] overflow-hidden"
        >
          <div className="bg-[#a91d32] text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/assets/aistudio/imageedit_1_9944700964_1e81a889.png"
                alt="Maskot Hubungi Procurement"
                referrerPolicy="no-referrer"
                className="w-9 h-9 object-contain bg-white rounded-full p-0.5 shrink-0"
              />
              <div className="min-w-0">
                <p className="m-0 text-xs font-bold truncate">Hubungi Procurement</p>
                <p className="m-0 text-[11px] text-white/85 truncate">
                  SiCepat Ekspres Helpdesk
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Tutup widget Hubungi Procurement"
              onClick={() => setOpen(false)}
              className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white border-0 cursor-pointer flex items-center justify-center shrink-0"
            >
              <i className="bi bi-x-lg text-xs" />
            </button>
          </div>

          <div className="p-4 text-xs space-y-3">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1 text-slate-600">
              <p className="m-0 font-semibold text-slate-800">
                Layanan Bantuan Vendor & Tender
              </p>
              <p className="m-0">Senin – Jumat · 08:30 – 17:30 WIB</p>
              <a href="mailto:procurement@sicepat.com" className="block m-0 text-[#a91d32] font-medium hover:underline">procurement@sicepat.com</a>
            </div>

            <div className="space-y-2.5">
              <p className="m-0 text-slate-600 leading-relaxed">
                Butuh bantuan terkait RFQ, jadwal lelang, atau administrasi vendor?
                Hubungi tim Procurement langsung melalui Live Chat.
              </p>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenLiveChat();
                }}
                className="w-full py-2 px-4 rounded-full bg-[#a91d32] hover:bg-[#8f182a] text-white font-semibold border-0 cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
              >
                <i className="bi bi-chat-text" />
                <span>{mode === 'public' ? 'Masuk & Buka Live Chat' : 'Buka Live Chat Procurement'}</span>
              </button>
            </div>

          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Hubungi Procurement"
        aria-expanded={open}
        title="Hubungi Procurement"
        className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 bg-transparent border-0 p-0 cursor-pointer transition-transform duration-150 hover:scale-105 focus-visible:outline-2 focus-visible:outline-[#d01f3c] rounded-full no-print"
      >
        <img
          src="/assets/aistudio/imageedit_1_9944700964_1e81a889.png"
          alt="Hubungi Procurement"
          referrerPolicy="no-referrer"
          className="w-[78px] h-[78px] sm:w-[96px] sm:h-[96px] object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.22)] select-none pointer-events-none"
        />
      </button>
    </>
  );
}
