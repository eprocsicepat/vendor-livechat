import {useEffect, useState} from 'react';

export default function TimelineView() {
  const [html, setHtml] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch('/views/timeline-source.txt', {signal: controller.signal});
      if (!response.ok) throw new Error();
      const parser = new DOMParser();
      const shell = parser.parseFromString(await response.text(), 'text/html');
      const source = shell.querySelector<HTMLIFrameElement>('#timelinePage')?.srcdoc;
      if (!source) throw new Error();
      const page = parser.parseFromString(source, 'text/html');
      page.querySelectorAll('style,link[rel="stylesheet"]').forEach(node => node.remove());
      page.querySelectorAll('[style]').forEach(node => node.removeAttribute('style'));
      const stylesheet = page.createElement('link');
      stylesheet.rel = 'stylesheet';
      stylesheet.href = '/views/portal.css';
      const modules = page.createElement('link');
      modules.rel = 'stylesheet';
      modules.href = '/views/modules-v5.css';
      modules.media = 'screen';
      page.head.append(stylesheet, modules);
      if (!controller.signal.aborted) setHtml('<!doctype html>' + page.documentElement.outerHTML);
    }
    load().catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);

  if (!html) return <p className="p-4" role="status">{failed ? 'Halaman Update gagal dimuat. Muat ulang halaman untuk mencoba kembali.' : 'Memuat Update…'}</p>;
  return <iframe title="Update Pengadaan" className="block h-full w-full border-0" srcDoc={html}/>;
}
