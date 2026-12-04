<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, type CSSProperties } from 'vue';
import type { Cover } from '../types';
import { useCoverWallDrag } from '../composables/useCoverWallDrag';
import { useCoverWallTransition } from '../composables/useCoverWallTransition';
import { COVER_WALL_VIEW, getCoverWallViewBounds } from '../utils/coverWallView';
import AppIcon from './AppIcon.vue';

const props = withDefaults(defineProps<{
  covers: readonly Cover[];
  selectedId: number | null;
  paused: boolean;
  speed: number;
  viewMotionAllowed?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
}>(), {
  viewMotionAllowed: true,
  emptyTitle: '还没有找到这份心动',
  emptyDescription: '换个关键词，或回到全部封面继续漫游。',
});

const emit = defineEmits<{
  select: [cover: Cover];
  reset: [];
}>();

interface ColumnMotion {
  id: number;
  x: number;
  worldColumn: number;
  flowSign: 1 | -1;
  coverOffset: number;
  size: number;
  pitch: number;
  groupHeight: number;
  rowHeights: readonly number[];
  rowOffsets: readonly number[];
  duration: number;
  delay: number;
  animation: Animation | null;
}

interface WallColumn {
  id: number;
  size: number;
  copyCount: number;
  heights: readonly number[];
  style: CSSProperties;
  covers: readonly Cover[];
  columnRef: (element: unknown) => void;
  trackRef: (element: unknown) => void;
}

interface RowPosition {
  row: number;
  fraction: number;
  inGap: boolean;
}

interface CardFocus {
  columnId: number;
  coverId: number;
}

const BUFFER_COLUMNS = 2;
const SCENE_SCALE = COVER_WALL_VIEW.scale;
const MIN_CARD_SIZE = 120;
const MAX_CARD_SIZE = 360;
const MAX_PLAYBACK_RATE = 3;
const DEFAULT_CARD_SIZE = 280;
const CARD_GAP = 12;
const FOCUS_DURATION_MS = 5000;
const FOCUS_CARD_SCALE = 1.8;
const WHEEL_SIZE_PER_PIXEL = 0.18;
const WHEEL_LINE_PIXELS = 16;
const phases = [0.12, 0.66, 0.32, 0.84, 0.49, 0.06, 0.72] as const;
const wall = ref<HTMLElement | null>(null);
const cardSize = ref(Math.min(MAX_CARD_SIZE, Math.max(MIN_CARD_SIZE, DEFAULT_CARD_SIZE)));
const dimensions = ref({ width: 1600, height: 900 });
const columns = shallowRef<WallColumn[]>([]);
const layoutSync = ref(0);
const playbackRate = computed(() => Number.isFinite(props.speed) ? Math.min(MAX_PLAYBACK_RATE, Math.max(0.2, props.speed)) : 1);
const focusedCard = shallowRef<CardFocus | null>(null);
let focusTimer: ReturnType<typeof setTimeout> | undefined;
let focusRevision = 0;
let focusLayoutPending = false;
let disposed = false;
const motionColumns: ColumnMotion[] = [];
const columnNodes = new Map<number, HTMLElement>();
const trackNodes = new Map<number, HTMLElement>();
const phasesToRestore = new Map<number, number>();
const recycledColumns = new Set<ColumnMotion>();
const requestedPlaybackRates = new WeakMap<Animation, number>();
let previousCovers: readonly Cover[] | undefined;
let nextColumnId = 0;
let pendingCardSize: number | null = null;
let wheelFrameId: number | null = null;
let resizeObserver: ResizeObserver | undefined;
let hasMeasuredSize = false;

function modulo(value: number, period: number) {
  return ((value % period) + period) % period;
}

// Visual phases measure upward displacement for both normal/up and reverse/down tracks.
function getColumnPhase(column: ColumnMotion, time: number) {
  return modulo(column.flowSign * (time - column.delay), column.duration) / column.duration;
}

function getColumnTime(column: ColumnMotion, phase: number) {
  // Keep seeks in a non-negative cycle without changing the visual phase.
  return modulo(column.delay + column.flowSign * phase * column.duration, column.duration);
}

function getRowPosition(column: ColumnMotion, phase: number, centerY: number): RowPosition {
  const y = modulo(centerY + phase * column.groupHeight, column.groupHeight);
  let row = column.rowOffsets.length - 1;
  while (row > 0 && column.rowOffsets[row]! > y) row -= 1;
  const offset = y - column.rowOffsets[row]!;
  const height = column.rowHeights[row]!;
  const inGap = offset > height;
  return { row, inGap, fraction: inGap ? (offset - height) / CARD_GAP : offset / height };
}

const layout = computed(() => {
  const { width, height } = dimensions.value;
  const size = cardSize.value;
  const gap = CARD_GAP;
  const view = getCoverWallViewBounds(width, height);
  const horizontalOverscan = Math.ceil(Math.max(gap, view.halfWidth - width / 2 + gap));
  const pitch = size + gap;
  const columnCount = Math.ceil((width + horizontalOverscan * 2 + gap) / pitch);
  const verticalOverscan = Math.ceil(Math.max(gap, view.halfHeight - height / 2 + gap));
  const rowCount = Math.max(1, props.covers.length);
  const focusSize = focusedCard.value ? size * FOCUS_CARD_SCALE : size;

  return {
    columnCount,
    cardSize: size,
    focusSize,
    gap,
    verticalOverscan,
    rowCount,
    pitch,
    perspective: view.perspective,
    planeWidth: columnCount * pitch - gap + focusSize - size,
    sceneHeight: height + verticalOverscan * 2,
    centerY: height / 2 + verticalOverscan,
    scale: focusedCard.value ? 1 : SCENE_SCALE,
  };
});
let previousLayout: typeof layout.value | undefined;

const wallStyle = computed<CSSProperties>(() => ({
  '--wall-card-size': `${layout.value.cardSize}px`,
  '--wall-gap': `${layout.value.gap}px`,
  '--wall-overscan-y': `${layout.value.verticalOverscan}px`,
  '--wall-plane-width': `${layout.value.planeWidth}px`,
  '--wall-perspective': `${layout.value.perspective}px`,
  '--wall-base-rotate-x': `${COVER_WALL_VIEW.baseRotateX}deg`,
  '--wall-base-rotate-y': `${COVER_WALL_VIEW.baseRotateY}deg`,
  '--wall-scene-scale': SCENE_SCALE,
}));

function writeColumnPosition(column: ColumnMotion) {
  columnNodes.get(column.id)?.style.setProperty('--wall-column-x', `${column.x.toFixed(3)}px`);
}

function coversForOffset(coverOffset: number) {
  const source = props.covers;
  if (source.length === 0) return [];
  return Array.from({ length: layout.value.rowCount }, (_, row) => source[modulo(row + coverOffset, source.length)]!);
}

function refreshAnimationReferences(targets: Iterable<ColumnMotion> = motionColumns) {
  for (const column of targets) {
    column.animation = trackNodes.get(column.id)?.getAnimations()[0] ?? null;
  }
}

function syncAnimations(layoutChanged: boolean, speedChanged: boolean) {
  // Recycled tracks keep their nodes; only a layout rebuild needs a full DOM sync.
  refreshAnimationReferences(layoutChanged ? motionColumns : recycledColumns);
  const speed = playbackRate.value;
  for (const column of layoutChanged || speedChanged ? motionColumns : recycledColumns) {
    const animation = column.animation;
    if (!animation) continue;
    if (layoutChanged) {
      const phase = phasesToRestore.get(column.id);
      if (phase !== undefined) animation.currentTime = getColumnTime(column, phase);
    }
    // playbackRate can still expose the old value while a previous request is pending.
    if (requestedPlaybackRates.get(animation) !== speed) {
      animation.updatePlaybackRate(speed);
      requestedPlaybackRates.set(animation, speed);
    }
  }
  if (layoutChanged) phasesToRestore.clear();
  recycledColumns.clear();
}

function moveColumns(screenDx: number, screenDy: number) {
  const { scale, pitch, columnCount } = layout.value;
  const dx = screenDx / scale;
  const dy = screenDy / scale;
  const minimumX = -BUFFER_COLUMNS * pitch;
  const span = motionColumns.reduce((total, column) => total + column.pitch, 0);
  if (span === 0) return;
  let changedColumns: WallColumn[] | undefined;

  for (const [index, column] of motionColumns.entries()) {
    const wraps = dx === 0 ? 0 : Math.floor((column.x + dx - minimumX) / span);
    const willFlip = wraps !== 0 && modulo(wraps * motionColumns.length, 2) !== 0;
    const animation = column.animation;
    let phase: number | undefined;
    if ((dy !== 0 || willFlip) && animation) {
      const time = animation.currentTime;
      if (typeof time === 'number' && Number.isFinite(time)) {
        phase = getColumnPhase(column, time);
        if (dy !== 0) phase = modulo(phase - dy / column.groupHeight, 1);
      }
    }

    if (dx !== 0) {
      column.x += dx;
      if (wraps !== 0) {
        column.x -= wraps * span;
        column.worldColumn = modulo(column.worldColumn - wraps * motionColumns.length, columnCount);
        if (column.id !== focusedCard.value?.columnId) {
          column.coverOffset = Math.floor(column.worldColumn * props.covers.length / columnCount);
        }
        if (willFlip) {
          column.flowSign = column.flowSign === 1 ? -1 : 1;
          // Direction changes reuse the CSSAnimation: commit it before seeking its new time.
          columnNodes.get(column.id)?.style.setProperty('--column-direction', column.flowSign === 1 ? 'normal' : 'reverse');
        }
        recycledColumns.add(column);
        changedColumns ??= [...columns.value];
        changedColumns[index] = {
          ...changedColumns[index]!,
          style: {
            ...changedColumns[index]!.style,
            '--column-direction': column.flowSign === 1 ? 'normal' : 'reverse',
          },
          covers: coversForOffset(column.coverOffset),
        };
      }
      writeColumnPosition(column);
    }

    if (phase !== undefined && animation) animation.currentTime = getColumnTime(column, phase);
  }

  if (changedColumns) columns.value = changedColumns;
}

const focusMotion = useCoverWallTransition(wall, () => props.viewMotionAllowed, MAX_PLAYBACK_RATE);
const { onPointerDown, onClickCapture, onFocusIn, isActive: isDragActive, cancelForLayout, cancel: cancelDrag } = useCoverWallDrag({
  wall,
  paused: () => props.paused,
  canDrag: () => props.covers.length > 0,
  canTilt: () => focusedCard.value === null,
  onMove: moveColumns,
  onStart: refreshAnimationReferences,
  onPress: () => {
    focusMotion.cancel();
    clearFocusTimer();
  },
  onStop: scheduleFocusRestore,
});

function clearFocusTimer() {
  if (focusTimer !== undefined) clearTimeout(focusTimer);
  focusTimer = undefined;
}

function scheduleFocusRestore() {
  clearFocusTimer();
  if (disposed || !focusedCard.value || isDragActive()) return;
  focusTimer = setTimeout(() => {
    focusTimer = undefined;
    if (!disposed && !isDragActive()) exitFocus();
  }, FOCUS_DURATION_MS);
}

function updateFocus(next: CardFocus | null, onCommit?: () => void, animate = true, clickedCard?: HTMLElement) {
  const revision = ++focusRevision;
  const snapshot = animate ? focusMotion.capture(clickedCard, next ? cardSize.value * FOCUS_CARD_SCALE : undefined) : null;
  if (!animate) focusMotion.cancel();
  if (disposed) return;
  if (next && (!props.covers.some(cover => cover.id === next.coverId)
    || !motionColumns.some(column => column.id === next.columnId))) return;
  focusLayoutPending = true;
  focusedCard.value = next;
  onCommit?.();
  void nextTick().then(async () => {
    if (disposed || revision !== focusRevision) return;
    focusLayoutPending = false;
    await focusMotion.play(snapshot);
    if (disposed || revision !== focusRevision) return;
    if (next) scheduleFocusRestore();
  });
}

function exitFocus(animate = true) {
  clearFocusTimer();
  if (!focusedCard.value) return;
  cancelDrag();
  clearFocusTimer();
  updateFocus(null, undefined, animate);
}

function focusCover(cover: Cover, columnId: number, event: MouseEvent) {
  if (!props.covers.some(item => item.id === cover.id)) return;
  if (!motionColumns.some(column => column.id === columnId)) return;
  cancelDrag();
  clearFocusTimer();
  const clickedCard = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
  updateFocus({ columnId, coverId: cover.id }, () => emit('select', cover), true, clickedCard);
}

function selectKeyboardCover(cover: Cover) {
  exitFocus(false);
  emit('select', cover);
}

function resetColumns() {
  if (!hasMeasuredSize) return;
  if (!focusLayoutPending) focusMotion.cancel();
  if (previousCovers && previousCovers !== props.covers) {
    focusRevision += 1;
    focusLayoutPending = false;
    focusMotion.cancel();
    if (focusedCard.value) {
      exitFocus(false);
      return;
    }
  }
  const previous = previousLayout;
  const next = layout.value;
  const focus = focusedCard.value;
  refreshAnimationReferences();
  const ordered = [...motionColumns].sort((left, right) => left.x - right.x);
  let anchor: ColumnMotion | undefined;
  if (previousCovers === props.covers && previous) {
    if (focus) anchor = ordered.find(column => column.id === focus.columnId);
    else {
      for (const column of ordered) {
        if (!anchor || Math.abs(column.x + column.size / 2 - previous.planeWidth / 2)
          < Math.abs(anchor.x + anchor.size / 2 - previous.planeWidth / 2)) anchor = column;
      }
    }
  }
  if (focus && !anchor) {
    exitFocus();
    return;
  }
  const reusable = new Map<number, {
    column: ColumnMotion;
    position: RowPosition | undefined;
  }>();
  if (anchor && previous) {
    const anchorIndex = ordered.indexOf(anchor);
    for (const [index, column] of ordered.entries()) {
      // A second pre-flush rebuild must use the phase for the pending layout, not old DOM timing.
      let phase = phasesToRestore.get(column.id);
      if (phase === undefined) {
        const time = column.animation?.currentTime;
        if (typeof time === 'number' && Number.isFinite(time)) phase = getColumnPhase(column, time);
      }
      const position = phase === undefined ? undefined : getRowPosition(column, phase, previous.centerY);
      reusable.set(index - anchorIndex, { column, position });
    }
  }

  cancelForLayout();
  previousCovers = props.covers;
  previousLayout = next;
  phasesToRestore.clear();
  recycledColumns.clear();
  motionColumns.length = 0;
  layoutSync.value += 1;
  if (props.covers.length === 0) {
    columns.value = [];
    return;
  }

  const { columnCount, cardSize: baseSize, pitch, gap, rowCount } = next;
  const anchorSize = focus ? next.focusSize : baseSize;
  const anchorX = focus
    ? next.planeWidth / 2 - anchorSize / 2
    : anchor && previous
      ? next.planeWidth / 2 - anchorSize / 2
        + (anchor.x + anchor.size / 2 - previous.planeWidth / 2) * pitch / anchor.pitch
      : (next.planeWidth - dimensions.value.width) / 2;
  const anchorWorldColumn = anchor?.worldColumn ?? 0;
  const anchorFlowSign = anchor?.flowSign ?? -1;
  const firstOffset = Math.ceil((-BUFFER_COLUMNS * pitch - anchorX) / pitch);
  const extraWidth = next.focusSize - baseSize;
  const baseGroupHeight = rowCount * (baseSize + gap);
  // Keep the same repeated nodes on both sides of a focus transition.
  const copyCount = Math.ceil((next.sceneHeight + gap) / baseGroupHeight) + 1;
  const baseHeights: readonly number[] = Array.from({ length: rowCount }, () => baseSize);
  const baseRowOffsets: readonly number[] = Array.from({ length: rowCount }, (_, row) => row * (baseSize + gap));
  columns.value = Array.from({ length: columnCount + BUFFER_COLUMNS * 2 }, (_, index) => {
    const offset = firstOffset + index;
    const saved = reusable.get(offset);
    const id = saved?.column.id ?? nextColumnId++;
    const isFocused = id === focus?.columnId;
    const size = isFocused ? next.focusSize : baseSize;
    const columnPitch = size + gap;
    const worldColumn = anchorWorldColumn + offset;
    const coverOffset = saved?.column.coverOffset ?? Math.floor(worldColumn * props.covers.length / columnCount);
    const covers = coversForOffset(coverOffset);
    const heights: readonly number[] = isFocused
      ? covers.map(cover => cover.id === focus?.coverId ? size : baseSize)
      : baseHeights;
    let rowOffsets: readonly number[] = baseRowOffsets;
    let groupHeight = baseGroupHeight;
    if (isFocused) {
      const offsets: number[] = [];
      groupHeight = 0;
      for (const height of heights) {
        offsets.push(groupHeight);
        groupHeight += height + gap;
      }
      rowOffsets = offsets;
    }
    const flowSign: ColumnMotion['flowSign'] = modulo(offset, 2) === 0
      ? anchorFlowSign
      : anchorFlowSign === 1 ? -1 : 1;
    const duration = Math.round(groupHeight / 19 * (1 + (id % 3) * 0.065) * 1000);
    const delay = -Math.round(duration * phases[id % phases.length]!);
    const column: ColumnMotion = saved?.column ?? {
      id,
      x: 0,
      worldColumn,
      flowSign,
      coverOffset,
      size,
      pitch: columnPitch,
      groupHeight,
      rowHeights: heights,
      rowOffsets,
      duration,
      delay,
      animation: null,
    };
    if (saved?.position) {
      const position = saved.position;
      const height = heights[position.row]!;
      const withinRow = position.inGap ? height + position.fraction * gap : position.fraction * height;
      const y = rowOffsets[position.row]! + withinRow;
      phasesToRestore.set(id, modulo(y - next.centerY, groupHeight) / groupHeight);
    }
    if (isFocused && focus) {
      const sourceIndex = props.covers.findIndex(cover => cover.id === focus.coverId);
      const row = modulo(sourceIndex - column.coverOffset, rowCount);
      const y = rowOffsets[row]! + heights[row]! / 2;
      phasesToRestore.set(id, modulo(y - next.centerY, groupHeight) / groupHeight);
    }
    column.x = anchorX + offset * pitch + (focus && offset > 0 ? extraWidth : 0);
    column.flowSign = flowSign;
    column.size = size;
    column.pitch = columnPitch;
    column.groupHeight = groupHeight;
    column.rowHeights = heights;
    column.rowOffsets = rowOffsets;
    column.duration = duration;
    column.delay = delay;
    column.animation = null;
    motionColumns.push(column);
    // Update reused nodes once; new nodes start at --wall-column-initial-x.
    writeColumnPosition(column);
    return {
      id,
      size,
      copyCount,
      heights,
      style: {
        '--wall-card-size': `${size}px`,
        '--wall-copy-count': copyCount,
        '--column-duration': `${duration}ms`,
        '--column-delay': `${delay}ms`,
        '--column-direction': flowSign === 1 ? 'normal' : 'reverse',
        '--wall-column-initial-x': `${column.x}px`,
      } as CSSProperties,
      covers,
      columnRef: (element: unknown) => {
        if (element instanceof HTMLElement) {
          columnNodes.set(id, element);
        } else {
          columnNodes.delete(id);
        }
      },
      trackRef: (element: unknown) => {
        if (element instanceof HTMLElement) trackNodes.set(id, element);
        else trackNodes.delete(id);
      },
    };
  });
}

watch([layout, () => props.covers], resetColumns, { immediate: true });
watch([layoutSync, playbackRate, columns], ([revision, speed], [previousRevision, previousSpeed]) => {
  syncAnimations(revision !== previousRevision, speed !== previousSpeed);
}, { flush: 'post' });
watch(() => props.selectedId, id => {
  if (focusedCard.value && id !== focusedCard.value.coverId) exitFocus();
});

function updateDimensions(width: number, height: number) {
  const roundedWidth = Math.round(width);
  const roundedHeight = Math.round(height);
  if (roundedWidth <= 0 || roundedHeight <= 0) return;
  if (hasMeasuredSize && dimensions.value.width === roundedWidth && dimensions.value.height === roundedHeight) return;
  hasMeasuredSize = true;
  dimensions.value = { width: roundedWidth, height: roundedHeight };
}

function flushWheelSize() {
  wheelFrameId = null;
  const size = pendingCardSize;
  pendingCardSize = null;
  if (size !== null && size !== cardSize.value) cardSize.value = size;
}

function onWheel(event: WheelEvent) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || props.covers.length === 0) return;
  const target = event.target;
  if (!(target instanceof Element)) return;
  const scene = target.closest('.cover-wall__scene');
  if (!scene || !wall.value?.contains(scene)) return;
  if (!Number.isFinite(event.deltaY) || event.deltaY === 0) return;

  const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE_PIXELS
    : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? dimensions.value.height : 1;
  event.preventDefault();
  focusMotion.cancel();
  if (focusedCard.value) scheduleFocusRestore();
  // Clamp every event, so reversing at either limit responds without accumulated overshoot.
  const current = pendingCardSize ?? cardSize.value;
  const size = Math.min(MAX_CARD_SIZE, Math.max(MIN_CARD_SIZE, current - event.deltaY * unit * WHEEL_SIZE_PER_PIXEL));
  if (size === current) return;
  pendingCardSize = size;
  if (wheelFrameId === null) wheelFrameId = window.requestAnimationFrame(flushWheelSize);
}

onMounted(() => {
  const element = wall.value;
  if (!element) return;
  element.addEventListener('wheel', onWheel, { passive: false });
  updateDimensions(element.clientWidth, element.clientHeight);
  resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (entry) updateDimensions(entry.contentRect.width, entry.contentRect.height);
  });
  resizeObserver.observe(element);
});

onBeforeUnmount(() => {
  disposed = true;
  focusRevision += 1;
  focusLayoutPending = false;
  focusMotion.cancel();
  clearFocusTimer();
  wall.value?.removeEventListener('wheel', onWheel);
  if (wheelFrameId !== null) window.cancelAnimationFrame(wheelFrameId);
  wheelFrameId = null;
  pendingCardSize = null;
  resizeObserver?.disconnect();
  columnNodes.clear();
  trackNodes.clear();
  motionColumns.length = 0;
  phasesToRestore.clear();
  recycledColumns.clear();
});
</script>

<template>
  <section
    ref="wall"
    class="cover-wall"
    :class="{ 'is-paused': paused, 'is-empty': covers.length === 0, 'is-card-focus': focusedCard !== null }"
    :style="wallStyle"
    aria-label="封面漫游"
    @pointerdown="onPointerDown"
    @click.capture="onClickCapture"
    @focusin="onFocusIn"
  >
    <!-- Visual copies are pointer targets; assistive technology gets one choice per cover below. -->
    <div v-if="covers.length" class="cover-wall__scene" aria-hidden="true">
      <div class="cover-wall__plane">
        <div
          v-for="column in columns"
          :key="column.id"
          :ref="column.columnRef"
          class="cover-wall__column"
          :class="{ 'is-focus-column': column.id === focusedCard?.columnId }"
          :style="column.style"
        >
          <div :ref="column.trackRef" class="cover-wall__track">
            <div v-for="copy in column.copyCount" :key="copy" class="cover-wall__group">
              <button
                v-for="(cover, index) in column.covers"
                :key="`${index}-${cover.id}`"
                type="button"
                class="cover-card"
                :class="{
                  'is-selected': cover.id === selectedId,
                  'is-focus-card': column.id === focusedCard?.columnId && cover.id === focusedCard?.coverId,
                }"
                :style="{ '--wall-card-height': `${column.heights[index]}px` }"
                tabindex="-1"
                :aria-label="`选择封面：${cover.title}`"
                @click="focusCover(cover, column.id, $event)"
              >
                <img
                  class="cover-card__image"
                  :src="cover.src"
                  :style="{ objectPosition: cover.objectPosition }"
                  :width="column.size"
                  :height="column.heights[index]"
                  alt=""
                  decoding="async"
                  :draggable="false"
                >
                <span class="cover-card__shade" />
                <span class="cover-card__caption">
                  <span class="cover-card__title">{{ cover.title }}</span>
                  <span class="cover-card__subtitle">{{ cover.subtitle }}</span>
                </span>
                <span class="cover-card__action">
                  <AppIcon :name="cover.id === selectedId ? 'check' : 'arrow-up-right'" :size="20" />
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <button
      v-if="focusedCard"
      type="button"
      class="cover-wall__focus-back"
      aria-label="返回倾斜浏览"
      title="返回倾斜浏览"
      @click="exitFocus()"
    >
      <AppIcon name="arrow-left" :size="22" />
    </button>

    <div class="cover-wall__vignette" aria-hidden="true" />

    <!-- A focused choice is brought into view instead of tabbing to a moving, clipped copy. -->
    <div v-if="covers.length" class="cover-wall__keyboard-picker" role="group" aria-label="选择封面">
      <button
        v-for="cover in covers"
        :key="cover.id"
        type="button"
        class="keyboard-cover"
        :aria-pressed="cover.id === selectedId"
        :aria-label="`选择封面：${cover.title}，${cover.subtitle}`"
        @click="selectKeyboardCover(cover)"
      >
        <img
          class="keyboard-cover__image"
          :src="cover.src"
          :style="{ objectPosition: cover.objectPosition }"
          width="288"
          height="288"
          alt=""
          decoding="async"
          :draggable="false"
        >
        <span class="keyboard-cover__details" aria-hidden="true">
          <span class="keyboard-cover__title">{{ cover.title }}</span>
          <span class="keyboard-cover__subtitle">{{ cover.subtitle }}</span>
          <span class="keyboard-cover__hint">Enter 选择 · Tab 浏览</span>
        </span>
      </button>
    </div>

    <div v-else class="cover-wall__empty">
      <span class="cover-wall__empty-icon" aria-hidden="true"><AppIcon name="image" :size="32" /></span>
      <h2>{{ emptyTitle }}</h2>
      <p>{{ emptyDescription }}</p>
      <button type="button" class="cover-wall__reset" @click="emit('reset')">
        <AppIcon name="arrow-left" :size="16" />
        <span>回到全部封面</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.cover-wall {
  position: absolute;
  inset: var(--wave-header-height, 92px) 0 0;
  overflow: hidden;
  isolation: isolate;
  color: #f3f0eb;
}

.cover-wall__scene {
  position: absolute;
  top: calc(var(--wall-overscan-y) * -1);
  left: 50%;
  width: var(--wall-plane-width);
  height: calc(100% + var(--wall-overscan-y) * 2);
  transform: translateX(-50%) perspective(var(--wall-perspective)) rotateX(calc(var(--wall-base-rotate-x) + var(--wall-drag-rotate-x, 0deg))) rotateY(calc(var(--wall-base-rotate-y) + var(--wall-drag-rotate-y, 0deg))) rotateZ(var(--wall-drag-rotate-z, 0deg)) scale(var(--wall-scene-scale));
  transform-origin: center;
  touch-action: none;
  user-select: none;
  cursor: grab;
}

.cover-wall.is-card-focus .cover-wall__scene {
  transform: translateX(-50%);
}

.cover-wall__focus-back {
  position: absolute;
  z-index: 4;
  top: 18px;
  left: 22px;
  display: grid;
  width: 48px;
  height: 48px;
  place-items: center;
  border: 1px solid rgb(255 255 255 / 18%);
  border-radius: 50%;
  background: rgb(30 29 33 / 72%);
  color: #ede8e2;
  backdrop-filter: blur(12px);
  cursor: pointer;
}

.cover-wall.is-card-focus .cover-card.is-focus-card .cover-card__shade,
.cover-wall.is-card-focus .cover-card.is-focus-card .cover-card__caption {
  opacity: 1;
  transform: none;
}

.cover-wall__plane {
  position: relative;
  width: 100%;
  height: 100%;
}

.cover-wall__column {
  position: absolute;
  top: 0;
  left: 0;
  width: var(--wall-card-size);
  height: 100%;
  min-width: 0;
  transform: translate3d(var(--wall-column-x, var(--wall-column-initial-x)), 0, 0);
  pointer-events: none;
}

.cover-wall.is-dragging,
.cover-wall.is-dragging .cover-wall__scene,
.cover-wall.is-dragging .cover-card {
  cursor: grabbing;
}

.cover-wall__track {
  width: 100%;
  pointer-events: none;
  animation-name: cover-wall-flow;
  animation-duration: var(--column-duration);
  animation-delay: var(--column-delay);
  animation-direction: var(--column-direction, normal);
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}

.cover-wall__group {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: var(--wall-gap);
  padding-bottom: var(--wall-gap);
  pointer-events: none;
}

.cover-card {
  position: relative;
  box-sizing: border-box;
  display: block;
  flex: 0 0 var(--wall-card-height, var(--wall-card-size));
  width: var(--wall-card-size);
  height: var(--wall-card-height, var(--wall-card-size));
  overflow: hidden;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: #211e1d;
  color: #fff;
  text-align: left;
  cursor: grab;
  user-select: none;
  pointer-events: auto;
  -webkit-app-region: no-drag;
}

.cover-card::after {
  position: absolute;
  z-index: 2;
  inset: 0;
  border: 1px solid rgb(255 255 255 / 7%);
  border-radius: inherit;
  content: '';
  pointer-events: none;
  transition: border-color 180ms ease;
}

.cover-card.is-selected::after {
  border: 2px solid rgb(244 231 205 / 72%);
}

.cover-card__image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.87;
  pointer-events: none;
  transition: opacity 240ms ease, transform 360ms ease;
}

.cover-card__shade {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, transparent 42%, rgb(10 9 8 / 18%) 65%, rgb(10 9 8 / 84%) 100%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 220ms ease;
}

.cover-card__caption {
  position: absolute;
  right: 64px;
  bottom: 23px;
  left: 23px;
  display: grid;
  gap: 6px;
  opacity: 0;
  transform: translateY(5px);
  pointer-events: none;
  transition: opacity 220ms ease, transform 220ms ease;
}

.cover-card__title,
.cover-card__subtitle {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.cover-card__title {
  font-size: clamp(14px, 1.02vw, 19px);
  font-weight: 550;
  letter-spacing: 0.025em;
}

.cover-card__subtitle {
  color: rgb(255 255 255 / 58%);
  font-size: 11px;
  letter-spacing: 0.055em;
}

.cover-card__action {
  position: absolute;
  right: 19px;
  bottom: 22px;
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 1px solid rgb(255 255 255 / 24%);
  border-radius: 50%;
  background: rgb(255 255 255 / 10%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 220ms ease;
}

.cover-card:focus-visible {
  outline: 2px solid #f3e5cf;
  outline-offset: -5px;
}

.cover-card:focus .cover-card__shade,
.cover-card:focus .cover-card__action,
.cover-card:focus .cover-card__caption {
  opacity: 1;
  transform: none;
}

.cover-wall__vignette {
  position: absolute;
  z-index: 1;
  inset: 0;
  background:
    linear-gradient(180deg, rgb(8 8 9 / 81%) 0%, rgb(8 8 9 / 20%) 15%, transparent 34%),
    linear-gradient(90deg, rgb(8 8 9 / 55%) 0%, transparent 18%, transparent 82%, rgb(8 8 9 / 57%) 100%),
    linear-gradient(0deg, rgb(14 12 12 / 96%) 0%, var(--wall-ambient, rgb(83 66 54 / 28%)) 18%, transparent 42%);
  pointer-events: none;
}

.cover-wall.is-paused .cover-wall__track,
.cover-wall.is-card-focus .cover-wall__column.is-focus-column .cover-wall__track,
.cover-wall:not(.is-interacting):focus-within .cover-wall__track {
  animation-play-state: paused;
}

.cover-wall__keyboard-picker {
  position: absolute;
  z-index: 3;
  inset: 0;
  pointer-events: none;
}

.keyboard-cover {
  position: absolute;
  top: 45%;
  left: 50%;
  width: 1px;
  height: 1px;
  overflow: hidden;
  padding: 0;
  border: 0;
  clip-path: inset(50%);
  white-space: nowrap;
  background: #181615;
  color: #fff;
  cursor: pointer;
  -webkit-app-region: no-drag;
}

.keyboard-cover:focus {
  box-sizing: border-box;
  width: min(288px, 70vw, 52vh);
  height: auto;
  overflow: hidden;
  border-radius: 8px;
  outline: 2px solid #f0dfc3;
  outline-offset: 5px;
  clip-path: none;
  white-space: normal;
  box-shadow: 0 18px 60px rgb(0 0 0 / 55%);
  transform: translate(-50%, -50%);
  pointer-events: auto;
}

.keyboard-cover__image {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1;
  object-fit: cover;
}

.keyboard-cover__details {
  display: grid;
  gap: 6px;
  padding: 16px 18px;
  text-align: left;
}

.keyboard-cover__title,
.keyboard-cover__subtitle {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.keyboard-cover__title {
  font-size: 16px;
  font-weight: 550;
}

.keyboard-cover__subtitle,
.keyboard-cover__hint {
  color: rgb(255 255 255 / 58%);
  font-size: 11px;
}

.keyboard-cover__hint {
  margin-top: 6px;
  color: #d1bfa6;
}

.cover-wall__empty {
  position: absolute;
  z-index: 2;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 24px 120px;
  text-align: center;
}

.cover-wall__empty-icon {
  display: grid;
  width: 72px;
  height: 72px;
  margin-bottom: 22px;
  place-items: center;
  border: 1px solid rgb(255 255 255 / 8%);
  border-radius: 24px;
  background: rgb(255 255 255 / 3%);
  color: #b8ac9f;
}

.cover-wall__empty h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 500;
  letter-spacing: 0.05em;
}

.cover-wall__empty p {
  max-width: 340px;
  margin: 12px 0 24px;
  color: rgb(242 236 228 / 46%);
  font-size: 13px;
  line-height: 1.8;
}

.cover-wall__reset {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 11px 17px;
  border: 1px solid rgb(232 219 199 / 22%);
  border-radius: 999px;
  background: rgb(232 219 199 / 7%);
  color: #e4d9ca;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: background-color 180ms ease, border-color 180ms ease;
  -webkit-app-region: no-drag;
}

.cover-wall__reset:focus-visible {
  outline: 2px solid #efdec2;
  outline-offset: 4px;
}

@media (hover: hover) {
  .cover-wall:not(.is-interacting) .cover-wall__column:has(.cover-card:hover) .cover-wall__track {
    animation-play-state: paused;
  }

  .cover-wall:not(.is-interacting) .cover-card:hover .cover-card__image {
    opacity: 1;
    transform: scale(1.025);
  }

  .cover-wall:not(.is-interacting) .cover-card:hover .cover-card__shade,
  .cover-wall:not(.is-interacting) .cover-card:hover .cover-card__caption,
  .cover-wall:not(.is-interacting) .cover-card:hover .cover-card__action {
    opacity: 1;
    transform: none;
  }

  .cover-wall:not(.is-interacting) .cover-card:hover::after {
    border-color: rgb(255 255 255 / 29%);
  }

  .cover-wall:not(.is-interacting) .cover-card.is-selected:hover::after {
    border-color: rgb(244 231 205 / 88%);
  }

  .cover-wall__reset:hover {
    border-color: rgb(232 219 199 / 36%);
    background: rgb(232 219 199 / 12%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cover-wall__track {
    animation-play-state: paused;
  }

  .cover-card::after,
  .cover-card__image,
  .cover-card__shade,
  .cover-card__caption,
  .cover-card__action,
  .cover-wall__reset {
    transition: none;
  }
}

@keyframes cover-wall-flow {
  from { transform: translateY(0); }
  to { transform: translateY(calc(-100% / var(--wall-copy-count, 2))); }
}
</style>
