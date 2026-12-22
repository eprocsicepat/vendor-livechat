// Recheck the signed-in session at the requested route without opening help.
export function reloadAfterSignIn(destination = location.href) {
  history.replaceState(history.state, '', destination);
  location.reload();
}
