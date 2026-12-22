import { memo, useEffect, useMemo, useRef, useState } from 'react';
import type { SlaRow } from './slaModel';
import './sla-grid.css';

type Props = { rows: SlaRow[]; onTime: number; total: number };
type Field = Exclude<keyof SlaRow, 'note'>;
type Sort = { field: Field; descending: boolean };

const columns: [Field, string, 'left' | 'center' | 'right', number][] = [
  ['po', 'Nomor PO', 'left', 6.5],
  ['date', 'Tgl. PO', 'center', 5.7],
  ['item', 'No', 'center', 2.7],
  ['description', 'Short Text', 'left', 12.2],
  ['target', 'Est Kirim', 'center', 5.7],
  ['delivered', 'Tgl. Kirim', 'center', 5.7],
  ['qty', 'Qty PO', 'right', 5.1],
  ['shipped', 'Qty Kirim', 'right', 5.1],
  ['remaining', 'Belum Kirim', 'right', 5.1],
  ['itemStatus', 'SLA Barang', 'center', 6.7],
  ['poStatus', 'SLA PO', 'center', 7.5],
  ['supplier', 'Supplier', 'left', 10.4],
  ['itemText', 'Item Text', 'left', 10.6],
  ['doc', 'Dok. Material', 'center', 6.4],
  ['source', 'Sumber GR', 'center', 4.6],
];

const pageSize = 100;
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });
const quantity = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 12 });
const natural = new Intl.Collator('id-ID', { numeric: true, sensitivity: 'base' });

function display(row: SlaRow, field: Field) {
  const value = row[field];
  if (value == null || value === '') return '';
  if (typeof value === 'number') return quantity.format(value);
  if (field === 'date' || field === 'target' || field === 'delivered') {
    return value.replace(/^(?:\d{2})(\d{2})-(\d{2})-(\d{2})$/, '$3/$2/$1');
  }
  if (field === 'itemStatus' || field === 'poStatus') {
    const tone = value === 'On Time' ? 'good' : value === 'Terlambat' ? 'late'
      : value === 'Perlu verifikasi' ? 'warn' : 'neutral';
    return <span className="sla-badge" data-tone={tone}>{value}</span>;
  }
  return value;
}

function orderRows(rows: SlaRow[], { field, descending }: Sort) {
  const date = field === 'date' || field === 'target' || field === 'delivered';
  return [...rows].sort((a, b) => {
    const x = a[field], y = b[field];
    if (x === y) return 0;
    if (x == null || x === '') return y == null || y === '' ? 0 : 1;
    if (y == null || y === '') return -1;
    const difference = typeof x === 'number' && typeof y === 'number' ? x - y
      : date ? (x > y ? 1 : -1) : natural.compare(String(x), String(y));
    return descending ? -difference : difference;
  });
}

function SlaGrid({ rows, onTime, total }: Props) {
  const [compact, setCompact] = useState(true);
  const [sort, setSort] = useState<Sort>({ field: 'date', descending: true });
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<SlaRow | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const ordered = useMemo(() => orderRows(rows, sort), [rows, sort]);
  const pages = Math.ceil(rows.length / pageSize);
  const current = Math.max(0, Math.min(page, pages - 1));
  const start = current * pageSize;

  useEffect(() => {
    setPage(0);
    setSelected(null);
  }, [rows]);
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
  }, [ordered, current]);
  useEffect(() => {
    if (selected) dialog.current?.showModal();
    else dialog.current?.close();
  }, [selected]);

  function sortBy(field: Field) {
    setPage(0);
    setSort({ field, descending: field === sort.field ? !sort.descending : false });
  }

  return <div className="sla-grid" data-compact={compact}>
    <div className="sla-toolbar">
      <h2 id="sla-title">Rincian SLA Performance</h2>
      <span className="sla-count">{number.format(rows.length)} baris</span>
      <div role="group" aria-label="Kerapatan baris" className="sla-density">
        <button type="button" aria-pressed={!compact} onClick={() => setCompact(false)}>
          <i className="bi bi-view-list" aria-hidden="true"/> Normal
        </button>
        <button type="button" aria-pressed={compact} onClick={() => setCompact(true)}>
          <i className="bi bi-list" aria-hidden="true"/> Ringkas
        </button>
      </div>
    </div>
    <div className="sla-summary">
      <p role="status">{total ? <>{number.format(onTime)} / {number.format(total)} PO On Time - <strong>{number.format(100 * onTime / total)} %</strong></> : 'Tidak ada PO'}</p>
      {pages > 1 && <nav aria-label="Halaman rincian SLA">
        <span>{number.format(start + 1)}–{number.format(Math.min(start + pageSize, rows.length))}</span>
        <button type="button" aria-label="Halaman sebelumnya" disabled={!current} onClick={() => setPage(current - 1)}>‹</button>
        <select aria-label="Pilih halaman SLA" value={current} onChange={e => setPage(Number(e.target.value))}>
          {Array.from({ length: pages }, (_, i) => <option key={i} value={i}>{i + 1} / {pages}</option>)}
        </select>
        <button type="button" aria-label="Halaman berikutnya" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>›</button>
      </nav>}
    </div>
    <div className="sla-scroll" ref={viewport} tabIndex={0} role="region" aria-labelledby="sla-title">
      <table aria-labelledby="sla-title">
        <colgroup>{columns.map(([field,,, width]) => <col key={field} style={{ width: width + '%' }}/>)}</colgroup>
        <thead><tr>{columns.map(([field, label, align]) =>
          <th key={field} scope="col" style={{ textAlign: align }}
            aria-sort={field !== sort.field ? undefined : sort.descending ? 'descending' : 'ascending'}>
            <button type="button" onClick={() => sortBy(field)}>{label}
              {field === sort.field && <span aria-hidden="true">{sort.descending ? ' ↓' : ' ↑'}</span>}
            </button>
          </th>)}</tr></thead>
        <tbody>{ordered.slice(start, start + pageSize).map((row, index) =>
          <tr key={start + index} onClick={() => setSelected(row)}>
            {columns.map(([field,, align]) => <td key={field} style={{ textAlign: align }}>
              {field === 'po' ? <button type="button" className="sla-po" aria-haspopup="dialog"
                aria-label={'Rincian PO ' + row.po + ', item ' + row.item}>{row.po}</button> : display(row, field)}
            </td>)}
          </tr>)}</tbody>
      </table>
      {!rows.length && <p className="sla-empty">Tidak ada hasil untuk filter ini.</p>}
    </div>
    <dialog ref={dialog} aria-labelledby="sla-row-title" onClose={() => setSelected(null)}>
      {selected && <>
        <div className="sla-toolbar">
          <h2 id="sla-row-title">PO {selected.po} · Item {selected.item}</h2>
          <button type="button" onClick={() => dialog.current?.close()}>Tutup</button>
        </div>
        <dl>{columns.map(([field, label]) => <div key={field}>
          <dt>{label}</dt><dd>{display(selected, field) || '—'}</dd>
        </div>)}</dl>
        {selected.note && <p>{selected.note}</p>}
      </>}
    </dialog>
  </div>;
}

export default memo(SlaGrid);
