const spreadsheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relations = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelations = 'http://schemas.openxmlformats.org/package/2006/relationships';
const workbookType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';

const headerStyle = 1, idrStyle = 2, percentStyle = 3;
const styles = `<styleSheet xmlns="${spreadsheet}">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;Rp&quot; #,##0"/></numFmts>
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF334155"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
  </cellXfs>
  <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// All report labels, RFQ and item codes are literal Excel strings, including
// user-entered text that starts with "=" or contains an OOXML escape sequence.
function escapeText(value) {
  return String(value)
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function worksheet(columns, dataRows) {
  const rows = [];
  function addRow(values, header = false) {
    const n = rows.length + 1;
    if (n > 1048576) throw new RangeError('Jumlah baris laporan melebihi kapasitas satu lembar Excel.');
    const cells = values.map((value, i) => {
      if (value == null) return '';
      const ref = String.fromCharCode(65 + i) + n;
      const style = header ? headerStyle : columns[i][2];
      const attr = style ? ' s="' + style + '"' : '';
      if (typeof value === 'number') {
        const number = style === percentStyle ? value / 100 : value;
        return '<c r="' + ref + '"' + attr + '><v>' + number + '</v></c>';
      }
      return '<c r="' + ref + '"' + attr + ' t="inlineStr"><is><t xml:space="preserve">' + escapeText(value) + '</t></is></c>';
    });
    rows.push('<row r="' + n + '">' + cells.join('') + '</row>');
  }
  addRow(columns.map(([title]) => title), true);
  for (const row of dataRows) addRow(row);
  const cols = columns.map(([,width], i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + width + '" customWidth="1"/>');
  const lastCell = String.fromCharCode(64 + columns.length) + rows.length;
  return '<worksheet xmlns="' + spreadsheet + '"><sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<cols>' + cols.join('') + '</cols><sheetData>' + rows.join('') + '</sheetData><autoFilter ref="A1:' + lastCell + '"/></worksheet>';
}

function* itemRows(groups) {
  let n = 0;
  for (const group of groups) {
    for (const row of group.rows) {
      yield [++n, group.reference, group.title, group.creator, row.itemCode, row.itemName, row.quantity,
        row.initialPrice, row.finalPrice, row.unitSaving, row.percentSaving, row.totalSaving, row.vendor];
    }
  }
}

export function savingWorkbook(report, zip) {
  const number = ['No.', 8], creator = ['Created By', 34], reference = ['Nomor RFQ', 20];
  const title = ['Nama pengadaan', 56], rankOneSaving = ['Total saving rank 1 (IDR)', 30, idrStyle];
  const sheets = [
    {
      name: 'Ringkasan',
      columns: [number, creator, ['Total RFQ', 15], ['RFQ terhitung', 19], ['RFQ belum terhitung', 26], rankOneSaving],
      rows: report.summary.map((r, i) => [i + 1, r.creator, r.totalRfq, r.totalRfq - r.missingRfq, r.missingRfq, r.totalSaving]),
    },
    {
      name: 'RFQ',
      columns: [number, reference, title, creator, ['Vendor rank 1', 48], rankOneSaving,
        ['Saving rank 1 (%)', 24, percentStyle], ['Status perhitungan', 25]],
      rows: report.groups.map((g, i) => [i + 1, g.reference, g.title, g.creator, g.winnerVendor, g.totalSaving,
        g.percentSaving, g.totalSaving == null ? 'Belum dapat dihitung' : 'Terhitung']),
    },
    {
      name: 'Rincian',
      columns: [number, reference, title, creator, ['No. item barang', 22], ['Nama barang', 52], ['Qty order', 16],
        ['Harga awal (IDR)', 24, idrStyle], ['Harga akhir (IDR)', 24, idrStyle], ['Saving per unit (IDR)', 25, idrStyle],
        ['Saving (%)', 16, percentStyle], ['Total saving (IDR)', 24, idrStyle], ['Nama vendor', 48]],
      rows: itemRows(report.groups),
    },
  ];
  const entries = { 'xl/styles.xml': styles };
  const types = ['<Override PartName="/xl/workbook.xml" ContentType="' + workbookType + 'sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="' + workbookType + 'styles+xml"/>'];
  const relationships = ['<Relationship Id="styles" Type="' + relations + '/styles" Target="styles.xml"/>'];
  const names = [];
  for (const [i, sheet] of sheets.entries()) {
    const n = i + 1, part = 'worksheets/sheet' + n + '.xml';
    entries['xl/' + part] = worksheet(sheet.columns, sheet.rows);
    types.push('<Override PartName="/xl/' + part + '" ContentType="' + workbookType + 'worksheet+xml"/>');
    relationships.push('<Relationship Id="rId' + n + '" Type="' + relations + '/worksheet" Target="' + part + '"/>');
    names.push('<sheet name="' + sheet.name + '" sheetId="' + n + '" r:id="rId' + n + '"/>');
  }
  entries['[Content_Types].xml'] = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' + types.join('') + '</Types>';
  entries['_rels/.rels'] = '<Relationships xmlns="' + packageRelations + '"><Relationship Id="rId1" Type="' + relations +
    '/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  entries['xl/_rels/workbook.xml.rels'] = '<Relationships xmlns="' + packageRelations + '">' + relationships.join('') + '</Relationships>';
  entries['xl/workbook.xml'] = '<workbook xmlns="' + spreadsheet + '" xmlns:r="' + relations + '"><bookViews><workbookView/></bookViews><sheets>' + names.join('') + '</sheets></workbook>';
  return zip(entries);
}
