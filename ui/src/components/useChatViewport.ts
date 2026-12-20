import {useLayoutEffect, useRef} from 'react';

// Beberapa browser ponsel hanya memperkecil visual viewport saat keyboard muncul.
export function useChatViewport(ready = true) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const view = window.visualViewport;
    const shell = ref.current;
    if (!ready || !view || !shell) return;
    const resize = () => {
      if (view.scale === 1 && view.height > 0 && view.height < window.innerHeight) {
        shell.style.setProperty('--chat-height', view.height + 'px');
      } else {
        shell.style.removeProperty('--chat-height');
      }
    };
    resize();
    view.addEventListener('resize',resize);
    return () => view.removeEventListener('resize',resize);
  },[ready]);
  return ref;
}
