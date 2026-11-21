/** Reveal the new theme from the toggle, after its saved state is ready. */
export async function toggleThemeWithTransition(event, onToggle) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');
  if (!document.startViewTransition || reduced) return onToggle();

  const rect = event?.currentTarget?.getBoundingClientRect?.();
  const pointer = event?.detail !== 0 && Number.isFinite(event?.clientX) && Number.isFinite(event?.clientY);
  const x = pointer ? event.clientX : rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = pointer ? event.clientY : rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const transition = document.startViewTransition(onToggle);
  const finished = transition.finished.catch(() => {});
  // A hidden tab or a skipped transition can reject ready; the theme still updates.
  const animation = transition.ready.then(() => {
    document.documentElement.animate({clipPath:[`circle(0px at ${x}px ${y}px)`,`circle(${radius}px at ${x}px ${y}px)`]}, {
      duration:650, easing:'cubic-bezier(0.33, 1, 0.68, 1)', pseudoElement:'::view-transition-new(root)',
    });
  }).catch(() => {});
  await transition.updateCallbackDone;
  await animation;
  await finished;
}
