# React SPAの動的サイトマップとメタタグ

## 1. サイトマップに新しい記事がありませんでした

PriSinceraは、ReactとViteで作ったSPAです。記事を出し続けていましたが、サイトマップには古いURLが4つしかありませんでした。サーバーには動的なサイトマップを用意していたのに、ビルド結果に残っていた古いsitemap.xmlが先に応答していたのです。記事ごとに違うはずのタイトルと説明も、すべて同じ文言になっていました。

この記事は、二つの問題をExpressサーバーで直した記録です。サイトマップは検索エンジンにURLを知らせるもので、インデックスを保証するものではありません。

---

## 2. 発見された3大SEO障壁と破壊的分析

### [障壁 1] 静的ファイルの逆襲：動的サイトマップの介入（Sitemap Interception）
*   **発見**: バックエンドの`server.mjs`には、FirestoreとGCSデータをリアルタイムで解析し、最新の公開日リストを提供する`/sitemap.xml`ルーターが完璧に設計されていました。
*   **盲点**: しかし、プロジェクトルートの`public/`フォルダには、手動で記述されたメインパス4つのみを含む静的な`sitemap.xml`ファイルが残っていました。Viteビルドシステムは`public/`フォルダ内のファイルをビルド結果（`dist/`）にコピーします。
*   **誤動作の流れ**:
    ```
    [Googlebotの/sitemap.xmlへのリクエスト]
           │
           ▼
    [Expressサーバーのexpress.static(DIST_DIR)] ──► 物理ファイル dist/sitemap.xmlの検索に成功！
           │
           ▼ （動的sitemap.xmlルーターに到達する前に応答が完了し、ブロックされる）
    [4件の古い静的sitemap.xmlが送信される]
    ```
    これにより、クローラーは毎日新しく発行される数十件のDaily Digestコンテンツの存在を認識する術が全くありませんでした。

### [障壁 2] Builders Log個々のアートクルのインデックス漏れ
*   **発見**: 動的サイトマップルーターが稼働していたとしても、`daily`の日付のみを収集し、**詳細な技術分析アートクルのユニークなスラッグ（例：`/builders-log/prisincera-web-service-security-audit-remediation-report`）は収集対象から完全に除外**されていました。
*   **盲点**: 私たちのプラットフォームで最もオーガニック検索キーワード流入（Long-tail keywords）を誘引するのに適した貴重なコンテンツが、インデックス待機リストから根本的に漏れていました。

### [障壁 3] ソーシャル共有時のメタサムネイル（OG Tag）の画一化
*   **発見**: Facebook、LinkedIn、Slack、カカオトークなどに特定の技術トラブルシューティング記事を共有する際、該当記事の韓国語/英語のユニークなタイトルは表示されず、常に代表的なランディング情報（`Builders Log — サービス構築の記録 | PriSincera`）のみがメタカードとして生成されていました。
*   **盲点**: バックエンドのSPAフォールバックプロキシで、`/builders-log`配下のパスに対して詳細なデータをマッチングせず、一律のフォールバック値を返していたために発生した問題でした。これは、リンクを見たユーザーのクリック率（CTR）を低下させる決定的な要因となっていました。

---

## 3. エンジニアリングソリューション：障壁を打ち破る

### 1) 静的インターセプターの物理的破壊
まず、クローリングロボットを妨害していた`public/sitemap.xml`ファイルを**物理的に削除**（`git rm`）しました。静的ファイルがなくなったことで、`/sitemap.xml`へのリクエストはファイルサービング段階でブロックされず、自然に次のミドルウェアである**動的サイトマップルーター**へ転送（フォールスルー）されるようになります。

### 2) Sitemap.xmlの動的収集範囲の垂直的拡張
サーバー起動時に`src/data/buildersLogMeta.json`メタデータをメモリにロードしてキャッシュし、サイトマップバッファ生成時に**すべてのBuilders Log記事のユニークなアドレスを動的に追加**するように`server.mjs`を改修しました。

```javascript
// server.mjs バックエンドサイトマップビルダー
// Add builders log chapters dynamically
for (const chapter of buildersLog) {
  if (chapter.slug) {
    xml += `  <url>\n    <loc>${baseUrl}/builders-log/${chapter.slug}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
  }
}
```

### 3) クローラー専用動的SEOプロキシの高度化
シングルページアプリケーション（SPA）が応答する`index.html`を送信する前に、バックエンドが呼び出しURLのスラッグを解析し、**該当エピソードのローカライズされた実際のタイトルと要約（Description）を即座に注入（HTML Injection）**して送信するように、SEOプロキシロジックを高度化しました。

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
これにより、クローラーはJavaScriptを複雑に解析・実行することなく、生のHTMLを読むだけで**完璧に完成された個別のメタタグ**を正確にインデックスできるようになりました。

---

## 4. 結果とマーケティングインサイト
この一見些細ながらも本質的なアーキテクチャの改修を通じて、PriSinceraは以下のビジネス上の武器を獲得しました。

1.  **自動で更新されるサイトマップ**: 今後追加される連載記事やニュースレターは、人が毎回登録しなくても、新しいURLがサイトマップに自動で入ります。ただし、サイトマップにあるからといって、インデックスが保証されるわけではありません。
2.  **記事ごとの共有カード**: LinkedInやTwitterで技術記事を共有すると、その記事のタイトルと説明がカードに表示されます。
3.  **言語別のメタタグ**: 2026年11月26日から言語別のURL（`?lang=en`、`?lang=ja`）を使い、URLごとにその言語のタイトルと説明を出力しています。

このとき直したのは、サイトマップとメタタグまでです。記事の本文は、2026年12月7日に、サーバーが最初に送るHTMLへ入れました。