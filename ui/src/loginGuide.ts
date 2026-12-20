// Hand off one display to the portal across the post-login reload. This entry
// belongs to the tab that signed in. A restored session alone is not a login.
export function reloadAfterSignIn(destination = location.href) {
  history.replaceState({...history.state, showLoginGuide: true}, '', destination);
  location.reload();
}

export function takeLoginGuide() {
  if (history.state?.showLoginGuide !== true) return false;
  const state = {...history.state};
  delete state.showLoginGuide;
  history.replaceState(state, '');
  return true;
}
