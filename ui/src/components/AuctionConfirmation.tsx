import {useRef, useState, type ReactNode} from 'react';

interface Props {
  label: string;
  title: string;
  confirm: string;
  children: ReactNode;
  onConfirm: () => Promise<void>;
}

// Keep the confirmation tied to the selected item, even during a background refresh.
export default function AuctionConfirmation({label, title, confirm, children, onConfirm}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (pending) return;
    setPending(true);
    try {
      await onConfirm();
      dialog.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tindakan gagal. Silakan coba lagi.');
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button"
      className="inline-flex items-center justify-center gap-1.5 min-h-10 px-3 text-xs font-semibold rounded-lg bg-white text-red-700 border border-red-200 hover:border-red-500"
      onClick={() => {setError(''); dialog.current?.showModal();}}>
      <i className="bi bi-trash" aria-hidden="true" /> {label}
    </button>
    <dialog ref={dialog} aria-label={title}
      className="m-auto w-[min(92vw,26rem)] max-h-[90dvh] overflow-auto p-5 text-left whitespace-normal break-words text-sm leading-relaxed shadow-xl backdrop:bg-slate-900/40"
      onCancel={event => {if (pending) event.preventDefault();}}>
      <h3 className="m-0 text-lg font-bold">{title}</h3>
      {children}
      {error && <p className="mt-3 text-red-600" role="alert">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-2 justify-end">
        <button type="button" disabled={pending} className="border rounded-lg px-4 min-h-11"
          onClick={() => dialog.current?.close()}>Batal</button>
        <button type="button" disabled={pending} className="bg-[#be1532] text-white rounded-lg px-4 min-h-11 font-semibold disabled:opacity-60"
          onClick={submit}>{pending ? 'Memproses…' : confirm}</button>
      </div>
    </dialog>
  </>;
}
