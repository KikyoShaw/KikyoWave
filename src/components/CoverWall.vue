<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, type CSSProperties } from 'vue';
import type { Cover } from '../types';
import AppIcon from './AppIcon.vue';

const props = withDefaults(defineProps<{
  covers: readonly Cover[];
  selectedId: number | null;
  paused: boolean;
  speed: number;
  emptyTitle?: string;
  emptyDescription?: string;
}>(), {
  emptyTitle: '还没有找到这份心动',
  emptyDescription: '换个关键词，或回到全部封面继续漫游。',
});

const emit = defineEmits<{
  select: [cover: Cover];
  reset: [];
}>();

const wall = ref<HTMLElement | null>(null);
const dimensions = ref({ width: 1600, height: 900 });
let resizeObserver: ResizeObserver | undefined;

const layout = computed(() => {
  const { width, height } = dimensions.value;
  const columnCount = width >= 2300 ? 7 : width >= 1200 ? 6 : 5;
  const gap = Math.min(44, Math.max(18, Math.round(width * 0.022)));
  // The extra canvas covers the edges exposed by the gentle perspective and rotation.
  const horizontalOverscan = Math.ceil(Math.max(68, width * 0.05, height * 0.055));
  const cardSize = Math.ceil((width + horizontalOverscan * 2 - gap * (columnCount - 1)) / columnCount);
  const pitch = cardSize + gap;
  const verticalOverscan = Math.ceil(Math.max(pitch, width * 0.055));
  const rowCount = Math.max(3, Math.ceil((height + verticalOverscan * 2) / pitch) + 1);

  return {
    columnCount,
    cardSize,
    gap,
    verticalOverscan,
    rowCount,
    pitch,
    planeWidth: cardSize * columnCount + gap * (columnCount - 1),
  };
});

const wallStyle = computed<CSSProperties>(() => ({
  '--wall-card-size': `${layout.value.cardSize}px`,
  '--wall-gap': `${layout.value.gap}px`,
  '--wall-overscan-y': `${layout.value.verticalOverscan}px`,
  '--wall-plane-width': `${layout.value.planeWidth}px`,
}));

const phases = [0.12, 0.66, 0.32, 0.84, 0.49, 0.06, 0.72] as const;

const columns = computed(() => {
  const source = props.covers;
  if (source.length === 0) return [];

  const { columnCount, rowCount, pitch } = layout.value;
  return Array.from({ length: columnCount }, (_, columnIndex) => {
    const offset = Math.floor(columnIndex * source.length / columnCount);
    const duration = (rowCount * pitch / 19) * (1 + (columnIndex % 3) * 0.065);

    return {
      id: columnIndex,
      style: {
        '--column-duration': `${duration.toFixed(3)}s`,
        '--column-delay': `${(-duration * phases[columnIndex]!).toFixed(3)}s`,
      } as CSSProperties,
      covers: Array.from({ length: rowCount }, (_, rowIndex) => source[(rowIndex + offset) % source.length]!),
    };
  });
});

function updateDimensions(width: number, height: number) {
  const roundedWidth = Math.round(width);
  const roundedHeight = Math.round(height);
  if (roundedWidth <= 0 || roundedHeight <= 0) return;
  if (dimensions.value.width === roundedWidth && dimensions.value.height === roundedHeight) return;
  dimensions.value = { width: roundedWidth, height: roundedHeight };
}

function applyPlaybackRate() {
  const speed = Number.isFinite(props.speed) ? Math.min(3, Math.max(0.2, props.speed)) : 1;
  for (const track of wall.value?.querySelectorAll<HTMLElement>('.cover-wall__track') ?? []) {
    for (const animation of track.getAnimations()) animation.updatePlaybackRate(speed);
  }
}

watch([columns, () => props.speed], applyPlaybackRate, { flush: 'post' });

function keepPointerFocus(event: PointerEvent) {
  // Pointer copies stay clickable without taking focus from the single keyboard picker.
  event.preventDefault();
}

onMounted(() => {
  const element = wall.value;
  if (!element) return;

  updateDimensions(element.clientWidth, element.clientHeight);
  resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    if (entry) updateDimensions(entry.contentRect.width, entry.contentRect.height);
  });
  resizeObserver.observe(element);
  applyPlaybackRate();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});
</script>

<template>
  <section
    ref="wall"
    class="cover-wall"
    :class="{ 'is-paused': paused, 'is-empty': covers.length === 0 }"
    :style="wallStyle"
    aria-label="封面漫游"
  >
    <!-- Both visual groups are pointer targets; assistive technology gets one choice per cover below. -->
    <div v-if="covers.length" class="cover-wall__plane" aria-hidden="true">
      <div v-for="column in columns" :key="column.id" class="cover-wall__column" :style="column.style">
        <div class="cover-wall__track">
          <div v-for="copy in 2" :key="copy" class="cover-wall__group">
            <button
              v-for="(cover, index) in column.covers"
              :key="`${index}-${cover.id}`"
              type="button"
              class="cover-card"
              :class="{ 'is-selected': cover.id === selectedId }"
              tabindex="-1"
              :aria-label="`选择封面：${cover.title}`"
              @pointerdown="keepPointerFocus"
              @click="emit('select', cover)"
            >
              <img
                class="cover-card__image"
                :src="cover.src"
                :style="{ objectPosition: cover.objectPosition }"
                :width="layout.cardSize"
                :height="layout.cardSize"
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
        @click="emit('select', cover)"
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

.cover-wall__plane {
  position: absolute;
  top: calc(var(--wall-overscan-y) * -1);
  left: 50%;
  display: flex;
  gap: var(--wall-gap);
  width: var(--wall-plane-width);
  height: calc(100% + var(--wall-overscan-y) * 2);
  transform: translateX(-50%) perspective(2400px) rotateX(2deg) rotateY(-2deg) rotateZ(-2.5deg) scale(1.035);
  transform-origin: center;
}

.cover-wall__column {
  flex: 0 0 var(--wall-card-size);
  width: var(--wall-card-size);
  min-width: 0;
}

.cover-wall__track {
  width: 100%;
  animation-name: cover-wall-flow;
  animation-duration: var(--column-duration);
  animation-delay: var(--column-delay);
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}

.cover-wall__group {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: var(--wall-gap);
  padding-bottom: var(--wall-gap);
}

.cover-card {
  position: relative;
  box-sizing: border-box;
  display: block;
  flex: 0 0 var(--wall-card-size);
  width: var(--wall-card-size);
  height: var(--wall-card-size);
  overflow: hidden;
  padding: 0;
  border: 0;
  border-radius: clamp(16px, 1.05vw, 22px);
  background: #211e1d;
  color: #fff;
  text-align: left;
  cursor: pointer;
  user-select: none;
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
.cover-wall:focus-within .cover-wall__track {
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
  border-radius: 18px;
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
  .cover-wall__column:hover .cover-wall__track {
    animation-play-state: paused;
  }

  .cover-card:hover .cover-card__image {
    opacity: 1;
    transform: scale(1.025);
  }

  .cover-card:hover .cover-card__shade,
  .cover-card:hover .cover-card__caption,
  .cover-card:hover .cover-card__action {
    opacity: 1;
    transform: none;
  }

  .cover-card:hover::after {
    border-color: rgb(255 255 255 / 29%);
  }

  .cover-card.is-selected:hover::after {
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
  to { transform: translateY(-50%); }
}
</style>
