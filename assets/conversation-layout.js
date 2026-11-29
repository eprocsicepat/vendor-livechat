// Set the layout before first paint without relaxing the portal CSP.
if(new URLSearchParams(location.search).get("view")==="conversation"){
  document.documentElement.dataset.conversationWindow="true";
}
