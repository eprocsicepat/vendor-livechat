(() => {
  "use strict";
  if (window.uiConfirm) return;

  const css = `
  .uic-ov{--bg:rgba(26,26,33,.76);--bd:rgba(255,255,255,.14);--tx:#f5f5f7;--mu:#a3a3ae;--ln:rgba(255,255,255,.1);--sf:rgba(255,255,255,.06);--dim:rgba(4,4,10,.58);--sh:rgba(0,0,0,.5);position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px}
  .uic-ov[data-theme=light]{--bg:rgba(255,255,255,.92);--bd:rgba(0,0,0,.1);--tx:#17171c;--mu:#5f6270;--ln:rgba(0,0,0,.09);--sf:rgba(0,0,0,.045);--dim:rgba(20,20,32,.38);--sh:rgba(20,20,40,.22)}
  .uic-bg{position:absolute;inset:0;background:var(--dim);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);animation:uic-fade .2s ease-out}
  .uic-card{position:relative;width:100%;max-width:420px;padding:24px;border-radius:22px;color:var(--tx);border:1px solid var(--bd);background:linear-gradient(180deg,rgba(255,255,255,.08),transparent 45%),var(--bg);box-shadow:0 28px 70px var(--sh),inset 0 1px 0 rgba(255,255,255,.14);-webkit-backdrop-filter:blur(26px) saturate(150%);backdrop-filter:blur(26px) saturate(150%);animation:uic-pop .24s cubic-bezier(.2,.9,.3,1.15)}
  .uic-out .uic-bg,.uic-out .uic-card{opacity:0;transition:opacity .14s}
  .uic-title{margin:0;font-size:20px;line-height:1.3;font-weight:700;letter-spacing:-.02em}
  .uic-msg{margin:8px 0 0;color:var(--mu);font-size:14px;line-height:1.55}
  .uic-amount{margin-top:16px;padding:14px 16px;border-radius:16px;background:var(--sf);border:1px solid var(--ln)}
  .uic-amount strong{display:block;font-size:32px;line-height:1.15;font-weight:750;letter-spacing:-.02em;font-variant-numeric:tabular-nums;word-break:break-word}
  .uic-amount strong span{margin-right:6px;font-size:.55em;font-weight:600;letter-spacing:0;color:var(--mu)}
  .uic-amount small{display:block;margin-top:4px;color:var(--mu);font-size:12px}
  .uic-rows{margin-top:10px}
  .uic-row{display:flex;justify-content:space-between;gap:16px;padding:10px 2px;border-bottom:1px solid var(--ln);font-size:13px}
  .uic-row:last-child{border-bottom:0}
  .uic-row span{color:var(--mu)}
  .uic-row b{font-weight:600;text-align:right;overflow-wrap:anywhere}
  .uic-actions{display:flex;gap:10px;margin-top:20px}
  .uic-btn{height:44px;padding:0 20px;border-radius:12px;font:inherit;font-size:14px;font-weight:700;cursor:pointer;transition:transform .08s,filter .15s,background .15s}
  .uic-btn:active{transform:translateY(1px)}
  .uic-btn:focus-visible{outline:2px solid var(--tx);outline-offset:2px}
  .uic-cancel{color:var(--tx);background:transparent;border:1px solid var(--ln)}
  .uic-cancel:hover{background:var(--sf)}
  .uic-ok{flex:1;color:#fff;border:0;background:linear-gradient(135deg,#d6123b,#8f0c26);box-shadow:0 10px 24px rgba(200,16,46,.32)}
  .uic-ok:hover{filter:brightness(1.1)}
  @keyframes uic-fade{from{opacity:0}}
  @keyframes uic-pop{from{opacity:0;transform:translateY(12px) scale(.96)}}
  @media(prefers-reduced-motion:reduce){.uic-bg,.uic-card{animation:none}}
  @media(max-width:420px){.uic-card{padding:20px}.uic-amount strong{font-size:28px}.uic-row{gap:10px}}
  `;
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
  const popupTheme = () => {
    const selected = document.documentElement.dataset.theme;
    if (selected === "light" || selected === "dark") return selected;
    return "dark";
  };

  window.uiConfirm = options => {
    const config = options || {};
    return new Promise(resolve => {
      const previous = document.activeElement;
      const startedAt = Date.now();
      let closed = false;
      const amount = config.amount
        ? escapeHtml(config.amount).replace(/^Rp\s*/i, "<span>Rp</span>")
        : "";
      const rows = (config.rows || []).map(([label, value]) =>
        `<div class="uic-row"><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`
      ).join("");
      const overlay = document.createElement("div");
      overlay.className = "uic-ov";
      overlay.dataset.theme = config.theme || popupTheme();
      overlay.innerHTML = `<div class="uic-bg"></div>
        <section class="uic-card" role="alertdialog" aria-modal="true" aria-labelledby="uic-title" aria-describedby="uic-message">
          <h2 class="uic-title" id="uic-title">${escapeHtml(config.title || "Lanjutkan?")}</h2>
          ${config.message ? `<p class="uic-msg" id="uic-message">${escapeHtml(config.message)}</p>` : ""}
          ${amount ? `<div class="uic-amount"><strong>${amount}</strong>${config.amountNote ? `<small>${escapeHtml(config.amountNote)}</small>` : ""}</div>` : ""}
          ${rows ? `<div class="uic-rows">${rows}</div>` : ""}
          <div class="uic-actions"><button type="button" class="uic-btn uic-cancel">${escapeHtml(config.cancelText || "Batal")}</button>
          <button type="button" class="uic-btn uic-ok">${escapeHtml(config.confirmText || "Lanjutkan")}</button></div>
        </section>`;
      const card = overlay.querySelector(".uic-card");
      const cancel = overlay.querySelector(".uic-cancel");
      const confirm = overlay.querySelector(".uic-ok");
      const oldOverflow = document.documentElement.style.overflow;

      const finish = result => {
        if (closed) return;
        closed = true;
        document.removeEventListener("keydown", onKey, true);
        overlay.classList.add("uic-out");
        setTimeout(() => {
          overlay.remove();
          document.documentElement.style.overflow = oldOverflow;
          previous?.focus?.();
        }, 150);
        resolve(result);
      };
      const onKey = event => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(false);
        } else if (event.key === "Tab") {
          event.preventDefault();
          const focused = [cancel, confirm];
          const index = focused.indexOf(document.activeElement);
          focused[(index + (event.shiftKey ? -1 : 1) + focused.length) % focused.length].focus();
        }
      };

      cancel.addEventListener("click", () => finish(false));
      confirm.addEventListener("click", () => {
        if (Date.now() - startedAt > 350) finish(true);
      });
      overlay.addEventListener("click", event => {
        if (!card.contains(event.target)) finish(false);
      });
      document.addEventListener("keydown", onKey, true);
      document.documentElement.style.overflow = "hidden";
      document.body.append(overlay);
      confirm.focus();
    });
  };
})();
