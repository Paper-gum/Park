import React from 'react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="panel" role="alert" style={{ margin: '24px auto', maxWidth: 520, textAlign: 'center' }}>
          <h2>화면을 표시하는 중 문제가 발생했습니다</h2>
          <p className="muted" style={{ marginTop: 8 }}>
            일시적인 렌더링 오류입니다. 새로고침하면 정상적으로 이용할 수 있습니다.
          </p>
          <button
            type="button"
            className="primary"
            style={{ marginTop: 14 }}
            onClick={() => window.location.reload()}
          >
            새로고침
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}
