/**
 * SylphioDocShell — Sylphio 문서형 지면(API Key 가이드·개인정보) 공통 셸 (§9-11)
 *
 * 본문 860(좌) + 목차 300(우) 2단, 1024px 이하에서 사이드바를 숨긴다.
 * 이전에는 두 페이지가 레이아웃·목차·스크롤스파이를 각각 복제하고 있었다.
 *
 * [접이식 목차 — 2026-11-15] 사이드바가 사라지는 폭에서는 문서 안 이동 수단이 0이었다.
 * 섹션 4~8개짜리 장문이라 본문 맨 앞에 접이식 목차를 둔다(§9-11 "사이드바가 유일한
 * 탐색 수단이면 하단/대체 내비를 상시 배치"의 문서 내 적용).
 */
import React from 'react';
import useScrollSpy from '../../hooks/useScrollSpy';
import './SylphioDocShell.css';

export default function SylphioDocShell({ items, tocLabel, children }) {
  // 스크롤스파이 — 뷰포트 상단 15~25% 띠에 걸린 섹션을 활성 표시(공통 훅, 2026-12-08 약관 센터와 공유)
  const activeId = useScrollSpy(items.map((item) => item.id));

  const list = (
    <ul>
      {items.map((item) => (
        <li key={item.id} className={`sylphio-toc-item${activeId === item.id ? ' active' : ''}`}>
          <a href={`#${item.id}`}>{item.label}</a>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="sylphio-doc-layout">
      <div className="sylphio-doc-main">
        <details className="sylphio-doc-toc-inline">
          <summary className="sylphio-doc-toc-label">{tocLabel}</summary>
          <nav aria-label={tocLabel}>{list}</nav>
        </details>
        {children}
      </div>

      <aside className="sylphio-doc-aside">
        <nav className="sylphio-doc-toc" aria-label={tocLabel}>
          <div className="sylphio-doc-toc-label">{tocLabel}</div>
          {list}
        </nav>
      </aside>
    </div>
  );
}
