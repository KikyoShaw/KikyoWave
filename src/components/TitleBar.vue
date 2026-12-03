<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import AppIcon from './AppIcon.vue';
import type { DiscoveryMode, Scene } from '../types';

const props = defineProps<{
  query: string;
  mode: DiscoveryMode;
  scene: Scene;
  motionEnabled: boolean;
  speed: number;
  isDesktop: boolean;
  isMaximized: boolean;
  avatarSrc: string;
  avatarPosition: string;
}>();

const emit = defineEmits<{
  'update:query': [value: string];
  'update:motionEnabled': [value: boolean];
  'update:speed': [value: number];
  'select-mode': [value: DiscoveryMode];
  'select-scene': [value: Scene];
  'cycle-scene': [];
  'open-favorites': [];
  minimize: [];
  maximize: [];
  close: [];
}>();

const modes: { value: DiscoveryMode; label: string; title: string }[] = [
  { value: 'default', label: '默认', title: '浏览本地封面' },
  { value: 'fresh', label: '尝新', title: '重新打乱封面顺序' },
  { value: 'familiar', label: '熟悉', title: '收藏优先，按封面编号浏览' },
];
const scenes: { value: Scene; label: string; description: string }[] = [
  { value: 'dusk', label: '暮色', description: '留一点晚风的温度' },
  { value: 'midnight', label: '深夜', description: '安静地沉入蓝调' },
  { value: 'forest', label: '森系', description: '让目光慢下来' },
];
const nextSceneName = computed(() => ({ dusk: '深夜', midnight: '森系', forest: '暮色' })[props.scene]);
const windowHint = '请在桌面应用中使用窗口控制';
const openPopover = ref<'scene' | 'settings' | null>(null);
const sceneRoot = ref<HTMLElement | null>(null);
const settingsRoot = ref<HTMLElement | null>(null);
const sceneButton = ref<HTMLButtonElement | null>(null);
const settingsButton = ref<HTMLButtonElement | null>(null);

function togglePopover(value: 'scene' | 'settings') {
  openPopover.value = openPopover.value === value ? null : value;
}

function dismissOutside(event: PointerEvent) {
  if (!openPopover.value || !(event.target instanceof Node)) return;
  const root = openPopover.value === 'scene' ? sceneRoot.value : settingsRoot.value;
  if (!root?.contains(event.target)) openPopover.value = null;
}

function dismissOnEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !openPopover.value) return;
  const trigger = openPopover.value === 'scene' ? sceneButton.value : settingsButton.value;
  openPopover.value = null;
  trigger?.focus();
}

function chooseMode(value: DiscoveryMode) {
  openPopover.value = null;
  emit('select-mode', value);
}

function chooseScene(value: Scene) {
  emit('select-scene', value);
  openPopover.value = null;
  sceneButton.value?.focus();
}

function updateQuery(event: Event) {
  emit('update:query', (event.target as HTMLInputElement).value);
}

function updateSpeed(event: Event) {
  emit('update:speed', Number((event.target as HTMLInputElement).value));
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
  <header class="title-bar" data-tauri-drag-region>
    <div class="brand-and-search" data-tauri-drag-region>
      <div class="wordmark" aria-label="KIKYO WAVE" data-tauri-drag-region>
        <span data-tauri-drag-region>KIKYO</span>
        <span data-tauri-drag-region>WAVE</span>
      </div>
      <div class="search-field" role="search">
        <AppIcon name="search" :size="18" />
        <input
          :value="query"
          aria-label="搜索封面标题、编号或标签"
          placeholder="搜索你喜欢的封面"
          type="search"
          autocomplete="off"
          spellcheck="false"
          @input="updateQuery"
          @keydown.esc="emit('update:query', '')"
        />
        <button
          v-if="query"
          class="clear-search icon-button"
          aria-label="清空搜索"
          title="清空搜索"
          @click="emit('update:query', '')"
        ><AppIcon name="x" :size="14" /></button>
      </div>
    </div>

    <nav class="discovery-nav" aria-label="封面浏览方式">
      <button
          v-for="item in modes"
          :key="item.value"
          class="mode-button"
          :class="{ 'is-active': mode === item.value }"
          :aria-pressed="mode === item.value"
          :title="item.title"
          @click="chooseMode(item.value)"
      >{{ item.label }}</button>
      <div ref="sceneRoot" class="scene-picker">
        <button
            ref="sceneButton"
            class="mode-button scene-button"
            :class="{ 'is-open': openPopover === 'scene' }"
            aria-haspopup="dialog"
            aria-controls="scene-popover"
            :aria-expanded="openPopover === 'scene'"
            title="选择封面墙氛围"
            @click="togglePopover('scene')"
        >场景 <AppIcon name="chevron-down" :size="12" /></button>
        <div v-if="openPopover === 'scene'" id="scene-popover" class="popover scene-popover" role="dialog" aria-label="选择场景">
          <p class="popover-eyebrow">此刻的氛围</p>
          <button
              v-for="item in scenes"
              :key="item.value"
              class="scene-option"
              :aria-pressed="scene === item.value"
              @click="chooseScene(item.value)"
          >
            <span class="scene-swatch" :class="`swatch-${item.value}`" aria-hidden="true" />
            <span class="scene-copy"><strong>{{ item.label }}</strong><small>{{ item.description }}</small></span>
            <AppIcon v-if="scene === item.value" name="check" :size="16" />
          </button>
        </div>
      </div>
    </nav>

    <div class="title-actions" data-tauri-drag-region>
      <button class="avatar-button" aria-label="查看我的收藏" title="我的收藏" @click="emit('open-favorites')">
        <img :src="avatarSrc" :style="{ objectPosition: avatarPosition }" alt="" draggable="false" />
      </button>
      <button
          class="icon-button atmosphere-button"
          :aria-label="`切换到${nextSceneName}氛围`"
          :title="`切换到${nextSceneName}氛围`"
          @click="emit('cycle-scene')"
      ><AppIcon :name="scene === 'midnight' ? 'moon' : 'sun'" :size="19" /></button>
      <div ref="settingsRoot" class="settings-picker">
        <button
            ref="settingsButton"
            class="icon-button"
            aria-label="封面墙设置"
            aria-haspopup="dialog"
            aria-controls="settings-popover"
            :aria-expanded="openPopover === 'settings'"
            title="封面墙设置"
            @click="togglePopover('settings')"
        ><AppIcon name="sliders" :size="19" /></button>
        <div v-if="openPopover === 'settings'" id="settings-popover" class="popover settings-popover" role="dialog" aria-label="封面墙设置">
          <p class="popover-eyebrow">按照你的节奏</p>
          <div class="setting-row">
            <span><strong>封面流动</strong><small>让喜欢的画面慢慢经过</small></span>
            <button
                class="motion-switch"
                :class="{ 'is-on': motionEnabled }"
                role="switch"
                :aria-checked="motionEnabled"
                aria-label="封面流动"
                :title="motionEnabled ? '暂停封面墙动效' : '开启封面墙动效'"
                @click="emit('update:motionEnabled', !motionEnabled)"
            ><span /></button>
          </div>
          <label class="speed-control">
            <span>流动速度 <output>{{ speed.toFixed(2).replace(/0$/, '').replace(/\.$/, '') }}×</output></span>
            <input :value="speed" type="range" min="0.5" max="1.5" step="0.25" :disabled="!motionEnabled" aria-label="封面流动速度" @input="updateSpeed" />
          </label>
          <p class="setting-note">窗口隐藏或系统减少动态效果时，流动会自动暂停。</p>
        </div>
      </div>
      <span class="window-divider" aria-hidden="true" />
      <div class="window-controls" role="group" aria-label="窗口控制">
        <button class="icon-button window-button" :disabled="!isDesktop" aria-label="最小化窗口" :title="isDesktop ? '最小化' : windowHint" @click="emit('minimize')"><AppIcon name="minus" :size="17" /></button>
        <button class="icon-button window-button" :disabled="!isDesktop" :aria-label="isMaximized ? '还原窗口' : '最大化窗口'" :title="isDesktop ? (isMaximized ? '还原' : '最大化') : windowHint" @click="emit('maximize')"><AppIcon :name="isMaximized ? 'restore' : 'maximize'" :size="15" /></button>
        <button class="icon-button window-button close-button" :disabled="!isDesktop" aria-label="关闭窗口" :title="isDesktop ? '关闭' : windowHint" @click="emit('close')"><AppIcon name="x" :size="19" /></button>
      </div>
    </div>
  </header>
</template>

<style scoped>
.title-bar {
  position: absolute;
  z-index: 30;
  inset: 0 0 auto;
  height: var(--wave-header-height);
  padding: 0 clamp(24px, 2.4vw, 50px);
  display: grid;
  grid-template-columns: minmax(300px, 1fr) auto minmax(260px, 1fr);
  align-items: center;
  gap: 24px;
  background: linear-gradient(180deg, #08080b 0%, rgba(8, 8, 11, .98) 62%, rgba(8, 8, 11, .85) 84%, transparent 100%);
}
.brand-and-search, .title-actions { display: flex; align-items: center; }
.brand-and-search { gap: clamp(20px, 2.1vw, 44px); min-width: 0; }
.wordmark {
  flex: none;
  display: flex;
  flex-direction: column;
  color: transparent;
  background: linear-gradient(180deg, #eeeeef 0%, #aeb0b4 35%, #f0f0f1 46%, #929499 54%, #d9dade 86%);
  background-clip: text;
  -webkit-background-clip: text;
  font-family: Arial, sans-serif;
  font-size: 27px;
  font-style: italic;
  font-weight: 900;
  line-height: .8;
  letter-spacing: -1.8px;
  transform: skew(-5deg);
  text-shadow: 0 1px 0 rgba(255, 255, 255, .3);
  user-select: none;
}
.wordmark span:first-child { margin-bottom: 7px; letter-spacing: -1.3px; }
.search-field {
  display: flex;
  align-items: center;
  gap: 10px;
  width: clamp(170px, 13vw, 268px);
  height: 40px;
  padding: 0 13px;
  border: 1px solid rgba(255, 255, 255, .06);
  border-radius: 22px;
  color: #85858b;
  background: rgba(255, 255, 255, .055);
}
.search-field:focus-within { border-color: #7c7a7a; background: rgba(255, 255, 255, .08); }
.search-field > svg { flex: none; }
.search-field input { width: 100%; min-width: 0; padding: 0; border: 0; outline: 0; color: #eceaec; background: transparent; font-size: 12px; }
.search-field input::placeholder { color: #818087; }
.search-field input::-webkit-search-cancel-button { appearance: none; }
.clear-search { flex: none; width: 20px; height: 24px; }
.discovery-nav {
  display: flex;
  align-items: center;
  padding: 5px;
  border: 1px solid rgba(255, 255, 255, .065);
  border-radius: 30px;
  background: #1c1c20;
}
.mode-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 76px;
  height: 35px;
  border-radius: 22px;
  color: #a3a1a7;
  font-size: 13px;
  letter-spacing: 1px;
  transition: color .18s, background .18s;
}
.mode-button:hover, .mode-button.is-open { color: #f4f2f2; background: rgba(255, 255, 255, .06); }
.mode-button.is-active { color: #171719; background: #eeeded; box-shadow: 0 2px 8px #0003; font-weight: 600; }
.scene-button { min-width: 84px; }
.scene-picker, .settings-picker { position: relative; }
.title-actions { justify-content: flex-end; gap: 14px; }
.avatar-button { width: 32px; height: 32px; padding: 2px; flex: none; border: 1px solid rgba(255, 255, 255, .28); border-radius: 50%; background: #343138; }
.avatar-button img { width: 100%; height: 100%; object-fit: cover; border-radius: inherit; }
.title-actions > .icon-button, .settings-picker > .icon-button { width: 28px; height: 32px; }
.window-divider { width: 1px; height: 17px; margin: 0 2px; background: rgba(255, 255, 255, .12); }
.window-controls { display: flex; align-items: center; gap: 4px; }
.window-button { width: 29px; height: 30px; border-radius: 7px; }
.close-button:hover:not(:disabled) { color: #fff; background: #a33f4d; }
.window-button:disabled { opacity: .35; }
.popover {
  position: absolute;
  top: calc(100% + 17px);
  padding: 16px;
  border: 1px solid rgba(255, 255, 255, .12);
  border-radius: 18px;
  color: #e6e3e6;
  background: rgba(28, 27, 31, .97);
  box-shadow: 0 16px 60px #0009;
  backdrop-filter: blur(28px);
}
.popover-eyebrow { margin: 0 0 13px; color: #939097; font-size: 11px; letter-spacing: 1.5px; }
.scene-popover { left: 50%; width: 240px; transform: translateX(-50%); }
.scene-option { display: flex; align-items: center; gap: 11px; width: 100%; padding: 10px 7px; border-radius: 10px; text-align: left; }
.scene-option:hover { background: #ffffff09; }
.scene-copy { flex: 1; }
.scene-copy strong, .setting-row strong { display: block; font-size: 13px; font-weight: 500; }
.scene-copy small, .setting-row small { display: block; margin-top: 5px; color: #939098; font-size: 10px; }
.scene-swatch { width: 30px; height: 34px; flex: none; border: 1px solid #ffffff15; border-radius: 9px; }
.swatch-dusk { background: linear-gradient(150deg, #242027, #9b7765); }
.swatch-midnight { background: linear-gradient(150deg, #13151d, #3b4d71); }
.swatch-forest { background: linear-gradient(150deg, #18221f, #687d61); }
.settings-popover { right: -12px; width: 276px; }
.setting-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.motion-switch { width: 35px; height: 20px; padding: 3px; flex: none; border-radius: 20px; background: #515056; transition: background .18s; }
.motion-switch > span { display: block; width: 14px; height: 14px; border-radius: 50%; background: #aaa7ae; transition: transform .18s, background .18s; }
.motion-switch.is-on { background: #d6d2d2; }
.motion-switch.is-on > span { transform: translateX(15px); background: #323034; }
.speed-control { display: block; margin-top: 24px; }
.speed-control > span { display: flex; justify-content: space-between; font-size: 12px; color: #c1bdc4; }
.speed-control output { color: #8f8a95; font-variant-numeric: tabular-nums; }
.speed-control input { width: 100%; height: 3px; margin: 17px 0 10px; accent-color: #dbd6d6; cursor: pointer; }
.speed-control input:disabled { opacity: .3; cursor: not-allowed; }
.setting-note { margin: 13px 0 0; font-size: 10px; line-height: 1.8; color: #88838d; }
@media (min-width: 1700px) {
  .mode-button { min-width: 88px; height: 38px; }
  .scene-button { min-width: 96px; }
  .title-actions { gap: 19px; }
  .wordmark { font-size: 31px; }
}
@media (max-width: 1240px) {
  .title-bar { grid-template-columns: 1fr auto; grid-template-rows: 66px 60px; gap: 0 20px; align-content: start; }
  .brand-and-search { grid-column: 1; grid-row: 1; }
  .title-actions { grid-column: 2; grid-row: 1; }
  .discovery-nav { grid-column: 1 / -1; grid-row: 2; justify-self: center; align-self: start; }
  .wordmark { font-size: 24px; }
  .search-field { width: 220px; height: 36px; }
  .title-actions { gap: 12px; }
}
@media (max-width: 760px) {
  .title-bar { padding-inline: 20px; }
  .search-field { width: 172px; }
  .brand-and-search { gap: 16px; }
  .title-actions { gap: 7px; }
  .window-divider, .atmosphere-button { display: none; }
}
</style>