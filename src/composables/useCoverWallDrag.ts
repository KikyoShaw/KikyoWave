import { onBeforeUnmount, onMounted, watch, type Ref } from 'vue';
import { COVER_WALL_VIEW } from '../utils/coverWallView';

export interface CoverWallDragOptions {
  wall: Ref<HTMLElement | null>;
  paused: () => boolean;
  canDrag: () => boolean;
  canTilt?: () => boolean;
  onMove: (dx: number, dy: number) => void;
  onStart: () => void;
  onPress?: () => void;
  onStop?: () => void;
}

// Distances use screen CSS pixels; velocities use CSS pixels per millisecond.
const DRAG_THRESHOLD_PX = 6;
const MOTION_STALE_MS = 80;
const MIN_SAMPLE_MS = 1;
const VELOCITY_SMOOTHING_MS = 32;
const MAX_SPEED_PX_MS = 2;
const MIN_INERTIA_SPEED_PX_MS = 0.02;
const INERTIA_DURATION_MS = 180;
const INERTIA_DECAY_MS = 60;
const TILT_DISTANCE_RATIO = 0.35;
const TILT_FOLLOW_MS = 45;
const TILT_EPSILON_DEG = 0.02;

function clampAngle(value: number, limit: number) {
  return Math.max(-limit, Math.min(limit, value));
}

function followAngle(value: number, target: number, factor: number) {
  const next = value + (target - value) * factor;
  return Math.abs(target - next) < TILT_EPSILON_DEG ? target : next;
}

export function useCoverWallDrag(options: CoverWallDragOptions): {
  onPointerDown: (event: PointerEvent) => void;
  onClickCapture: (event: MouseEvent) => void;
  onFocusIn: (event: FocusEvent) => void;
  isActive: () => boolean;
  cancelForLayout: () => void;
  cancel: () => void;
} {
  let mounted = false;
  let motionQuery: MediaQueryList | null = null;
  let reducedMotion = false;
  let element: HTMLElement | null = null;
  let activePointerId: number | null = null;
  let interacting = false;
  let dragging = false;
  let suppressClick = false;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let lastMotionTime = 0;
  let pendingX = 0;
  let pendingY = 0;
  let velocityX = 0;
  let velocityY = 0;
  let rotateX = 0;
  let rotateY = 0;
  let targetRotateX = 0;
  let targetRotateY = 0;
  let startRotateX = 0;
  let startRotateY = 0;
  let tiltWidth = 1;
  let tiltHeight = 1;
  let inertiaRemaining = 0;
  let frameId: number | null = null;
  let lastFrameTime = 0;

  function motionEnabled() {
    return !options.paused() && !reducedMotion;
  }

  function tiltEnabled() {
    return motionEnabled() && options.canTilt?.() !== false;
  }

  function stopFrame() {
    if (frameId !== null) window.cancelAnimationFrame(frameId);
    frameId = null;
    lastFrameTime = 0;
  }

  function removePointerListeners() {
    window.removeEventListener('pointermove', onPointerMove, true);
    window.removeEventListener('pointerup', onPointerUp, true);
    window.removeEventListener('pointercancel', onPointerCancel, true);
    element?.removeEventListener('lostpointercapture', onLostPointerCapture);
  }

  function releasePointerCapture(root: HTMLElement | null, pointerId: number | null) {
    if (!root || pointerId === null) return;
    try {
      if (root.hasPointerCapture(pointerId)) root.releasePointerCapture(pointerId);
    } catch {
      // The browser may already have invalidated this pointer or detached its target.
    }
  }

  function writeTilt(root: HTMLElement | null = options.wall.value) {
    const roll = rotateX / COVER_WALL_VIEW.maxRotateX
      * rotateY / COVER_WALL_VIEW.maxRotateY * COVER_WALL_VIEW.maxFlowRoll;
    root?.style.setProperty('--wall-drag-rotate-x', `${rotateX.toFixed(3)}deg`);
    root?.style.setProperty('--wall-drag-rotate-y', `${rotateY.toFixed(3)}deg`);
    root?.style.setProperty('--wall-drag-rotate-z', `${roll.toFixed(3)}deg`);
  }

  function clearTilt(root: HTMLElement | null) {
    root?.style.removeProperty('--wall-drag-rotate-x');
    root?.style.removeProperty('--wall-drag-rotate-y');
    root?.style.removeProperty('--wall-drag-rotate-z');
  }

  // Stop transient input and inertia without discarding the current viewing pose.
  function cancel() {
    if (!mounted) return;
    const hadSession = element !== null;
    if (dragging) suppressClick = true;
    const pointerId = activePointerId;
    activePointerId = null;
    dragging = false;
    removePointerListeners();
    releasePointerCapture(element, pointerId);
    stopFrame();
    pendingX = pendingY = 0;
    velocityX = velocityY = 0;
    targetRotateX = rotateX;
    targetRotateY = rotateY;
    startRotateX = startRotateY = 0;
    tiltWidth = tiltHeight = 1;
    inertiaRemaining = 0;
    interacting = false;
    element?.classList.remove('is-interacting', 'is-dragging');
    element = null;
    if (hadSession) options.onStop?.();
  }

  function cancelForLayout() {
    if (activePointerId === null) {
      cancel();
      return;
    }
    // Rebase an active press onto the new geometry without losing its release listener.
    stopFrame();
    pendingX = pendingY = 0;
    velocityX = velocityY = 0;
    inertiaRemaining = 0;
    targetRotateX = startRotateX = rotateX;
    targetRotateY = startRotateY = rotateY;
    startX = lastX;
    startY = lastY;
    tiltWidth = Math.max(1, (element?.clientWidth ?? 1) * TILT_DISTANCE_RATIO);
    tiltHeight = Math.max(1, (element?.clientHeight ?? 1) * TILT_DISTANCE_RATIO);
  }

  function beginInteraction() {
    interacting = true;
    element?.classList.add('is-interacting');
    // Cache the current animations after interaction removes the idle hover/focus pause.
    options.onStart();
  }

  function flushMovement() {
    const dx = pendingX;
    const dy = pendingY;
    pendingX = pendingY = 0;
    if (dx !== 0 || dy !== 0) options.onMove(dx, dy);
  }

  function updateTiltTarget() {
    if (!tiltEnabled()) return;
    targetRotateX = clampAngle(
      startRotateX + (lastY - startY) / tiltHeight * COVER_WALL_VIEW.maxRotateX,
      COVER_WALL_VIEW.maxRotateX,
    );
    targetRotateY = clampAngle(
      startRotateY - (lastX - startX) / tiltWidth * COVER_WALL_VIEW.maxRotateY,
      COVER_WALL_VIEW.maxRotateY,
    );
  }

  function hasPendingTilt() {
    return rotateX !== targetRotateX || rotateY !== targetRotateY;
  }

  function advanceTilt(dt: number) {
    const follow = 1 - Math.exp(-dt / TILT_FOLLOW_MS);
    rotateX = followAngle(rotateX, targetRotateX, follow);
    rotateY = followAngle(rotateY, targetRotateY, follow);
    writeTilt();
    return hasPendingTilt();
  }

  function requestFrame() {
    if (!mounted || !interacting || frameId !== null) return;
    if (lastFrameTime === 0) lastFrameTime = performance.now();
    frameId = window.requestAnimationFrame(onFrame);
  }

  function onFrame(now: number) {
    frameId = null;
    if (!mounted || !element || !interacting) return;
    const root = element;
    const dt = Math.max(0, now - lastFrameTime);
    lastFrameTime = now;

    if (activePointerId !== null) {
      flushMovement();
      if (element !== root || !interacting) return;
      const following = dragging && tiltEnabled() && advanceTilt(dt);
      if (following) requestFrame();
      else lastFrameTime = 0;
      return;
    }

    if (!motionEnabled()) {
      cancel();
      return;
    }

    if (inertiaRemaining > 0) {
      const step = Math.min(dt, inertiaRemaining);
      const decay = Math.exp(-step / INERTIA_DECAY_MS);
      const integral = INERTIA_DECAY_MS * (1 - decay);
      pendingX = velocityX * integral;
      pendingY = velocityY * integral;
      velocityX *= decay;
      velocityY *= decay;
      inertiaRemaining -= step;
      if (Math.hypot(velocityX, velocityY) < MIN_INERTIA_SPEED_PX_MS) inertiaRemaining = 0;
      flushMovement();
      if (element !== root || !interacting) return;
    }

    const following = tiltEnabled() && advanceTilt(dt);
    if (inertiaRemaining > 0 || following) requestFrame();
    else cancel();
  }

  function trackPointer(event: PointerEvent) {
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    if (dx === 0 && dy === 0) return false;
    const now = performance.now();
    const elapsed = now - lastMotionTime;
    const sampleTime = Math.max(MIN_SAMPLE_MS, Math.min(MOTION_STALE_MS, elapsed));
    if (elapsed >= MOTION_STALE_MS) velocityX = velocityY = 0;
    const blend = 1 - Math.exp(-sampleTime / VELOCITY_SMOOTHING_MS);
    velocityX += (dx / sampleTime - velocityX) * blend;
    velocityY += (dy / sampleTime - velocityY) * blend;
    const speed = Math.hypot(velocityX, velocityY);
    if (speed > MAX_SPEED_PX_MS) {
      velocityX *= MAX_SPEED_PX_MS / speed;
      velocityY *= MAX_SPEED_PX_MS / speed;
    }
    lastX = event.clientX;
    lastY = event.clientY;
    lastMotionTime = now;

    if (!dragging) {
      const totalX = lastX - startX;
      const totalY = lastY - startY;
      if (Math.hypot(totalX, totalY) < DRAG_THRESHOLD_PX) return false;
      dragging = true;
      suppressClick = true;
      element?.classList.add('is-dragging');
      if (!interacting) beginInteraction();
      if (activePointerId !== event.pointerId || !element) return false;
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // Window listeners still complete the gesture if capture is unavailable.
      }
      pendingX += totalX;
      pendingY += totalY;
    } else {
      pendingX += dx;
      pendingY += dy;
    }
    updateTiltTarget();
    return true;
  }

  function onPointerMove(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return;
    if (!options.canDrag() || (event.pointerType === 'mouse' && (event.buttons & 1) === 0)) {
      cancel();
      return;
    }
    event.preventDefault();
    if (trackPointer(event)) requestFrame();
  }

  function onPointerUp(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return;
    const root = element;
    const wasDragging = dragging;
    if (wasDragging) trackPointer(event);
    activePointerId = null;
    dragging = false;
    removePointerListeners();
    releasePointerCapture(root, event.pointerId);
    root?.classList.remove('is-dragging');
    stopFrame();
    flushMovement();
    if (element !== root) return;
    if (!interacting) {
      cancel();
      return;
    }

    const now = performance.now();
    const idleTime = now - lastMotionTime;
    if (wasDragging && motionEnabled() && idleTime < MOTION_STALE_MS) {
      const freshness = Math.exp(-idleTime / MOTION_STALE_MS);
      velocityX *= freshness;
      velocityY *= freshness;
      if (Math.hypot(velocityX, velocityY) >= MIN_INERTIA_SPEED_PX_MS) {
        inertiaRemaining = INERTIA_DURATION_MS;
      }
    } else {
      velocityX = velocityY = 0;
    }
    lastFrameTime = now;
    if (inertiaRemaining > 0 || (tiltEnabled() && hasPendingTilt())) requestFrame();
    else cancel();
  }

  function onPointerCancel(event: PointerEvent) {
    if (event.pointerId === activePointerId) cancel();
  }

  function onLostPointerCapture(event: PointerEvent) {
    if (event.target === element && event.pointerId === activePointerId) cancel();
  }

  function onPointerDown(event: PointerEvent) {
    if (!mounted || !event.isPrimary || event.button !== 0 || activePointerId !== null) return;
    suppressClick = false;
    if (!options.canDrag()) return;
    const root = options.wall.value;
    const target = event.target;
    if (!root || !(target instanceof Element)) return;
    const plane = target.closest('.cover-wall__plane');
    if (!plane || !root.contains(plane)) return;

    event.preventDefault();
    if (element && element !== root) cancel();
    const takingOver = interacting;
    stopFrame();
    inertiaRemaining = 0;
    velocityX = velocityY = 0;
    pendingX = pendingY = 0;
    targetRotateX = rotateX;
    targetRotateY = rotateY;
    element = root;
    activePointerId = event.pointerId;
    startX = lastX = event.clientX;
    startY = lastY = event.clientY;
    startRotateX = rotateX;
    startRotateY = rotateY;
    tiltWidth = Math.max(1, root.clientWidth * TILT_DISTANCE_RATIO);
    tiltHeight = Math.max(1, root.clientHeight * TILT_DISTANCE_RATIO);
    lastMotionTime = performance.now();
    window.addEventListener('pointermove', onPointerMove, { capture: true, passive: false });
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onPointerCancel, true);
    root.addEventListener('lostpointercapture', onLostPointerCapture);
    options.onPress?.();
    if (takingOver) beginInteraction();
  }

  function onClickCapture(event: MouseEvent) {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function onFocusIn(event: FocusEvent) {
    const target = event.target;
    if (!mounted || !(target instanceof Element)) return;
    if (target.closest('.cover-wall__keyboard-picker') && options.wall.value?.contains(target)) cancel();
  }

  function onVisibilityChange() {
    if (document.hidden) cancel();
  }

  function onMotionChange(event: MediaQueryListEvent) {
    reducedMotion = event.matches;
    if (reducedMotion) cancel();
  }

  watch(
    [options.paused, options.canDrag, options.wall],
    ([paused, canDrag, root], [wasPaused, , previousRoot]) => {
      if (!mounted) return;
      if (root !== previousRoot) {
        cancel();
        clearTilt(previousRoot);
        writeTilt(root);
      } else if ((paused && !wasPaused) || !canDrag) {
        cancel();
      }
    },
    { flush: 'sync' },
  );

  onMounted(() => {
    mounted = true;
    motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotion = motionQuery.matches;
    motionQuery.addEventListener('change', onMotionChange);
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', onVisibilityChange);
    writeTilt();
  });

  onBeforeUnmount(() => {
    if (!mounted) return;
    cancel();
    clearTilt(options.wall.value);
    mounted = false;
    motionQuery?.removeEventListener('change', onMotionChange);
    motionQuery = null;
    window.removeEventListener('blur', cancel);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  });

  return {
    onPointerDown,
    onClickCapture,
    onFocusIn,
    isActive: () => activePointerId !== null || interacting,
    cancelForLayout,
    cancel,
  };
}
