<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import AppIcon from './components/AppIcon.vue';
import CoverWall from './components/CoverWall.vue';
import PlayerBar from './components/PlayerBar.vue';
import TitleBar from './components/TitleBar.vue';
import { useDesktopWindow } from './composables/useDesktopWindow';
import { covers, shuffleCovers } from './data/covers';
import type { Cover, DiscoveryMode, Scene } from './types';
import './styles.css';

const favoriteStorageKey = 'kikyo-wave:favorites';
const validCoverIds = new Set(covers.map((cover) => cover.id));

function readFavorites(): ReadonlySet<number> {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(favoriteStorageKey) ?? '[]');
    if (!Array.isArray(stored)) return new Set();
    return new Set(stored.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && validCoverIds.has(id)));
  } catch {
    return new Set();
  }
}

const query = ref('');
const mode = ref<DiscoveryMode>('default');
const scene = ref<Scene>('dusk');
const motionEnabled = ref(true);
const speed = ref(1);
const activeView = ref<'discover' | 'favorites'>('discover');
const favorites = shallowRef<ReadonlySet<number>>(readFavorites());
// Shuffle once on entry; only an explicit “尝新” click reshuffles this collection.
const shuffledCovers = shallowRef<readonly Cover[]>(shuffleCovers(covers));
const selectedId = ref<number | null>(shuffledCovers.value[0]?.id ?? null);
const volume = ref(65);
const statusMessage = ref('');
let statusTimer: number | undefined;

function showStatus(message: string) {
  if (statusTimer !== undefined) window.clearTimeout(statusTimer);
  statusMessage.value = message;
  statusTimer = window.setTimeout(() => {
    statusMessage.value = '';
    statusTimer = undefined;
  }, 4200);
}

// Own window listeners at the application level, once for the whole interface.
const { isDesktop, isMaximized, isMinimized, minimize, toggleMaximize, close } = useDesktopWindow(showStatus);
const documentHidden = ref(document.hidden);
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = ref(motionPreference.matches);
const viewMotionAllowed = computed(() => !documentHidden.value && !isMinimized.value && !reducedMotion.value);
const paused = computed(() => !motionEnabled.value || !viewMotionAllowed.value);

const orderedCovers = computed(() => {
  if (mode.value !== 'familiar') return shuffledCovers.value;
  return [...covers].sort((first, second) => Number(favorites.value.has(second.id)) - Number(favorites.value.has(first.id)) || first.id - second.id);
});

const visibleCovers = computed<readonly Cover[]>((previous) => {
  const terms = query.value.normalize('NFKC').trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const items = orderedCovers.value.filter((cover) => {
    if (activeView.value === 'favorites' && !favorites.value.has(cover.id)) return false;
    if (!terms.length) return true;
    const text = [cover.title, cover.subtitle, cover.id, String(cover.id).padStart(2, '0'), ...cover.tags].join(' ').toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
  if (previous && previous.length === items.length && items.every((cover, index) => cover === previous[index])) return previous;
  return items;
});

watch(visibleCovers, (items) => {
  if (!items.some((cover) => cover.id === selectedId.value)) selectedId.value = items[0]?.id ?? null;
}, { immediate: true, flush: 'sync' });

const selectedCover = computed(() => visibleCovers.value.find((cover) => cover.id === selectedId.value) ?? null);
const isFavorite = computed(() => selectedCover.value !== null && favorites.value.has(selectedCover.value.id));
const canNavigate = computed(() => visibleCovers.value.length > 0);
const avatar = covers[0];
const emptyTitle = computed(() => query.value.trim() ? '没有找到这张封面' : '把喜欢的留在这里');
const emptyDescription = computed(() => query.value.trim()
  ? '换一个标题、编号或心情标签，或清空搜索重新发现。'
  : '在发现中选一张封面，点亮播放器里的爱心。');

watch(favorites, (value) => {
  try {
    window.localStorage.setItem(favoriteStorageKey, JSON.stringify([...value].sort((first, second) => first - second)));
  } catch {
    showStatus('收藏已更新，本次无法保存到此设备。');
  }
});

function selectCover(cover: Cover) {
  if (visibleCovers.value.some((item) => item.id === cover.id)) selectedId.value = cover.id;
}

function navigateCover(direction: -1 | 1) {
  const items = visibleCovers.value;
  if (!items.length) return;
  const current = items.findIndex((item) => item.id === selectedId.value);
  selectedId.value = items[(Math.max(0, current) + direction + items.length) % items.length]?.id ?? null;
}

function toggleFavorite() {
  const id = selectedCover.value?.id;
  if (id === undefined) return;
  const next = new Set(favorites.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  favorites.value = next;
}

function selectMode(value: DiscoveryMode) {
  mode.value = value;
  activeView.value = 'discover';
  if (value === 'fresh') shuffledCovers.value = shuffleCovers(covers);
}

function cycleScene() {
  const next: Record<Scene, Scene> = { dusk: 'midnight', midnight: 'forest', forest: 'dusk' };
  scene.value = next[scene.value];
}

function resetDiscovery() {
  query.value = '';
  activeView.value = 'discover';
}

function updateVisibility() {
  documentHidden.value = document.hidden;
}

function updateMotionPreference(event: MediaQueryListEvent) {
  reducedMotion.value = event.matches;
}

onMounted(() => {
  document.addEventListener('visibilitychange', updateVisibility);
  motionPreference.addEventListener('change', updateMotionPreference);
});
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', updateVisibility);
  motionPreference.removeEventListener('change', updateMotionPreference);
  if (statusTimer !== undefined) window.clearTimeout(statusTimer);
});
</script>

<template>
  <main class="wave-app" :data-scene="scene">
    <div class="wall-stage">
      <CoverWall
          :covers="visibleCovers"
          :selected-id="selectedId"
          :paused="paused"
          :view-motion-allowed="viewMotionAllowed"
          :speed="speed"
          :empty-title="emptyTitle"
          :empty-description="emptyDescription"
          @select="selectCover"
          @reset="resetDiscovery"
      />
    </div>
    <div class="wall-atmosphere" aria-hidden="true" />

    <TitleBar
        v-model:query="query"
        v-model:motion-enabled="motionEnabled"
        v-model:speed="speed"
        :mode="mode"
        :scene="scene"
        :is-desktop="isDesktop"
        :is-maximized="isMaximized"
        :avatar-src="avatar?.src ?? ''"
        :avatar-position="avatar?.objectPosition ?? 'center'"
        @select-mode="selectMode"
        @select-scene="scene = $event"
        @cycle-scene="cycleScene"
        @open-favorites="activeView = 'favorites'"
        @minimize="minimize"
        @maximize="toggleMaximize"
        @close="close"
    />

    <nav class="view-switcher" aria-label="封面分类">
      <button class="view-button" :class="{ 'is-active': activeView === 'discover' }" :aria-pressed="activeView === 'discover'" aria-label="发现全部封面" title="发现" @click="activeView = 'discover'"><AppIcon name="grid" :size="21" /></button>
      <button class="view-button" :class="{ 'is-active': activeView === 'favorites' }" :aria-pressed="activeView === 'favorites'" :aria-label="`我的收藏，${favorites.size} 张封面`" title="我的收藏" @click="activeView = 'favorites'"><AppIcon name="heart" :size="21" :filled="activeView === 'favorites'" /><span v-if="favorites.size" class="favorite-dot" aria-hidden="true" /></button>
    </nav>

    <PlayerBar
        :cover="selectedCover"
        :favorite="isFavorite"
        :can-navigate="canNavigate"
        :covers="visibleCovers"
        :volume="volume"
        @toggle-favorite="toggleFavorite"
        @previous="navigateCover(-1)"
        @next="navigateCover(1)"
        @select="selectCover"
    />

    <div class="status-announcement" role="status" aria-live="polite" aria-atomic="true"><p v-if="statusMessage">{{ statusMessage }}</p></div>
  </main>
</template>