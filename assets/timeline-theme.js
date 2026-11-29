(() => {
  const themeStyle = document.createElement("style");
  themeStyle.textContent = ".theme-toggle{display:none!important}";
  (document.head || document.documentElement).append(themeStyle);

  const readTheme = () => {
    try { return localStorage.getItem("vdp-theme") === "dark" ? "dark" : "light"; }
    catch { return "light"; }
  };
  const applyTheme = theme => {
    const value = theme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = value;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", value === "dark" ? "#141326" : "#fff5f6");
  };

  applyTheme(readTheme());
  document.addEventListener("DOMContentLoaded", () => document.getElementById("themeToggle")?.remove(), { once: true });
  window.addEventListener("message", event => {
    if (event.source === parent && event.data?.type === "portal-theme") applyTheme(event.data.theme);
  });
  window.addEventListener("storage", event => {
    if (event.key === "vdp-theme") applyTheme(event.newValue);
  });
})();
