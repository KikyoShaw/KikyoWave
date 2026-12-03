<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from './AppIcon.vue';
import type { Cover } from '../types';

defineProps<{
  cover: Cover | null;
  favorite: boolean;
  canNavigate: boolean;
  covers: readonly Cover[];
  volume: number;
}>();
const emit = defineEmits<{
  'toggle-favorite': [];
  previous: [];
  next: [];
  select: [cover: Cover];
}>();

const listOpen = ref(false);
const listRoot = ref<HTMLElement | null>(null);
const listButton = ref<HTMLButtonElement | null>(null);
const audioHint = '当前仅有本地封面，尚未提供音源';

function dismissOutside(event: PointerEvent) {
  if (event.target instanceof Node && !listRoot.value?.contains(event.target)) listOpen.value = false;
}

function dismissOnEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !listOpen.value) return;
  listOpen.value = false;
  listButton.value?.focus();
}

function selectCover(cover: Cover) {
  emit('select', cover);
  listOpen.value = false;
  listButton.value?.focus();
}

onMounted(() => {
  document.addEventListener('pointerdown', dismissOutside);
  document.addEventListener('keydown', dismissOnEscape);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', dismissOutside);
  document.removeEventListener('keydown', dismissOnEscape);
});
</script>

<template>
  <section class="player-bar" aria-label="封面预览与播放控制">
    <div class="player-main">
      <div class="now-viewing">
        <div class="player-artwork">
          <img v-if="cover" :src="cover.src" :style="{ objectPosition: cover.objectPosition }" alt="" draggable="false" />
          <AppIcon v-else name="image" :size="26" />
        </div>
        <div class="cover-description" aria-live="polite" aria-atomic="true">
          <p class="cover-title">{{ cover?.title ?? '还没有找到喜欢的封面' }}</p>
          <p class="cover-subtitle">{{ cover?.subtitle ?? '换个关键词，继续发现' }}</p>
        </div>
        <button
            class="icon-button favorite-button"
            :class="{ 'is-favorite': favorite }"
            :disabled="!cover"
            :aria-label="favorite ? '取消收藏当前封面' : '收藏当前封面'"
            :aria-pressed="favorite"
            :title="cover ? (favorite ? '取消收藏' : '收藏这张封面') : '请先选择一张封面'"
            @click="emit('toggle-favorite')"
        ><AppIcon name="heart" :size="21" :filled="favorite" :stroke-width="1.6" /></button>
      </div>

      <div class="transport-controls" role="group" aria-label="切换封面">
        <button class="icon-button skip-button" :disabled="!canNavigate" aria-label="上一张封面" :title="canNavigate ? '上一张封面' : '当前没有可浏览的封面'" @click="emit('previous')"><AppIcon name="skip-back" :size="21" :stroke-width="1.5" /></button>
        <button class="play-button" disabled :title="audioHint" :aria-label="`播放不可用：${audioHint}`"><AppIcon name="play" :size="24" :stroke-width="1.6" filled /></button>
        <button class="icon-button skip-button" :disabled="!canNavigate" aria-label="下一张封面" :title="canNavigate ? '下一张封面' : '当前没有可浏览的封面'" @click="emit('next')"><AppIcon name="skip-forward" :size="21" :stroke-width="1.5" /></button>
      </div>

      <div class="player-tools">
        <div class="volume-control" :title="audioHint">
          <AppIcon :name="volume === 0 ? 'volume-x' : 'volume'" :size="19" />
          <input :value="volume" type="range" min="0" max="100" disabled aria-label="音量不可用：尚未提供音源" :title="audioHint" />
        </div>
        <span class="tools-divider" aria-hidden="true" />
        <div ref="listRoot" class="cover-list-root">
          <button
              ref="listButton"
              class="icon-button list-button"
              :class="{ 'is-open': listOpen }"
              aria-label="查看当前封面列表"
              aria-haspopup="dialog"
              aria-controls="cover-list-popover"
              :aria-expanded="listOpen"
              title="当前封面列表"
              @click="listOpen = !listOpen"
          ><AppIcon name="list" :size="23" /><span class="list-count">{{ covers.length }}</span></button>
          <div v-if="listOpen" id="cover-list-popover" class="cover-list-popover" role="dialog" aria-label="当前封面列表">
            <div class="list-heading"><span>封面列表</span><small>{{ covers.length }} 张 · 当前浏览</small></div>
            <div v-if="covers.length" class="list-items">
              <button v-for="item in covers" :key="item.id" class="cover-list-item" :class="{ 'is-selected': cover?.id === item.id }" :aria-pressed="cover?.id === item.id" @click="selectCover(item)">
                <img :src="item.src" :style="{ objectPosition: item.objectPosition }" alt="" loading="lazy" draggable="false" />
                <span class="list-item-copy"><strong>{{ item.title }}</strong><small>{{ item.subtitle }}</small></span>
                <AppIcon v-if="cover?.id === item.id" name="check" :size="17" />
              </button>
            </div>
            <p v-else class="list-empty">暂时没有封面，试试清空搜索或回到发现。</p>
          </div>
        </div>
      </div>
    </div>

    <div class="player-timeline" :title="audioHint">
      <span class="source-label">封面预览</span>
      <input type="range" min="0" max="100" :value="0" disabled aria-label="播放进度不可用：尚未提供音源" :title="audioHint" />
      <span class="audio-status">暂无音源</span>
    </div>
  </section>
</template>

<style scoped>
.player-bar {
  position: absolute;
  z-index: 20;
  left: 50%;
  bottom: clamp(20px, 2.6vh, 38px);
  width: min(70%, 1480px);
  padding: 15px 25px 13px;
  transform: translateX(-50%);
  border: 1px solid rgba(255, 255, 255, .105);
  border-radius: 21px;
  background: linear-gradient(120deg, rgba(41, 40, 44, .66), rgba(27, 26, 30, .72) 52%, rgba(39, 38, 40, .62));
  box-shadow: 0 20px 65px rgba(0, 0, 0, .28), inset 0 1px 0 #ffffff05;
  backdrop-filter: blur(34px) saturate(.8);
}
.player-main { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 20px; }
.now-viewing { display: flex; align-items: center; min-width: 0; gap: 15px; }
.player-artwork { display: flex; align-items: center; justify-content: center; width: 60px; height: 60px; flex: none; overflow: hidden; border-radius: 10px; color: #84818a; background: #ffffff08; }
.player-artwork img { width: 100%; height: 100%; object-fit: cover; }
.cover-description { min-width: 0; }
.cover-title, .cover-subtitle { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.cover-title { margin: 0; color: #eeebeb; font-size: 14px; line-height: 1.6; font-weight: 500; letter-spacing: .3px; }
.cover-subtitle { margin: 5px 0 0; color: #99949b; font-size: 11px; line-height: 1.4; }
.favorite-button { width: 30px; height: 34px; margin-left: 6px; flex: none; }
.favorite-button.is-favorite { color: #e6b4b9; }
.transport-controls { display: flex; align-items: center; justify-content: center; gap: 28px; }
.skip-button { width: 30px; height: 34px; }
.play-button { display: flex; align-items: center; justify-content: center; width: 48px; height: 48px; padding-left: 3px; border-radius: 50%; color: #242326; background: #e7e4e5; }
.play-button:disabled { opacity: .58; cursor: not-allowed; }
.player-tools { display: flex; align-items: center; justify-content: flex-end; gap: 24px; min-width: 0; }
.volume-control { display: flex; align-items: center; gap: 13px; color: #938f98; }
.volume-control input { width: 76px; height: 3px; margin: 0; accent-color: #aaa4ae; opacity: .48; cursor: not-allowed; }
.tools-divider { height: 20px; width: 1px; background: #ffffff14; }
.cover-list-root { position: relative; }
.list-button { display: flex; align-items: center; gap: 8px; min-width: 45px; height: 34px; }
.list-button.is-open { color: #f6f2f4; }
.list-count { color: #a59fa8; font-size: 10px; font-variant-numeric: tabular-nums; }
.player-timeline { display: flex; align-items: center; gap: 13px; padding-top: 12px; }
.source-label, .audio-status { flex: none; font-size: 9px; letter-spacing: 1px; }
.source-label { color: #99929a; }
.audio-status { color: #847d87; }
.player-timeline input { appearance: none; display: block; width: 100%; height: 2px; min-width: 0; margin: 0; border-radius: 2px; background: #ffffff1b; cursor: not-allowed; }
.player-timeline input::-webkit-slider-thumb { appearance: none; width: 0; height: 0; }
.player-timeline input::-moz-range-thumb { width: 0; height: 0; border: 0; }
.cover-list-popover { position: absolute; right: -8px; bottom: calc(100% + 42px); width: 332px; overflow: hidden; border: 1px solid #ffffff1a; border-radius: 18px; color: #e6e0e5; background: rgba(30, 28, 33, .98); box-shadow: 0 -12px 60px #0005; backdrop-filter: blur(30px); }
.list-heading { display: flex; align-items: center; justify-content: space-between; padding: 19px 19px 14px; font-size: 13px; }
.list-heading small { color: #88828e; font-size: 10px; }
.list-items { max-height: min(46vh, 420px); overflow-y: auto; overscroll-behavior: contain; padding: 0 9px 10px; scrollbar-width: thin; scrollbar-color: #57515b transparent; }
.cover-list-item { display: flex; align-items: center; gap: 12px; width: 100%; padding: 8px 10px; border-radius: 10px; text-align: left; }
.cover-list-item:hover { background: #ffffff07; }
.cover-list-item.is-selected { background: #ffffff0c; }
.cover-list-item > img { width: 39px; height: 43px; flex: none; border-radius: 6px; object-fit: cover; }
.list-item-copy { flex: 1; min-width: 0; }
.list-item-copy strong, .list-item-copy small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.list-item-copy strong { font-size: 12px; font-weight: 500; }
.list-item-copy small { margin-top: 5px; color: #8f8895; font-size: 10px; }
.list-empty { margin: 0; padding: 8px 19px 23px; color: #99919f; font-size: 12px; line-height: 1.8; }
@media (min-width: 1700px) {
  .player-bar { padding: 18px 30px 15px; }
  .player-artwork { width: 66px; height: 66px; }
  .cover-title { font-size: 16px; }
  .cover-subtitle { font-size: 12px; }
  .transport-controls { gap: 34px; }
  .play-button { width: 52px; height: 52px; }
  .player-tools { gap: 30px; }
  .volume-control input { width: 100px; }
}
@media (max-width: 1240px) {
  .player-bar { width: calc(100% - 150px); padding-inline: 20px; }
  .player-main { gap: 16px; }
  .now-viewing { gap: 12px; }
  .player-artwork { width: 53px; height: 53px; }
  .favorite-button { margin-left: 0; }
  .player-tools { gap: 18px; }
  .transport-controls { gap: 23px; }
  .volume-control { gap: 10px; }
  .volume-control input { width: 56px; }
}
@media (max-width: 960px) {
  .player-bar { width: calc(100% - 112px); }
  .player-main { grid-template-columns: minmax(0, 1fr) auto auto; gap: 24px; }
  .player-tools { gap: 16px; }
  .volume-control input, .tools-divider { display: none; }
  .transport-controls { gap: 18px; }
  .cover-title { font-size: 13px; }
}
@media (max-width: 760px) {
  .player-bar { width: calc(100% - 48px); padding: 13px 16px; border-radius: 17px; }
  .player-main { gap: 16px; }
  .volume-control { display: none; }
  .cover-subtitle { font-size: 10px; }
  .player-artwork { width: 46px; height: 48px; }
  .now-viewing { gap: 10px; }
  .transport-controls { gap: 10px; }
  .play-button { width: 42px; height: 42px; }
  .favorite-button { width: 23px; }
  .cover-list-popover { right: -4px; width: 300px; }
}
</style>