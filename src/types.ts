export type DiscoveryMode = 'default' | 'fresh' | 'familiar';
export type Scene = 'dusk' | 'midnight' | 'forest';

export interface Cover {
  id: number;
  title: string;
  subtitle: string;
  src: string;
  objectPosition: string;
  tags: readonly string[];
}
