// Keep the HUD and touch controls in fullscreen with the canvas.
export function bindFullscreen(button, resize, say, signal) {
  if (!document.fullscreenEnabled) return;
  function sync() {
    const active = !!document.fullscreenElement;
    button.classList.toggle('on', active);
    button.title = active ? 'Exit fullscreen' : 'Enter fullscreen';
    button.setAttribute('aria-label', button.title);
    resize();
  }
  document.addEventListener('fullscreenchange', sync, {signal});
  button.addEventListener(
    'click',
    async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen({navigationUI: 'hide'});
      } catch {
        sync();
        say('Fullscreen unavailable in this browser');
      }
    },
    {signal},
  );
  sync();
  button.hidden = false;
}
