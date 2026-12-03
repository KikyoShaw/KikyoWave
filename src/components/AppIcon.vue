<script setup lang="ts">
withDefaults(defineProps<{
  name: string;
  size?: number;
  strokeWidth?: number;
  filled?: boolean;
}>(), {
  size: 22,
  strokeWidth: 1.7,
  filled: false,
});

const paths: Record<string, readonly string[]> = {
  search: ['M21 21l-4.4-4.4', 'M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0'],
  grid: ['M4 3h5v7H4zM15 3h5v5h-5zM4 15h5v6H4zM15 13h5v8h-5z'],
  user: ['M20 21v-2a8 8 0 0 0-16 0v2', 'M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
  settings: ['M8 3h8l5 9-5 9H8l-5-9z', 'M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0'],
  moon: ['M20.7 13A9 9 0 0 1 11 3.3 9 9 0 1 0 20.7 13Z'],
  sun: ['M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4', 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'],
  'chevron-down': ['m7 10 5 5 5-5'],
  'chevron-left': ['m15 5-7 7 7 7'],
  'chevron-right': ['m9 5 7 7-7 7'],
  x: ['m6 6 12 12M6 18 18 6'],
  minus: ['M5 12h14'],
  maximize: ['M14 3h7v7M3 14v7h7M21 3l-7 7M3 21l7-7'],
  restore: ['M8 3h13v13M3 8h13v13H3z'],
  heart: ['M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z'],
  'skip-back': ['M5 4v16M20 4 8 12l12 8z'],
  'skip-forward': ['M19 4v16M4 4l12 8-12 8z'],
  play: ['m8 4 13 8-13 8z'],
  pause: ['M7 4v16M17 4v16'],
  repeat: ['m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3'],
  volume: ['m11 4-6 5H2v6h3l6 5z', 'M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14'],
  'volume-x': ['m11 4-6 5H2v6h3l6 5zM17 9l5 6M17 15l5-6'],
  sliders: ['M5 3v6M5 15v6M12 3v10M12 19v2M19 3v2M19 11v10', 'M2 9h6v6H2zM9 13h6v6H9zM16 5h6v6h-6z'],
  plus: ['M12 4v16M4 12h16'],
  list: ['M5 5h14M5 12h14M5 19h10'],
  check: ['m4 12 5 5L20 6'],
  shuffle: ['m18 2 4 4-4 4M18 14l4 4-4 4M2 6h3c5 0 9 12 14 12h3M2 18h3c2.3 0 4.3-2.6 6.2-5.5M14 7.5C15.7 6.5 17 6 19 6h3'],
  'arrow-left': ['M19 12H5m7-7-7 7 7 7'],
  'arrow-right': ['M5 12h14m-7-7 7 7-7 7'],
  music: ['M9 18V5l12-2v13', 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0'],
  sparkles: ['m12 3 2.7 6.3L21 12l-6.3 2.7L12 21l-2.7-6.3L3 12l6.3-2.7zM21 2v4M19 4h4'],
  monitor: ['M3 4h18v13H3zM12 17v4M8 21h8'],
  'arrow-up-right': ['M7 17 17 7M7 7h10v10'],
  image: ['M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5', 'M17 7h.01'],
};
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    :fill="filled ? 'currentColor' : 'none'"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path v-for="(path, index) in paths[name] ?? paths.music" :key="index" :d="path" />
  </svg>
</template>
