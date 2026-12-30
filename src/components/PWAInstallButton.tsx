import { useEffect, useState } from 'react';
import { MonitorDown, X } from 'lucide-react';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function PWAInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useBodyScrollLock(showGuide);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (isInstalled) return null;

  const handleInstall = async () => {
    if (!deferredPrompt) {
      setShowGuide(true);
      return;
    }
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleInstall()}
        className="min-h-[44px] px-4 ledger-btn-primary text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <MonitorDown className="w-4 h-4" />
        {deferredPrompt ? '安裝到桌面 / 主畫面' : '捷徑安裝說明'}
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overscroll-none p-4 animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div
            className="absolute inset-0 bg-slate-900/45 touch-none"
            onClick={() => setShowGuide(false)}
            aria-hidden="true"
          />
          <div className="relative ledger-card max-w-sm w-full max-h-[85dvh] overflow-y-auto overscroll-contain p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <h3 id="pwa-guide-title" className="text-base font-semibold text-slate-900">
                建立「記$」桌面 / 主畫面捷徑
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="關閉說明"
                className="w-9 h-9 -mr-1.5 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-slate-600 leading-relaxed">
                1. 以 Safari 開啟本頁（建議先用獨立視窗開啟，避免內嵌預覽框限制）。<br />
                2. 點擊底部「分享」按鈕。<br />
                3. 選擇「加入主畫面」，圖示會自動套用「記$」縮圖。
              </p>
            ) : (
              <p className="text-xs text-slate-600 leading-relaxed">
                1. 請先用獨立分頁開啟本應用網址（若在預覽框內，瀏覽器不會顯示安裝按鈕）。<br />
                2. 在 Chrome / Edge 網址列右側點擊「安裝記$」，或從選單選擇「投放、儲存及分享 → 建立捷徑」。<br />
                3. 若在 Safari（Mac），請點「檔案 → 加入 Dock」。
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </>
  );
}
