/** True when the user asked the OS for less motion, or when animation is not possible here. */
export function prefersReducedMotion(): boolean {
  const view = globalThis as typeof globalThis & { matchMedia?: Window['matchMedia'] };
  if (typeof view.matchMedia !== 'function') {
    return true;
  }
  return view.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** IntersectionObserver is missing in some test environments and very old browsers. */
export function canObserveIntersections(): boolean {
  return typeof (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver === 'function';
}
