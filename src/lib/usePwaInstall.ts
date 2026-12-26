import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let globalPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    globalPrompt = e as BeforeInstallPromptEvent;
    listeners.forEach((fn) => fn());
  });
  window.addEventListener('appinstalled', () => {
    globalPrompt = null;
    listeners.forEach((fn) => fn());
  });
}

export function usePwaInstall() {
  const [, setTick] = useState(0);
  const [isInstalled, setIsInstalled] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(display-mode: standalone)').matches
      : false
  );

  useEffect(() => {
    const notify = () => {
      setIsInstalled(window.matchMedia('(display-mode: standalone)').matches);
      setTick((t) => t + 1);
    };
    listeners.add(notify);
    return () => {
      listeners.delete(notify);
    };
  }, []);

  const promptInstall = async () => {
    if (!globalPrompt) return;
    await globalPrompt.prompt();
    const choice = await globalPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      globalPrompt = null;
      listeners.forEach((fn) => fn());
    }
  };

  return {
    canInstall: Boolean(globalPrompt) && !isInstalled,
    promptInstall,
  };
}
