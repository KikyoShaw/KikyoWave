import { onBeforeUnmount, onMounted, ref } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow, type Window as TauriWindow } from '@tauri-apps/api/window';
import type { UnlistenFn } from '@tauri-apps/api/event';

export function useDesktopWindow(onError?: (message: string) => void) {
  const isDesktop = isTauri();
  const isMaximized = ref(false);
  const isMinimized = ref(false);
  const unlisteners: UnlistenFn[] = [];
  let appWindow: TauriWindow | null = null;
  let disposed = false;
  let refreshing = false;
  let refreshRequested = false;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;

  function reportError(error: unknown) {
    console.error('[KIKYO WAVE] Window operation failed', error);
    if (!disposed) onError?.('窗口操作暂时不可用，请稍后重试。');
  }

  async function refreshWindowState() {
    if (!appWindow || disposed) return;
    if (refreshing) {
      refreshRequested = true;
      return;
    }

    refreshing = true;
    try {
      do {
        refreshRequested = false;
        const currentWindow = appWindow;
        const [maximized, minimized] = await Promise.all([
          currentWindow.isMaximized(),
          currentWindow.isMinimized(),
        ]);
        if (disposed) return;
        isMaximized.value = maximized;
        isMinimized.value = minimized;
      } while (refreshRequested && !disposed);
    } catch (error) {
      reportError(error);
    } finally {
      refreshing = false;
    }
  }

  function scheduleRefresh() {
    if (disposed) return;
    if (refreshTimer !== undefined) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined;
      void refreshWindowState();
    }, 80);
  }

  async function keepListener(pending: Promise<UnlistenFn>) {
    try {
      const unlisten = await pending;
      if (disposed) unlisten();
      else unlisteners.push(unlisten);
    } catch (error) {
      reportError(error);
    }
  }

  async function minimize() {
    if (!appWindow || disposed) return;
    try {
      await appWindow.minimize();
      if (!disposed) isMinimized.value = true;
    } catch (error) {
      reportError(error);
    }
  }

  async function toggleMaximize() {
    if (!appWindow || disposed) return;
    try {
      await appWindow.toggleMaximize();
      await refreshWindowState();
    } catch (error) {
      reportError(error);
    }
  }

  async function close() {
    if (!appWindow || disposed) return;
    try {
      await appWindow.close();
    } catch (error) {
      reportError(error);
    }
  }

  onMounted(() => {
    if (!isDesktop) return;
    appWindow = getCurrentWindow();
    void keepListener(appWindow.onResized(scheduleRefresh));
    void keepListener(appWindow.onFocusChanged(scheduleRefresh));
    void refreshWindowState();
  });

  onBeforeUnmount(() => {
    disposed = true;
    if (refreshTimer !== undefined) clearTimeout(refreshTimer);
    for (const unlisten of unlisteners) unlisten();
    unlisteners.length = 0;
    appWindow = null;
  });

  return {
    isDesktop,
    isMaximized,
    isMinimized,
    minimize,
    toggleMaximize,
    close,
  };
}
