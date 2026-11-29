(() => {
  const frame = document.getElementById("timelinePage");

  document.documentElement.dataset.portalView = "timeline";
  document.documentElement.style.colorScheme = parent.document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  document.title = "Update";

  window.addEventListener("message", event => {
    if (event.source === parent && event.data?.type === "portal-theme") {
      document.documentElement.style.colorScheme = event.data.theme === "dark" ? "dark" : "light";
      frame.contentWindow?.postMessage(event.data, window.origin);
    }
  });
})();
