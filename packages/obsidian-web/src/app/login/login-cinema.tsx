'use client';

import { useEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { useUiStore, type LoginArrivalFrame } from '@/store/ui-store';
import styles from './login.module.css';

export const loginScenes = [
  { src: '/reel-login-coast.webp', position: '44% 53%', tint: '#14282d', density: 66 },
  { src: '/reel-login-city.webp', position: '42% 52%', tint: '#30222b', density: 61 },
  { src: '/reel-login.webp', position: '50% 56%', tint: '#17283e', density: 65 }
] as const;

const sceneDuration = 11_000;

export function captureLoginArrival(backdrop: HTMLDivElement | null): LoginArrivalFrame[] {
  if (!backdrop) return [];

  return Array.from(backdrop.querySelectorAll('img')).map((image) => {
    const style = window.getComputedStyle(image);
    return {
      src: image.getAttribute('src') ?? '',
      position: style.objectPosition,
      transform: style.transform,
      opacity: Number(window.getComputedStyle(image.parentElement!).opacity)
    };
  });
}

export function LoginCinema({
  backdropRef, current, previous, onAdvance, onSettled, reducedMotion, suspended
}: {
  backdropRef: RefObject<HTMLDivElement | null>;
  current: number;
  previous: number | null;
  onAdvance: (index: number) => void;
  onSettled: () => void;
  reducedMotion: boolean;
  suspended: boolean;
}) {
  const [hidden, setHidden] = useState(false);
  const stopped = reducedMotion || suspended || hidden;

  useEffect(() => {
    const updateVisibility = () => setHidden(document.hidden);
    updateVisibility();
    document.addEventListener('visibilitychange', updateVisibility);
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  useEffect(() => {
    if (stopped) return;
    let cancelled = false;
    const image = new Image();

    const timer = window.setTimeout(async () => {
      for (let offset = 1; offset < loginScenes.length && !cancelled; offset += 1) {
        const index = (current + offset) % loginScenes.length;
        image.src = loginScenes[index]!.src;
        if (await image.decode().then(() => true, () => false)) {
          if (!cancelled) onAdvance(index);
          break;
        }
      }
    }, sceneDuration);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [current, onAdvance, stopped]);

  return (
    <div ref={backdropRef} className={styles.cinema} data-paused={stopped || undefined} aria-hidden="true">
      {(previous === null ? [current] : [previous, current]).map((index) => {
        const scene = loginScenes[index]!;
        const entering = index === current && previous !== null;
        return (
          <motion.div
            key={scene.src}
            className={styles.scene}
            initial={entering ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={{ duration: reducedMotion ? 0 : 1.65, ease: [0.35, 0, 0.25, 1] }}
            onAnimationComplete={entering ? onSettled : undefined}
          >
            <img src={scene.src} alt="" fetchPriority={index === 0 ? 'high' : 'auto'} style={{ objectPosition: scene.position }} />
          </motion.div>
        );
      })}
    </div>
  );
}

export function LoginHomeArrival() {
  const frames = useUiStore((state) => state.loginArrival);
  const setArrival = useUiStore((state) => state.setLoginArrival);
  if (!frames?.length) return null;

  return createPortal(
    <motion.div
      className={styles.arrival}
      data-reel-login-arrival=""
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ duration: 0.46, ease: [0.22, 0.65, 0.3, 1] }}
      onAnimationComplete={() => setArrival(null)}
      aria-hidden="true"
    >
      {frames.map((frame) => (
        <div className={styles.scene} key={frame.src} style={{ opacity: frame.opacity }}>
          <img src={frame.src} alt="" style={{ objectPosition: frame.position, transform: frame.transform }} />
        </div>
      ))}
    </motion.div>,
    document.body
  );
}
