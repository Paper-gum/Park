import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaInstallState {
  readonly isOnline: boolean;
  readonly isStandalone: boolean;
  readonly showInstallButton: boolean;
  readonly showIosGuide: boolean;
  readonly promptInstall: () => void;
  readonly closeIosGuide: () => void;
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneDisplay = window.matchMedia?.('(display-mode: standalone)')?.matches ?? false;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return standaloneDisplay || iosStandalone;
}

function detectIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
  return isIos && isSafari;
}

export function usePwaInstall(): PwaInstallState {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(detectStandalone);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [showIosGuide, setShowIosGuide] = useState(false);

  const isIosSafari = detectIosSafari();

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowIosGuide(false);
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const media = window.matchMedia?.('(display-mode: standalone)');
    const handleModeChange = (event: MediaQueryListEvent) => setIsStandalone(event.matches);
    media?.addEventListener?.('change', handleModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      media?.removeEventListener?.('change', handleModeChange);
    };
  }, []);

  const promptInstall = useCallback(() => {
    if (deferredPrompt) {
      deferredPrompt.prompt().then(() => deferredPrompt.userChoice).then(choice => {
        if (choice.outcome === 'accepted') {
          setDeferredPrompt(null);
        }
      }).catch(() => {
        // Ignore user cancellation
      });
      return;
    }
    if (isIosSafari && !isStandalone) {
      setShowIosGuide(true);
    }
  }, [deferredPrompt, isIosSafari, isStandalone]);

  const closeIosGuide = useCallback(() => setShowIosGuide(false), []);

  const showInstallButton = !isStandalone && (Boolean(deferredPrompt) || isIosSafari);

  return {
    isOnline,
    isStandalone,
    showInstallButton,
    showIosGuide,
    promptInstall,
    closeIosGuide,
  };
}
