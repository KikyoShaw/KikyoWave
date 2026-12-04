<script setup lang="ts">
import type { Cover } from '../types';
import AppIcon from './AppIcon.vue';

defineProps<{
  covers: readonly Cover[];
  selectedId: number | null;
  focusedId: number | null;
}>();

const emit = defineEmits<{
  select: [cover: Cover, event: MouseEvent];
}>();
</script>

<template>
  <div class="cover-wall__group">
    <button
      v-for="(cover, index) in covers"
      :key="`${index}-${cover.id}`"
      type="button"
      class="cover-card"
      :class="{ 'is-selected': cover.id === selectedId, 'is-focus-card': cover.id === focusedId }"
      tabindex="-1"
      :aria-label="`选择封面：${cover.title}`"
      @click="emit('select', cover, $event)"
    >
      <img
        class="cover-card__image"
        :src="cover.src"
        :style="{ objectPosition: cover.objectPosition }"
        width="280"
        height="280"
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
</template>

<style scoped>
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
  flex: 0 0 var(--wall-card-size);
  width: 100%;
  height: var(--wall-card-size);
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

.cover-card.is-focus-card {
  flex-basis: calc(var(--wall-card-size) * var(--wall-focus-scale));
  height: calc(var(--wall-card-size) * var(--wall-focus-scale));
}

.cover-wall.is-dragging .cover-card {
  cursor: grabbing;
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
.cover-card:focus .cover-card__caption,
.cover-wall.is-card-focus .cover-card.is-focus-card .cover-card__shade,
.cover-wall.is-card-focus .cover-card.is-focus-card .cover-card__caption {
  opacity: 1;
  transform: none;
}

@media (hover: hover) {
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
}

@media (prefers-reduced-motion: reduce) {
  .cover-card::after,
  .cover-card__image,
  .cover-card__shade,
  .cover-card__caption,
  .cover-card__action {
    transition: none;
  }
}
</style>
