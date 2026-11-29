/* ---------- Ganti tema + circular reveal ---------- */
const toggle    = document.getElementById('themeToggle');
const metaTheme = document.querySelector('meta[name="theme-color"]');

function applyTheme(t){
  document.documentElement.dataset.theme = t;
  toggle.setAttribute('aria-checked', t === 'dark');
  metaTheme.setAttribute('content', t === 'dark' ? '#0b0a0d' : '#fff5f6');
  try{ localStorage.setItem('glass-theme', t); }catch(e){}
}
applyTheme(document.documentElement.dataset.theme || 'light');

toggle.addEventListener('click', () => {
  const next   = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce){ applyTheme(next); return; }

  const b = toggle.getBoundingClientRect();
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

  const vt = document.startViewTransition(() => applyTheme(next));
  vt.ready.then(() => {
    document.documentElement.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
      { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)', pseudoElement: '::view-transition-new(root)' }
    );
  }).catch(() => {});
});

/* ---------- Reveal saat masuk viewport ---------- */
const io = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (e.isIntersecting){ e.target.classList.add('in-view'); io.unobserve(e.target); }
  });
}, { threshold: .15, rootMargin: '0px 0px -40px 0px' });
document.querySelectorAll('[data-reveal]').forEach(el => io.observe(el));

/* ---------- Pantulan cahaya mengikuti kursor ---------- */
document.querySelectorAll('.card').forEach(card => {
  card.addEventListener('pointermove', e => {
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    card.style.setProperty('--my', (e.clientY - r.top)  + 'px');
  });
});

/* ---------- Pencarian: nama / NIK / jabatan ---------- */
const search   = document.getElementById('searchInput');
const clearBtn = document.getElementById('searchClear');
const kbdHint  = document.getElementById('searchKbd');
const meta     = document.getElementById('searchMeta');
const empty    = document.getElementById('emptyState');
const emptyQ   = document.getElementById('emptyQuery');
const resetBtn = document.getElementById('resetSearch');
const sections = [...document.querySelectorAll('.org-section')];
const members  = [...document.querySelectorAll('.member')];
const reduceMo = matchMedia('(prefers-reduced-motion: reduce)').matches;
const headCount = document.querySelectorAll('.head-badge').length;

function doSearch(){
  const raw = search.value.trim();
  const q   = raw.toLowerCase();
  let visible = 0;

  sections.forEach(sec => {
    let sv = 0;
    sec.querySelectorAll('.member').forEach(m => {
      const show      = !q || m.textContent.toLowerCase().includes(q);
      const wasHidden = m.style.display === 'none';
      m.style.display = show ? '' : 'none';
      if (show){
        sv++; visible++;
        if (wasHidden && q && !reduceMo){
          m.animate(
            [{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'none' }],
            { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)' }
          );
        }
      }
    });
    sec.style.display = sv ? '' : 'none';
    const cnt = sec.querySelector('.count');
    cnt.textContent = (q ? sv : cnt.dataset.total) + ' orang';
  });

  empty.style.display  = visible ? 'none' : 'block';
  emptyQ.textContent   = raw;
  clearBtn.style.display = q ? 'grid' : 'none';
  kbdHint.style.display  = q ? 'none' : '';
  meta.textContent = q
    ? visible + ' hasil untuk “' + raw + '”'
    : members.length + ' orang · ' + sections.length + ' section · ' + headCount + ' head';
}

search.addEventListener('input', doSearch);
search.addEventListener('keydown', e => {
  if (e.key === 'Escape'){ search.value = ''; doSearch(); }
});
clearBtn.addEventListener('click', () => { search.value = ''; doSearch(); search.focus(); });
resetBtn.addEventListener('click', () => { search.value = ''; doSearch(); search.focus(); });
document.addEventListener('keydown', e => {
  if (e.key === '/' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)){
    e.preventDefault(); search.focus();
  }
});
doSearch();


// Keep the nested back link working under the portal Content Security Policy.
document.addEventListener('click',event=>{
  const link=event.target.closest('.nav-back');
  if(!link)return;
  event.preventDefault();
  parent.postMessage({type:'portal-navigate',page:'timeline'},parent.location.origin);
});
// Hide optional portraits that are not shipped with the supplied HTML file.
document.addEventListener('error',event=>{
  if(event.target instanceof HTMLImageElement)event.target.remove();
},true);
