import type { Cover } from '../types';

const entries = [
  { title: '恰好是你', tags: ['人像', '温柔'], position: '50% 35%' },
  { title: '把晚风留住', tags: ['人像', '清新'], position: '50% 35%' },
  { title: '慢慢喜欢你', tags: ['人像', '心动'], position: '50% 35%' },
  { title: '柔软的时光', tags: ['人像', '温柔'], position: '50% 35%' },
  { title: '今天也晴朗', tags: ['人像', '清新'], position: '50% 35%' },
  { title: '夏日来信', tags: ['人像', '夏日'], position: '50% 35%' },
  { title: '在光里相遇', tags: ['人像', '心动'], position: '50% 35%' },
  { title: '心动的频率', tags: ['人像', '心动'], position: '50% 35%' },
  { title: '一场温柔的梦', tags: ['人像', '夜晚'], position: '50% 30%' },
  { title: '晚风的独白', tags: ['人像', '夜晚'], position: '50% 30%' },
  { title: '好久不见', tags: ['人像', '回忆'], position: '50% 35%' },
  { title: '漫游春日', tags: ['人像', '清新'], position: '50% 35%' },
] as const;

export const covers: readonly Cover[] = entries.map((entry, index) => {
  const id = index + 1;
  return {
    id,
    title: entry.title,
    subtitle: `本地封面 · ${String(id).padStart(2, '0')}`,
    src: `${import.meta.env.BASE_URL}covers/${id}.jpg`,
    objectPosition: entry.position,
    tags: entry.tags,
  };
});

export function shuffleCovers(items: readonly Cover[]): Cover[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other]!, shuffled[index]!];
  }
  return shuffled;
}
