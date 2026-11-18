/**
 * Radiates a circular theme switch transition from the click position.
 * Uses the View Transitions API with circular clip-path animation.
 *
 * @param {MouseEvent|React.MouseEvent} event
 * @param {() => void} onToggle
 */
export function toggleThemeWithTransition(event, onToggle) {
  const isReducedMotion = typeof window !== 'undefined' &&
    (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion'));

  // Fallback if View Transitions API is unsupported or reduced motion is preferred
  if (typeof document === 'undefined' || !document.startViewTransition || isReducedMotion) {
    onToggle();
    return;
  }

  // Get click coordinates (or center of button if triggered via keyboard)
  const target = event?.currentTarget || event?.target;
  const rect = target?.getBoundingClientRect?.();
  const x = event?.clientX || (rect ? rect.left + rect.width / 2 : window.innerWidth / 2);
  const y = event?.clientY || (rect ? rect.top + rect.height / 2 : window.innerHeight / 2);

  // Maximum radius to reach the furthest corner of the viewport
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const transition = document.startViewTransition(() => {
    onToggle();
  });

  transition.ready.then(() => {
    const clipPath = [
      `circle(0px at ${x}px ${y}px)`,
      `circle(${endRadius}px at ${x}px ${y}px)`,
    ];

    try {
      document.documentElement.animate(
        {
          clipPath,
        },
        {
          duration: 900,
          easing: 'cubic-bezier(0.33, 1, 0.68, 1)',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    } catch {
      // Graceful fallback if pseudo-element animation is not supported
    }
  });
}

