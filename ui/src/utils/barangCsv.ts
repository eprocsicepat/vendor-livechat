import { MATERIAL_GROUP_OPTIONS, UOM_OPTIONS } from '../data/masterCatalog.ts';
import type { MasterItem } from '../types/chat';

export const MAX_BARANG_IMPORT_ROWS = 100;
export const MAX_BARANG_CSV_BYTES = 1024 * 1024;
const columns = ['Item Code', 'Item Name', 'Item Specification', 'Status', 'UoM', 'Material Group', 'Price'];
export const BARANG_CSV_TEMPLATE = '\uFEFF' + columns.join(',') + '\r\n';

interface CsvRow {
  line: number;
  cells: string[];
}

function readCsv(text: string): CsvRow[] {
  // Valid column names contain neither delimiter, even when Excel quotes them.
  const firstLine = text.match(/[^\r\n]+/g)?.find(line => line.trim());
  const delimiter = firstLine?.includes(';') ? ';' : ',';
  const rows: CsvRow[] = [];
  let cells: string[] = [];
  let field = '';
  let quoted = false;
  let afterQuote = false;
  let line = 1;
  let startLine = 1;

  function finishRow() {
    cells.push(field);
    if (cells.some(cell => cell.trim())) rows.push({ line: startLine, cells });
    if (rows.length > MAX_BARANG_IMPORT_ROWS + 1) {
      throw new Error(`Satu file dapat memuat maksimal ${MAX_BARANG_IMPORT_ROWS} barang.`);
    }
    cells = [];
    field = '';
    afterQuote = false;
  }

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      if (quoted) field += '\n';
      else finishRow();
      line++;
      if (!quoted) startLine = line;
    } else if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
        afterQuote = true;
      }
    } else if (char === delimiter) {
      cells.push(field);
      field = '';
      afterQuote = false;
    } else if (char === '"' && !field && !afterQuote) {
      quoted = true;
    } else if (afterQuote || char === '"') {
      throw new Error(`Baris ${line} memiliki tanda kutip atau pemisah kolom yang tidak sesuai format CSV.`);
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error(`Baris ${startLine} memiliki tanda kutip yang belum ditutup.`);
  finishRow();
  return rows;
}

function options(values: string[]) {
  return new Map(values.map(value => [value.trim().toLowerCase(), value.trim()]));
}

export function parseBarangCsv(text: string, existingItems: readonly MasterItem[]): { items: MasterItem[]; errors: string[] } {
  const invalid = (message: string) => ({ items: [], errors: [message] });
  if (new TextEncoder().encode(text).byteLength > MAX_BARANG_CSV_BYTES) return invalid('Ukuran file maksimal 1 MB.');
  if (text.includes('\0')) return invalid('Simpan file sebagai CSV UTF-8.');
  let records: CsvRow[];
  try {
    records = readCsv(text.replace(/^\uFEFF/, ''));
  } catch (error) {
    return invalid(error instanceof Error ? error.message : 'File CSV tidak dapat dibaca.');
  }
  const [header, ...rows] = records;
  if (!header) return invalid('File CSV kosong.');
  const headers = header.cells.map(cell => cell.trim().toLowerCase());
  const allowed = new Set(['no', ...columns.map(column => column.toLowerCase())]);
  if (headers.some(name => !allowed.has(name))) return invalid('Nama kolom CSV tidak sesuai. Gunakan nama kolom pada template.');
  if (new Set(headers).size !== headers.length) return invalid('Nama kolom CSV harus unik.');
  if (!headers.includes('item code') || !headers.includes('item name')) return invalid('Kolom Item Code dan Item Name wajib ada.');
  if (!rows.length) return invalid('Isi minimal satu baris barang di bawah nama kolom.');

  const existingCodes = new Set(existingItems.map(item => item.itemCode.trim().toUpperCase()));
  const firstLineByCode = new Map<string, number>();
  const groups = options([...existingItems.map(item => item.materialGroup).filter(Boolean), ...MATERIAL_GROUP_OPTIONS]);
  const uoms = options([...existingItems.map(item => item.uom).filter(Boolean), ...UOM_OPTIONS]);
  const items: MasterItem[] = [];
  const errors: string[] = [];
  for (const { line, cells } of rows) {
    if (cells.length !== headers.length) {
      errors.push(`Baris ${line} memiliki ${cells.length} kolom. Seharusnya ${headers.length}.`);
      continue;
    }
    const value = (name: string) => cells[headers.indexOf(name)]?.trim() || '';
    const itemCode = value('item code').toUpperCase();
    const itemName = value('item name');
    const issues: string[] = [];
    if (!itemCode) issues.push('Item Code wajib diisi');
    else if (existingCodes.has(itemCode)) issues.push(`Item Code ${itemCode} sudah terdaftar`);
    else if (firstLineByCode.has(itemCode)) issues.push(`Item Code ${itemCode} sama dengan baris ${firstLineByCode.get(itemCode)}`);
    else firstLineByCode.set(itemCode, line);
    if (!itemName) issues.push('Item Name wajib diisi');
    const status = value('status').toLowerCase() || 'active';
    if (status !== 'active' && status !== 'inactive') issues.push('Status harus Active atau Inactive');
    const uom = uoms.get(value('uom').toLowerCase() || 'pc');
    const materialGroup = groups.get(value('material group').toLowerCase() || 'asset');
    if (!uom) issues.push('UoM tidak terdaftar');
    if (!materialGroup) issues.push('Material Group tidak terdaftar');
    const priceText = value('price') || '0';
    const price = Number(priceText);
    if (!/^\d+(\.\d+)?$/.test(priceText) || !Number.isFinite(price)) issues.push('Price harus berupa angka positif atau nol tanpa pemisah ribuan');
    if (issues.length || !uom || !materialGroup) {
      errors.push(`Baris ${line} — ${issues.join(', ')}.`);
      continue;
    }
    const item: MasterItem = {
      id: `itm-${crypto.randomUUID()}`,
      itemCode,
      itemName,
      specification: value('item specification') || itemName,
      status: status === 'active' ? 'Active' : 'Inactive',
      uom,
      materialGroup,
      price,
    };
    if (JSON.stringify(item).length > 32000) errors.push(`Baris ${line} melebihi batas ukuran data per barang.`);
    else items.push(item);
  }
  return { items: errors.length ? [] : items, errors };
}
