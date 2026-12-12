# React SPA의 동적 사이트맵과 글별 메타 태그

## 1. 사이트맵에 새 글이 없었습니다

PriSincera는 React와 Vite로 만든 SPA입니다. 글을 계속 냈지만 사이트맵에는 예전 주소 4개만 있었습니다. 서버에 동적 사이트맵을 만들어 두었는데도, 빌드 결과물에 섞인 오래된 sitemap.xml 파일이 먼저 응답하고 있었습니다. 글마다 달라야 할 제목과 설명도 모두 같은 문구로 나갔습니다.

이 글은 두 문제를 Express 서버에서 고친 기록입니다. 사이트맵은 검색엔진에 주소를 알려 줄 뿐, 색인을 보장하지는 않습니다.

---

## 2. 발견된 3대 SEO 장벽과 파괴적 분석

### [장벽 1] 정적 파일의 역습: 동적 사이트맵 인트루전 (Sitemap Interception)
* **발견**: 백엔드 `server.mjs`에는 Firestore와 GCS 데이터를 실시간으로 파싱하여 최신 발행일 리스트를 담아주는 `/sitemap.xml` 라우터가 완벽하게 설계되어 있었습니다.
* **맹점**: 하지만 프로젝트 루트의 `public/` 폴더에 수동으로 기재된 메인 경로 4개짜리 정적 `sitemap.xml` 파일이 남겨져 있었습니다. Vite 빌드 시스템은 `public/` 폴더 내의 파일을 빌드 결과물(`dist/`)로 복사합니다. 
* **오동작 흐름**:
  ```
  [Googlebot의 /sitemap.xml 요청] 
         │
         ▼
  [Express 서버의 express.static(DIST_DIR)] ──► 물리 파일 dist/sitemap.xml 탐색 성공!
         │
         ▼ (동적 sitemap.xml 라우터에 도달하기 전 응답 완료 및 차단)
  [4개짜리 옛날 정적 sitemap.xml 전달]
  ```
  이로 인해 크롤러는 매일 새로 발행되는 수십 개의 Daily Digest 콘텐츠의 존재를 알아차릴 방법이 전혀 없었습니다.

### [장벽 2] Builders Log 개별 아티클 인덱싱 누락
* **발견**: 동적 사이트맵 라우터가 가동된다고 하더라도, 오직 `daily` 날짜만 수집할 뿐 **상세 기술 분석 아티클들의 고유 슬러그(예: `/builders-log/prisincera-web-service-security-audit-remediation-report`)는 수집 대상에서 완전히 배제**되어 있었습니다.
* **맹점**: 우리 플랫폼에서 가장 오가닉 검색 키워드 유입(Long-tail keywords)을 유도하기 좋은 알짜배기 콘텐츠들이 인덱싱 대기 목록에서 원천 누락되어 있었습니다.

### [장벽 3] 소셜 공유 시 메타 썸네일(OG Tag)의 획일화
* **발견**: 페이스북, 링크드인, 슬랙, 카카오톡 등에 특정 기술 트러블슈팅 글을 공유할 때, 해당 아티클의 한글/영문 고유 제목이 노출되지 않고 항상 대표 랜딩 정보(`Builders Log — 서비스 구축의 기록 | PriSincera`)만 메타 카드로 생성되고 있었습니다.
* **맹점**: 백엔드의 SPA Fallback 프록시 단에서 `/builders-log` 하위 경로에 대해 상세 데이터를 매칭하지 않고 일괄 fallback 값을 내려주었기 때문에 발생한 문제였습니다. 이는 링크를 본 유저들의 클릭율(CTR)을 떨어뜨리는 결정적 요인이었습니다.

---

## 3. 엔지니어링 솔루션: 장벽 허물기

### 1) 정적 인터셉터의 물리적 파괴
가장 먼저 크롤링 로봇을 방해하던 `public/sitemap.xml` 파일을 **물리적으로 삭제**(`git rm`)했습니다. 
정적 파일이 사라짐으로써, `/sitemap.xml` 요청은 파일 서빙 단계에서 차단되지 않고 자연스럽게 다음 미들웨어인 **동적 사이트맵 라우터**로 전달(Fall-through)됩니다.

### 2) Sitemap.xml 동적 수집 범위의 수직 확장
서버 구동 시 `src/data/buildersLogMeta.json` 메타데이터를 메모리에 불러와 캐싱하고, 사이트맵 버퍼 생성 시 **모든 Builders Log 아티클들의 고유 주소를 동적으로 덧붙여 주도록** `server.mjs`를 개편했습니다.

```javascript
// server.mjs 백엔드 사이트맵 빌더
// Add builders log chapters dynamically
for (const chapter of buildersLog) {
  if (chapter.slug) {
    xml += `  <url>\n    <loc>${baseUrl}/builders-log/${chapter.slug}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
  }
}
```

### 3) 크롤러 전용 동적 SEO 프록시 고도화
싱글 페이지 애플리케이션(SPA)이 응답하는 `index.html`을 전송하기 전에, 백엔드가 호출 URL의 슬러그를 해킹하여 **해당 에피소드의 로컬라이징된 실제 제목과 요약글(Description)을 즉석에서 주입(HTML Injection)**하여 발송하도록 SEO 프록시 로직을 고도화했습니다.

```javascript
// server.mjs SEO Proxy
} else if (req.originalUrl.startsWith('/builders-log')) {
  const logMatch = req.originalUrl.match(/^\/builders-log\/([a-zA-Z0-9-_]+)/);
  if (logMatch) {
    const slug = logMatch[1];
    const article = buildersLog.find(a => a.slug === slug);
    if (article) {
      const getLocaleVal = (obj) => {
        if (!obj) return '';
        return typeof obj === 'object' ? (obj[req.locale] || obj['ko'] || '') : obj;
      };
      title = `${getLocaleVal(article.title)} | Builder's Log`;
      description = getLocaleVal(article.description).substring(0, 150) + '...';
    }
  }
}
```
이로써 크롤러가 자바스크립트를 복잡하게 파싱 및 실행하지 않고 HTML 날것만 읽더라도 **완벽하게 완성된 개별 메타 태그**를 정확히 인덱싱할 수 있게 되었습니다.

---

## 4. 결과 및 마케팅 인사이트
이 사소해 보이지만 핵심적인 아키텍처 개편을 통해 PriSincera는 다음과 같은 비즈니스 무기를 얻었습니다:

1. **자동으로 갱신되는 사이트맵**: 앞으로 추가되는 연재 글과 뉴스레터는 사람이 매번 등록하지 않아도 새 주소가 사이트맵에 자동으로 들어갑니다. 다만 사이트맵에 있다고 색인이 보장되지는 않습니다.
2. **글별 공유 카드**: 링크드인이나 트위터에 기술 글을 공유하면, 그 글의 제목과 설명이 카드에 나타납니다.
3. **언어별 메타 태그**: 2026-11-26부터 언어별 주소(`?lang=en`, `?lang=ja`)를 쓰고, 주소마다 그 언어의 제목과 설명을 내보냅니다.

이때 고친 것은 사이트맵과 메타 태그까지입니다. 글 본문은 2026-12-07에 서버가 처음 보내는 HTML에 넣었습니다.
