import { useEffect } from 'react';
import { PlusSquare, Share, WifiOff, X } from 'lucide-react';
import type { PwaInstallState } from '../hooks/usePwaInstall';

export function PwaBanners({ pwa }: { readonly pwa: PwaInstallState }) {
  useEffect(() => {
    if (!pwa.showIosGuide) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') pwa.closeIosGuide();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pwa]);

  return (
    <>
      {!pwa.isOnline && (
        <div className="offline-banner" role="status" aria-live="polite">
          <WifiOff size={15} aria-hidden="true" />
          <span>
            <strong>오프라인 모드</strong> · 혼잡도 예측, 환승 비교, 요금 계산과 내 주차 메모는 통신 없이도 이용 가능합니다.
          </span>
        </div>
      )}

      {pwa.showIosGuide && (
        <div
          className="pwa-sheet-backdrop"
          role="presentation"
          onClick={event => {
            if (event.target === event.currentTarget) pwa.closeIosGuide();
          }}
        >
          <div className="pwa-sheet" role="dialog" aria-modal="true" aria-labelledby="ios-install-title">
            <div className="pwa-sheet-head">
              <strong id="ios-install-title">아이폰 · 아이패드 앱으로 설치</strong>
              <button type="button" className="icon-button" onClick={pwa.closeIosGuide} aria-label="안내 닫기">
                <X size={16} />
              </button>
            </div>
            <p className="pwa-sheet-sub">
              홈 화면에 추가하면 주소창 없는 전체 화면 앱으로 실행되고 공연장 안에서도 오프라인으로 동작합니다.
            </p>
            <ol className="pwa-ios-steps">
              <li>
                <span className="pwa-step-icon" aria-hidden="true"><Share size={16} /></span>
                <span>Safari 하단(또는 상단)의 <strong>공유 버튼</strong>을 누릅니다.</span>
              </li>
              <li>
                <span className="pwa-step-icon" aria-hidden="true"><PlusSquare size={16} /></span>
                <span>메뉴에서 <strong>‘홈 화면에 추가’</strong>를 선택하면 설치가 완료됩니다.</span>
              </li>
            </ol>
            <button type="button" className="primary full-mobile" onClick={pwa.closeIosGuide}>
              확인
            </button>
          </div>
        </div>
      )}
    </>
  );
}
