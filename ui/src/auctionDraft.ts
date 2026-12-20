type BidEvent = { excluded?: number; id: string; actor_id: string; actor_name: string | null; type: string; filename: string | null };

function base64(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

const statusText = {
  draft: 'masih berupa draf',
  live: 'sedang berlangsung',
  paused: 'sedang dijeda',
  closed: 'telah selesai',
  cancelled: 'telah dibatalkan',
};

export async function downloadDraft(id: string, ref: string, title: string, events: BidEvent[], status: keyof typeof statusText) {
  const latest = new Map<string, BidEvent>();
  for (const event of events) {
    if (event.type === 'bid' && !event.excluded && event.filename) latest.set(event.actor_id, event);
  }
  const root = '/api/auctions/' + encodeURIComponent(id);
  const files = [
    { path: '/summary-pdf', name: 'Ringkasan ' + ref + '.pdf' },
    ...Array.from(latest.values(), e => ({
      path: '/document?bid=' + encodeURIComponent(e.id),
      name: e.filename!.replace(/\.pdf$/i, '') + ' ' + (e.actor_name || 'Vendor') + '.pdf',
    })),
  ];
  const boundary = 'SiCepat-' + crypto.randomUUID();
  const lines = [
    'X-Unsent: 1', 'Cc: procurement@sicepat.com',
    'Subject: =?UTF-8?B?' + base64(new TextEncoder().encode('Ringkasan Submit Penawaran ' + ref + ' - ' + title)) + '?=',
    'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="' + boundary + '"', '',
    '--' + boundary, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: 8bit', '',
    'Yth. Bapak/Ibu,', '',
    'Proses Submit Penawaran untuk RFQ ' + ref + ' ' + statusText[status] + '. ' +
      (latest.size ? 'Terlampir ringkasan dan dokumen penawaran terbaru dari masing-masing vendor.' : 'Terlampir ringkasan RFQ.'), '',
    'Sistem SiCepat membuat ringkasan ini berdasarkan data saat draf email diunduh.', '',
    'Sebagai informasi:', '', '- Nominal pajak sesuai pilihan PPN atau Non PPN dan total harga penawaran telah dicantumkan dalam dokumen ringkasan.', '',
    'Mohon dapat dilakukan pengecekan dan peninjauan lebih lanjut sebagai bagian dari proses tindak lanjut internal.', '',
    'Demikian kami sampaikan. Terima kasih atas perhatian dan kerja samanya.', '',
  ];
  for (const file of files) {
    const response = await fetch(root + file.path);
    if (!response.ok) throw new Error('Gagal mengambil ' + file.name + '. Draf belum diunduh.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') throw new Error('PDF tidak valid: ' + file.name);
    const name = file.name.replace(/[\x00-\x1f"\\/]/g, '_');
    lines.push('--' + boundary, 'Content-Type: application/pdf', 'Content-Disposition: attachment; filename="' + name.replace(/[^\x20-\x7e]/g, '_') + '";', " filename*=UTF-8''" + encodeURIComponent(name).replace(/'/g,'%27'), 'Content-Transfer-Encoding: base64', '', base64(bytes).match(/.{1,76}/g)!.join('\r\n'), '');
  }
  lines.push('--' + boundary + '--', '');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'message/rfc822' }));
  link.download = 'Draf Email ' + ref + '.eml';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
