# GitHub APIでサーバーからファイルをコミット

Cloud Runのコンテナに保存したファイルは、インスタンスが止まると消えます。Builder's Logは、記事をMarkdownファイルとしてリポジトリに置く静的ブログです。そのため、管理画面で記事を書いても、サーバーのディスクに保存するだけでは残せませんでした。そこで、ディスクに書かず、GitHub APIでリポジトリに直接コミットしました。

この記事では、Octokitでblobとtreeを作り、コミットしてブランチを進めるコードを説明します。この方法で作った記事の公開画面は2026年11月に廃止し、現在は管理画面で内部文書を保存するときに同じ方法を使っています。

---

## アーキテクチャ設計: サーバーレスの限界を克服する

Google Cloud Runのような**サーバーレスコンテナ環境**では、コンテナにファイルを書き込めても、インスタンスが止まるとそのファイルは消えます。つまり、伝統的なCMSのようにサーバー内のローカルディスクに直接`.md`ファイルを永続的に生成する方式は不可能です。

この問題を解決するために、バックエンドにデータベースを導入する代わりに**GitHub REST API (Octokit)**を活用し、Adminバックエンドからリモートで直接`main`ブランチにコミットをプッシュ（Git-less Commit）する**リモート自動化パイプライン**を構築しました。

### 全体動作パイプライン (Data Flow)

```text
+------------------------+
|    Admin Dashboard     |  --> (Publish Article Request)
+-----------+------------+
            |
            v
+------------------------+
|    Express Backend     |  --> (Secret Masking & AI Core Polish)
+-----------+------------+
            |
            +----------------> +---------------------+
            |                  |  GitHub REST API    |  --> (In-Memory Tree/Blob)
            |                  +----------+----------+
            |                             |
            |                             v
            |                  +---------------------+
            |                  |  Git Commit & Push  |  --> (Git-less Remote Push)
            |                  +---------------------+
            v
+------------------------+
|     GitHub Webhook     |  --> (Instant Trigger Payload)
+-----------+------------+
            |
            v
+------------------------+
|      CI/CD Build       |  --> (Google Cloud Build System)
+-----------+------------+
            |
            v
+------------------------+
|    Live Deployment     |  --> (Google Cloud Run Live Container)
+------------------------+
```

> **段階別データフロー要約 (Data Flow Steps)**
> *   **Admin Dashboard:** 管理者がウェブブラウザでポスト発行（`Publish`）ボタンをクリックし、パイプラインを起動します。
> *   **Express Backend:** 入力された記事のシークレット情報マスキングおよびAIエンジンベースの自動文脈校正を実行します。
> *   **GitHub REST API & Commit/Push:** ローカルディスクファイル書き込みを介さず、インメモリ上でGitHub APIをダイレクトに連携してGit-lessリモートコミットをプッシュします。
> *   **GitHub Webhook & CI/CD Build:** コミットがリポジトリに反映されると同時にウェブフックが動作し、Google Cloud Buildが稼働してソースコードをビルドし、最新のDockerイメージを作成します。
> *   **Live Deployment:** 最終的に作成された軽量コンテナがGoogle Cloud Runを通じて無停止で迅速にデプロイされ、ユーザーに最新コンテンツがサービスされます。

---

## フロントエンド: ブラウザ上の直感的な統合エディターUI/UX

> この編集画面と、以下の公開APIは、2026年11月29日に廃止しました。現在は使っておらず、当時の構成を記録として残しています。

開発環境（IDE）をまったく開かずにブラウザからすべての静的記事を制御できるよう、既存の管理者パネル（Admin Panel）を大幅に拡張し、**統合エディターモーダル**を実装しました。

### 主要コンポーネント機能

*   **メタデータ統合ビューアー:** 現在発行されている記事のChapter番号、タイトル（Title）、Slug、発行日（Date）情報を一目で管理し、直感的に追加および修正を処理できました。
*   **マークダウン草稿自動分析器 (AI Metadata Extractor):** ローカルで作成しておいたマークダウン草稿（`.md`）ファイルをドラッグ＆ドロップでアップロードするだけで、AI（Gemini）が全体の文脈を自ら把握し、`Title`、`Subtitle`、`Slug`、`Tags`などのメタデータフォームを**自動で抽出して入力しました。**
*   **WYSIWYGマークダウンエディター:** AIが最適なトーン＆マナーで精巧に整えた結果物をブラウザ上でリアルタイムに確認し、必要に応じて手動で微調整できる柔軟な編集空間を提供しました。
*   **リアルタイム状態インタラクションフィードバック:** 発行リクエスト時にバックグラウンド連携段階をユーザーが明確に認識できるよう、`"AI分析中..."` ──► `"GitHubにコミット中..."` など**リアルタイム状態ゲージおよびトーストポップアップ**をレンダリングし、高品質のUXを提供しました。

---

## バックエンド: 安全なリモートGit-lessコミットAPI仕様

管理者権限認証ミドルウェア（`requireAdmin`）が強力に適用されたバックエンド専用APIエンドポイントを設計し、実質的なデータハンドリングを実行しました。

### APIエンドポイント仕様

| エンドポイント | メソッド | 説明 |
| :--- | :--- | :--- |
| `/api/builderslog/meta` | `GET` | 最新のメタデータJSON（`buildersLogMeta.json`）を安全にパースして返しました |
| `/api/builderslog/content/:slug` | `GET` | 特定のマークダウン原文ファイル（`.md`）を読み込み、エディターに注入しました |
| `/api/builderslog/analyze` | `POST` | Gemini APIベースの草稿校正、シークレットマスキング、およびメタデータ自動抽出を実行しました |
| `/api/builderslog/publish` | `POST` | GitHub API Git Dataサービスと連携したリモートGit-less Commitおよび最終デプロイプッシュを実行しました |

---

## セキュリティおよび品質管理 (AI & Security Workflow)

静的CMSの安定性とソースコード漏洩防止のため、自動化スキャナーと人の直感が調和的に結合された**Human-in-the-Loop(HITL)自動検証システム**を設計しました。

```text
[Draft Upload] --> [AI Scan & Redaction] --> [Human Review (HITL)] --> [Regex Secret Scan] --> [GitHub Security Scanning]
```

1.  **1段階 (AIトーン＆マナー校正＆コンテキスト検閲):** 草稿がアップロードされると、AIがPriSincera特有のプレミアムテックトーンで本文を修正します。この際、本文内に隠されている内部IPアドレスや実際のユーザー個人情報など、セキュリティ漏洩の懸念がある項目を文脈的に識別し、即座に`[REDACTED]`処理します。
2.  **2段階 (Human Review):** AIが抽出したマークダウン結果物とJSONメタデータ情報を、管理者がブラウザUIで目視により綿密に最終確認します。
3.  **3段階 (正規表現ベースのローカルシークレットスキャナー):** 発行直前、バックエンドサーバーで強力な正規表現エンジンを稼働させ、API Key、AWS Secret、GitHub Access Tokenなどの**致命的なハードコーディングされた機密情報パターンが本文に存在するかを2次検閲**します。検出された場合、パブリッシングプロセスを即座に`Abort`させます。
4.  **4段階 (GitHub Advanced Security):** 最終プッシュ直後、GitHub独自のシークレットスキャン（Secret Scanning）機能が3重に動作し、全体のセキュリティ信頼度を完全に構築します。

> **セキュリティガイド: 正規表現シークレットスキャナーの主要防御フィルターパターン例**

```javascript
const secretPatterns = [
  /AIza[0-9A-Za-z-_]{35}/,        // GCP/Firebase API Key
  /ghp_[a-zA-Z0-9]{36}/,          // GitHub Personal Access Token
  /xox[baprs]-[a-zA-Z0-9]{10,48}/ // Slack OAuth Token
];
```

---

## 追加高度化およびトラブルシューティング解決過程

基本的な発行パイプラインの完成にとどまらず、プロダクショントラフィック環境で直面した限界点とボトルネックを執拗に解決していきました。

### 1. AI API割り当て量超過防止のためのマルチフォールバック設計

特定の高性能AIモデルのAPIトラフィック限界（Quota Limits）や一時的な障害状態により、記事のパブリッシングがブロックされる現象を根本的に解決しました。AIコア分析ループに**漸進的性能ダウングレード（Graceful Degradation）フォールバックモデル**を搭載しました。

> **AIフォールバックワークフローアーキテクチャ**
> 
> `[gemini-2.5-flash]` ──(失敗時)──► `[gemini-2.0-flash]` ──(失敗時)──► `[gemini-1.5-flash-latest]` ──(完全障害時)──► `[手動復旧モード]`

上の順序は当時の構成です。`gemini-2.0-flash`は2026年6月1日に終了し、`gemini-2.5-flash`へのリクエストは2026年12月1日から`gemini-3.5-flash-lite`に転送されます。

すべての最新モデルの制限が超過し、完全に機能停止した場合でも、システム全体のクラッシュではなく、草稿のオリジナルをそのまま保存してデプロイ段階を維持する**手動パブリッシングモード**に安全に迂回するように例外処理しました。

### 2. API割り当て量物理的分離 (クォータ200%確保)

毎日大規模なウェブトラフィックを処理するバックグラウンド自動収集/Composerパイプラインと管理者ダッシュボードの記事パブリッシング機能が単一のAPI Keyを共有する場合、深夜のデータ収集段階でAPI割り当て量が枯渇し、記事アップロードが麻痺する問題がありました。

これを解決するため、二つの主要サービスの**Google Cloud Platform(GCP)プロジェクトを物理的に完全に分離**し、それぞれ独自のAPI割り当て量を付与することで、システム全体のAI演算容量を2倍に増やし、干渉現象を完全に遮断しました。

### 3. クラウド環境のRead-Onlyファイルシステム限界克服（`EACCES`エラー解決）

Cloud Runコンテナのファイルシステムは、デフォルトで書き込みができます。ただしメモリ上にあるため、インスタンスが止まるとデータは消えます。このサービスのコンテナはrootではなく一般ユーザーで実行されており、バックエンドサーバーに一時保存してからコミットしようとすると、`EACCES: permission denied`エラーが発生しました。

これを物理ディスクを一切使用せず、**100%メモリ上で処理されるGitHub REST APIのローレベルGitデータワークフロー**に全面転換することで恒久的に解決しました。

> **エンジニアリングのヒント: 実際に適用された100%リモートGit-lessの核心実装コード**

```javascript
// 1. 現在のブランチ(main)の最新Commit SHAとBase Tree SHAをリモートで照会
const ref = await octokit.rest.git.getRef({ owner, repo, ref: `heads/${branch}` });
const commitSha = ref.data.object.sha;
const commit = await octokit.rest.git.getCommit({ owner, repo, commit_sha: commitSha });
const treeSha = commit.data.tree.sha;

// 2. メモリ上で保存したい2つのファイルのGit Blobデータを生成 (ファイルシステム書き込みを回避)
const metaBlob = await octokit.rest.git.createBlob({
  owner, repo, content: JSON.stringify(metaArray, null, 2), encoding: 'utf-8'
});
const markdownBlob = await octokit.rest.git.createBlob({
  owner, repo, content: finalMarkdown, encoding: 'utf-8'
});

// 3. Base Treeを基に、リモートリポジトリ上でファイルパスにマッピングされた新規Treeオブジェクトを生成
const newTree = await octokit.rest.git.createTree({
  owner, repo, base_tree: treeSha,
  tree: [
    { path: 'src/data/buildersLogMeta.json', mode: '100644', type: 'blob', sha: metaBlob.data.sha },
    { path: `public/content/logs/${currentSlug}.md`, mode: '100644', type: 'blob', sha: markdownBlob.data.sha }
  ]
});

// 4. 生成されたTreeを用いてGit CommitおよびBranch Referenceを更新
const newCommit = await octokit.rest.git.createCommit({
  owner, repo, message: `feat(builders-log): publish ${currentSlug} via Admin`,
  tree: newTree.data.sha, parents: [commitSha]
});
await octokit.rest.git.updateRef({
  owner, repo, ref: `heads/${branch}`, sha: newCommit.data.sha
});
```

### 4. Firestoreベースの精密な日別/累積閲覧数トラッカー高度化

既存の記事閲覧数増加は単純な単一カウンター増減方式でしたが、統計分析の高度化のため、**`totalViews` (累積合計)**と**`dailyViews` (日次統計用Map)**データスキーマに分離設計しました。

```text
builderslog_stats (Collection)
   |
   +-- [article_slug] (Document)
         |
         +-- totalViews: 1420
         |
         +-- dailyViews (Map)
               |
               +-- 2026-05-18: 45
               +-- 2026-05-19: 78
               +-- 2026-05-20: 32  <-- KSTタイムゾーン同期処理
```

韓国標準時（KST）を基準とした日別トラフィックマップを管理することで、累積推移だけでなく、本日デプロイされた新しい記事の短期トラフィック変動推移を管理者ダッシュボードグラフで即座かつ精密に把握できるデータ価値を確保しました。