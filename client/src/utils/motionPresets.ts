import type { Transition, Variants } from 'framer-motion';

/**
 * Shared Neo-Brutalist Motion Presets for ReplayFX Terminal
 * Uses GPU-composited properties only (transform, opacity) so chart FPS stays locked at 60fps.
 * Global reduced-motion is enforced via <MotionConfig reducedMotion="user"> in App.tsx.
 */

export const SNAP_SPRING: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 34,
  mass: 0.72,
};

export const SHEET_SPRING: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 34,
  mass: 0.82,
};

export const MICRO_SPRING: Transition = {
  type: 'spring',
  stiffness: 560,
  damping: 38,
};

export const BAR_EASE: Transition = {
  duration: 0.2,
  ease: [0.16, 1, 0.3, 1],
};

export const BACKDROP_VARIANTS: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.16, ease: 'easeOut' } },
  exit: { opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } },
};

export const MODAL_VARIANTS: Variants = {
  hidden: { opacity: 0, scale: 0.94, y: 12 },
  visible: { opacity: 1, scale: 1, y: 0, transition: SNAP_SPRING },
  exit: { opacity: 0, scale: 0.96, y: 8, transition: { duration: 0.13, ease: [0.4, 0, 1, 1] } },
};

export const SHEET_VARIANTS: Variants = {
  hidden: { y: '100%' },
  visible: { y: 0, transition: SHEET_SPRING },
  exit: { y: '100%', transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] } },
};

export const REPLAY_BAR_VARIANTS: Variants = {
  hidden: { opacity: 0, y: -10 },
  visible: { opacity: 1, y: 0, transition: BAR_EASE },
  exit: { opacity: 0, y: -8, transition: { duration: 0.14, ease: [0.4, 0, 1, 1] } },
};

export const FLOATING_PANEL_VARIANTS: Variants = {
  hidden: { opacity: 0, scale: 0.95, y: -8 },
  visible: { opacity: 1, scale: 1, y: 0, transition: SNAP_SPRING },
  exit: { opacity: 0, scale: 0.95, y: -6, transition: { duration: 0.13 } },
};
