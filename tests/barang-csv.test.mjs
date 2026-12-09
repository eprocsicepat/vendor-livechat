import assert from 'node:assert/strict';
import test from 'node:test';
import { BARANG_CSV_TEMPLATE, MAX_BARANG_CSV_BYTES, parseBarangCsv } from '../ui/src/utils/barangCsv.ts';

test('imports a UTF-8 export with No, quoted commas, quotes and multiline specifications', () => {
  const csv = '\uFEFFNo,Item Code,Item Name,Item Specification,Status,UoM,Material Group,Price\r\n' +
    '1,b0009,"Bolt, red","長さ 2""\r\npack of 2",inactive,pc,asset,9.75\r\n';
  const result = parseBarangCsv(csv, []);
  assert.deepEqual(result.errors, []);
  const [item] = result.items;
  assert.match(item.id, /^itm-/);
  assert.deepEqual({ ...item, id: '' }, {
    id: '', itemCode: 'B0009', itemName: 'Bolt, red', specification: '長さ 2"\npack of 2',
    status: 'Inactive', uom: 'PC', materialGroup: 'Asset', price: 9.75,
  });
});

test('accepts semicolon CSV, current catalog options, reordered columns and manual-entry defaults', () => {
  const current = [{ itemCode: 'B0', uom: 'LUM', materialGroup: 'General' }];
  const result = parseBarangCsv('Item Name;Material Group;Item Code;UoM\r\nGalon;general;B2;lum\r\nRak;;B3;', current);
  assert.deepEqual(result.errors, []);
  assert.equal(result.items[0].materialGroup, 'General');
  assert.equal(result.items[0].uom, 'LUM');
  assert.deepEqual(result.items[1], {
    id: result.items[1].id, itemCode: 'B3', itemName: 'Rak', specification: 'Rak',
    status: 'Active', materialGroup: 'Asset', uom: 'PC', price: 0,
  });
  assert.notEqual(result.items[0].id, result.items[1].id);
});

test('reports duplicate and invalid values by physical CSV line and rejects the entire file', () => {
  const current = [{ itemCode: 'B001', materialGroup: 'General', uom: 'PC' }];
  const result = parseBarangCsv(BARANG_CSV_TEMPLATE +
    'B2,"two\nlines",,,,,\n' +
    'b001,existing,,,,,\n' +
    'b2,duplicate,,Draft,pound,None,-3\n', current);
  assert.deepEqual(result.items, []);
  assert.match(result.errors[0], /Baris 4.*B001 sudah terdaftar/);
  assert.match(result.errors[1], /Baris 5.*B2 sama dengan baris 2.*Status.*UoM.*Material Group.*Price/);
});

test('rejects malformed files and excessive sizes before importing', () => {
  for (const [file, reason] of [
    ['', /kosong/],
    [BARANG_CSV_TEMPLATE, /minimal satu/],
    ['Item Code,Price\nB1,1', /Item Name wajib/],
    ['Item Name,Item Code,Item Name\nPen,B2,Pen', /unik/],
    ['Item Name,Item Code,Quantity\nPen,B2,3', /Nama kolom/],
    ['Item Code,Item Name\nB1,"kurang', /Baris 2.*ditutup/],
    ['Item Code,Item Name\nB1,"Pen"x', /Baris 2.*kutip/],
    ['Item Code,Item Name\nB1,A,B', /Baris 2.*3 kolom/],
    ['Item Code,Item Name\n,', /minimal satu/],
    ['Item Code,Item Name\n,Pen', /Item Code wajib/],
    ['Item Code,Item Name\nB01,', /Item Name wajib/],
    ['Item Code,Item Name\nB2,' + 'a'.repeat(32000), /Baris 2.*ukuran/],
    ['x'.repeat(MAX_BARANG_CSV_BYTES + 1), /1 MB/],
  ]) {
    const result = parseBarangCsv(file, []);
    assert.deepEqual(result.items, []);
    assert.match(result.errors.join(' '), reason);
  }
  const hundred = 'Item Code,Item Name\n' + Array.from({ length: 100 }, (_, i) => `B${i},Pen`).join('\n');
  assert.equal(parseBarangCsv(hundred, []).items.length, 100);
  assert.match(parseBarangCsv(hundred + '\nB100,Pen', []).errors[0], /maksimal 100/);
});
