# MottoTools - もっと便利に。もっと手軽に。

無料で利用できる便利ツール集Webサイトです。

## サイトについて

- **サイト名**: MottoTools
- **キャッチコピー**: 「もっと便利に。もっと手軽に。」
- **標準言語**: 日本語
- **公開形態**: GitHub Pages（静的サイト）
- **サーバー・データベース**: 不要（完全クライアントサイド）
- **会員登録**: 不要
- **外部通信**: 基本的に行わない（入力データは外部サーバーに送信しない）

## 開発方針

- 開発費・運営費を可能な限り0円
- 有料API・有料サービスを使用しない
- HTML・CSS・JavaScriptで実装
- HTTPS対応
- PC・スマートフォン・タブレットに対応（レスポンシブ）
- ライトモード標準、ダークモード切り替え対応
- LocalStorageによるお気に入り・履歴・テーマ設定の保存
- 将来的に100種類以上のツールを追加できる設計

## フォルダ構成

```
MottoTools/
├── index.html              # トップページ
├── tools.html              # ツール一覧
├── categories.html         # カテゴリー一覧
├── favorites.html          # お気に入り
├── recent.html             # 最近使用したツール
├── about.html              # サイトについて
├── privacy.html            # プライバシーポリシー
├── 404.html                # ページが見つかりません（GitHub Pages カスタム 404）
├── .nojekyll               # Jekyll の処理を無効化する空マーカー
├── assets/
│   ├── css/
│   │   └── style.css       # 共通スタイル（ツールページ用スタイルを含む）
│   ├── js/
│   │   ├── common.js       # 共通スクリプト（テーマ・お気に入り・履歴・検索・コピーなど）
│   │   ├── tool-common.js  # 個別ツールページ共通処理（お気に入り・最近使用・リセット・メタ情報）
│   │   └── vendor/
│   │       └── qrcode-generator.js  # QRコード生成ライブラリ v1.4.4（MIT License, 同梱）
│   └── images/
├── tools/                  # 個別ツールページ（20ファイル）
├── data/
│   └── tools.json          # ツール定義データ
├── tests/                  # テストコード（静的検証・ブラウザ実動作テスト）
├── README.md
├── LICENSE
└── .gitignore
```

## 実装済みツール（22種類）

### 文章系
1. 文字数カウンター
2. 文章比較
3. 文字変換

### 開発系
4. JSON整形・検証
5. URLエンコード・デコード
6. HTMLプレビュー（iframe sandboxで隔離）
7. Base64変換
8. Markdownプレビュー

### 計算系
9. 電卓
10. 割合計算
11. 単位変換

### 時間系
12. タイマー
13. ストップウォッチ

### 生成系
14. 乱数生成
15. UUID生成
16. パスワード生成（暗号学的に安全な乱数を使用）
17. QRコード生成

### 画像・デザイン系
18. カラーコード変換
19. 画像リサイズ
20. 画像圧縮
21. 画像→HEXカラーコード変換

### ゲーム系
22. ヘビゲーム (Snake)

## セキュリティ

- HTMLプレビューは `iframe sandbox="allow-scripts"` と CSP（`default-src 'none'` など）で隔離
- Markdownプレビューは生のHTMLをエスケープし、リンクは安全なスキームのみ許可（`target="_blank" rel="noopener noreferrer"`）
- 入力値の安全な処理（XSS対策：textContent / escapeHtml の徹底）
- 乱数生成・UUID生成・パスワード生成には `crypto.getRandomValues()`（UUIDは `crypto.randomUUID()` 優先）を使用し、`Math.random()` は不使用
- 画像処理はブラウザ内の Canvas で完結し、画像を外部送信しない
- 不要な外部通信を行わない（CDN・外部フォント・解析タグなし）
- 外部ライブラリは QRコード生成の `qrcode-generator` v1.4.4（MIT License, Kazuhiko Arase 作）のみ同梱。それ以外はすべて自作実装
  - ライセンス表記は `assets/js/vendor/qrcode-generator.js` の先頭に記載

## GitHub Pages での公開手順（無料）

このサイトは HTML・CSS・JavaScript のみで構成され、ビルド・サーバー・データベース・有料 API・独自ドメインは不要です。GitHub の無料アカウントで Public リポジトリを作成し、GitHub Pages の「Deploy from a branch」でリポジトリ直下をそのまま公開できます。

> GitHub へのログイン、リポジトリ作成、ファイルのアップロード、Pages の有効化などの公開操作は、利用者ご自身の GitHub アカウントで行ってください。このリポジトリには認証情報やトークンを含めないでください。

### 1. GitHub アカウントを準備する

1. [GitHub サインアップ](https://github.com/signup) から無料アカウントを作成します（有料プラン・支払い情報は不要です）。
2. メールアドレスの確認を完了し、[GitHub](https://github.com/) にログインします。
3. 必要に応じてアカウントの **Settings → Password and authentication** から二段階認証（2FA）を設定します。

### 2. リポジトリを作成する

1. GitHub 右上の **+** → **New repository** を選択します。
2. **Repository name** に `MottoTools` と入力します。
   - 公開 URL は `https://<ユーザー名>.github.io/MottoTools/` になります。
   - リポジトリ名を変更した場合、公開 URL の `/MottoTools/` 部分もその名前になります（サイト内のリンクは相対パスと自動解決のため変更不要です）。
3. 公開範囲は **Public** を選択します。
   - GitHub の無料プランでは、GitHub Pages を公開できるのは Public リポジトリのみです。
4. **Add a README file** などはチェックせず空のままでも作成できます。**Create repository** をクリックします。

### 3. サイトのファイルをアップロードする

`index.html` がリポジトリ直下に来るように配置してください（`MottoTools/MottoTools/index.html` のような入れ子にしない）。

#### 方法 A: GitHub の Web 画面からアップロードする

1. 作成したリポジトリで **Add file → Upload files** を選択します。
2. ローカルの `MottoTools` フォルダ内にある次のファイル・フォルダを、フォルダ構成を保ったままドラッグ＆ドロップします。
   - 必須: `index.html`、`tools.html`、`categories.html`、`favorites.html`、`recent.html`、`about.html`、`privacy.html`、`404.html`、`.nojekyll`、`assets/`、`data/`、`tools/`
   - 任意: `README.md`、`LICENSE`、`tests/`（公開ページの表示には使われませんが、残しても動作に影響しません）
3. **Commit changes** をクリックしてコミットします。
4. ドットファイルの `.nojekyll` はドラッグ＆ドロップでアップロードされない場合があります。その場合はリポジトリの **Add file → Create new file** を選び、ファイル名を `.nojekyll` として作成し（内容は空または1行のテキスト）、**Commit changes** してください。`.nojekyll` があると不要な Jekyll 処理を無効化できます（無くても動作しますが、同梱ファイルをそのまま配信するため置くことを推奨します）。
5. 画像・JSON・CSS・JS を含め、アップロード後にリポジトリ直下のファイル一覧が `index.html` / `assets` / `data` / `tools` になっていることを確認します。

#### 方法 B: Git コマンドでアップロードする

Git と GitHub の認証（GitHub CLI または Personal Access Token など）を用意して、`MottoTools` フォルダ内で実行します。

```bash
git init
git add .
git commit -m "Publish MottoTools"
git branch -M main
git remote add origin https://github.com/<ユーザー名>/MottoTools.git
git push -u origin main
```

- `.nojekyll` を含めるため `git add .` を使用します（`.gitignore` の対象に `.nojekyll` は含まれていません）。
- GitHub Desktop などの GUI クライアントを使う場合は、`MottoTools` フォルダをローカルリポジトリとして追加し、`main` ブランチへコミットして Publish します。

### 4. GitHub Pages を有効にする

1. リポジトリの **Settings** タブを開きます。
2. 左側の **Pages** を選択します。
3. **Build and deployment** の **Source** で **Deploy from a branch** を選択します。
4. **Branch** で `main`、フォルダで `/ (root)` を選択し、**Save** をクリックします。
5. 数分待つと、**GitHub Pages** の箇所に公開 URL `https://<ユーザー名>.github.io/MottoTools/` が表示されます。ビルドの状況はリポジトリの **Actions** タブ（`pages build and deployment`）でも確認できます。

### 5. HTTPS を確認する

1. 初回公開では HTTPS の証明書が自動発行されるまで数分〜最大24時間ほどかかる場合があります。表示された `https://<ユーザー名>.github.io/MottoTools/` を開きます。
2. **Settings → Pages** の **Enforce HTTPS** にチェックが入っていることを確認します。チェックが灰色で選べない場合は、証明書の準備完了後にページを再読み込みして設定します。
3. このサイトは外部 CDN・外部フォント・解析タグ・外部 API を使用せず、リソースはすべて相対パスで読み込むため、HTTPS の混在コンテンツ（Mixed Content）は発生しません。

### 6. 公開後の確認項目

公開 URL `https://<ユーザー名>.github.io/MottoTools/` を開き、次を確認します。

- [ ] トップページが表示され、CSS（レイアウト・配色）が適用されている
- [ ] ナビゲーションから「ツール一覧」「カテゴリー」「お気に入り」「最近使用」「サイトについて」「プライバシーポリシー」へ移動できる
- [ ] ツール一覧に 20 件表示され、検索（例: `QR`）とカテゴリーフィルターが動作する
- [ ] 代表的なツールページ（例: `/tools/password-generator.html`）が開き、機能が動作する
- [ ] ツールでお気に入り登録 → お気に入りページに反映 → 解除できる
- [ ] ツールを開くと最近使用に記録され、個別削除・全削除ができる
- [ ] ダークモードに切り替え、別ページへ移動してもテーマが維持される
- [ ] 存在しない URL（例: `/MottoTools/this-page-does-not-exist.html`）で「ページが見つかりません」のカスタム 404 ページが表示され、トップページへ戻れる
- [ ] ブラウザの開発者ツール（Network タブ）で、自サイト以外へのリクエストが発生していない
- [ ] ブラウザの開発者ツール（Console タブ）にエラーが出ていない
- [ ] アドレスバーが HTTPS（鍵マーク）になっている
- [ ] スマートフォン・タブレット幅でも横スクロールが発生せず、主要操作ができる

### 7. 公開後の更新方法

- ファイルを編集して `main` ブランチへコミット（または Web 画面で編集・アップロード）すると、GitHub Pages が自動で再ビルド・再公開します（反映まで 1〜3 分程度）。
- 更新が反映されない場合は、スーパーリロード（Windows: `Ctrl + F5`、Mac: `Cmd + Shift + R`）やブラウザキャッシュの削除、Actions タブの完了確認を行ってください。

### 8. うまくいかない場合の確認ポイント

- **すべての URL が 404 になる**: `index.html` がリポジトリ直下にあるか、Pages の Branch が `main`・`/ (root)` になっているかを確認します。
- **CSS が効かず素の HTML が表示される**: `assets/css/style.css` が `assets/css/` の階層どおりにアップロードされているか確認します。
- **存在しない URL で GitHub 標準の 404 になる**: `404.html` がリポジトリ直下にあるか確認します。
- **Enforce HTTPS が選べない**: 証明書の準備が完了するまで待ってから再読み込みします。

### 補足: ユーザーサイトとして公開する場合

リポジトリ名を `<ユーザー名>.github.io` にすると、`https://<ユーザー名>.github.io/`（サブディレクトリなし）で公開できます。サイト内のリンクは相対パス、`404.html` はルートへのフォールバック処理を持つため、同じファイル構成のまま公開できます（この構成での詳細な実公開確認は、GitHub 上での操作後に利用者側で行ってください）。

## ライセンス

MIT License

## 開発フェーズ

- Phase 1: プロジェクトの初期構築（完了）
- Phase 2: 共通デザインとトップページ（完了）
- Phase 3: ツール一覧・検索・カテゴリー（完了）
- Phase 4: 最初の20種類のツール（完了）
- Phase 5: お気に入り・履歴・テーマ切り替え（完了）
- Phase 6: セキュリティ確認・動作テスト（完了）
- Phase 7: GitHub Pages公開準備（完了・実公開と公開 URL の確認は利用者の GitHub アカウントで実施）

### Phase 5〜7 の主な変更

- `common.js`: LocalStorage の破損値・型違い・配列内の不正値を安全に正規化する `sanitizeIdList` を追加し、お気に入り・最近使用の取得を耐障害化
- お気に入り件数・最近使用件数の表示を、存在するツール ID のみを数える `getFavoriteTools()` / `getRecentTools()` に統一
- 見出し階層を修正（カテゴリーカードを `h2` に統一、一覧系ページのグリッド前に視覚非表示の `h2` を追加）
- 未使用の CSS を整理し、読み込み量を削減
- `tools.html` / `categories.html` / `favorites.html` / `recent.html` に読み込み中のレイアウト崩れ（CLS）を抑える `.is-loading` を追加
- ライト/ダークテーマの配色コントラストを改善（Lighthouse の color-contrast 指摘を解消）
- `404.html` を追加（GitHub Pages のプロジェクトサイト `/リポジトリ名/...` とユーザーサイト `/...` の両方で CSS・リンクを解決）
- `.nojekyll` を追加（GitHub Pages で Jekyll 処理を無効化）
- `tests/browser_phase5_test.js` / `browser_phase6_test.js` / `browser_phase7_test.js` を追加し、お気に入り・履歴・テーマ・セキュリティ・アクセシビリティ・レスポンシブ・サブディレクトリ公開を検証

### Phase 4 の主な変更

- 20種類すべての個別ツールページ（`tools/*.html`）を実装し、`data/tools.json` の全ツールを `available: true` に変更
- 共通処理 `assets/js/tool-common.js` を追加（お気に入り・最近使用の記録・リセット・ツール名などのメタ情報反映）
- 全ツールに共通ヘッダー・ナビ・フッター、お気に入りボタン、リセットボタン、コピー、エラー表示、スマートフォン対応を実装
- QRコード生成のみ `qrcode-generator`（MIT License）を `assets/js/vendor/` に同梱して使用
- 静的検証・ブラウザ実動作テスト（ヘッドレス Chrome + CDP）を追加

### テストの実行

```bash
# 静的検証
node tests/verify_phase2_3.js
node tests/verify_phase4_static.js
node tests/check_links.js
node --check assets/js/common.js
node --check assets/js/tool-common.js

# ブラウザ実動作テスト（Chrome または Edge が必要）
node tests/browser_stage1_test.js
node tests/browser_stage2a_test.js
node tests/browser_stage2b_test.js
node tests/browser_phase5_test.js
node tests/browser_phase6_test.js
node tests/browser_phase7_test.js
```

- ブラウザ実動作テストはローカル HTTP サーバーとヘッドレス Chrome を CDP で操作するため、実機のスマートフォン・タブレットでの表示確認とは別です。
- QRコードのデコード確認（`browser_stage2b_test.js`）には Python の `opencv-python-headless` を使用します。
- `browser_phase7_test.js` は `/MottoTools/` のサブディレクトリ配下と、ルート配信時の `404.html` をローカル HTTP サーバーで模擬して検証します（実際の GitHub Pages 上での確認とは別です）。
- Microsoft Edge で実行する場合は、PowerShell で `CHROME_PATH` を Edge の実行ファイルに設定してから実行します。

  ```powershell
  $env:CHROME_PATH = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
  node tests/browser_phase6_test.js
  ```

- Firefox / Safari はこのテスト基盤（CDP）の対象外です。実機での確認は公開後に利用者側で行ってください。

### Phase 2/3 の主な変更

- トップページに検索欄、人気ツール、最近追加されたツール、お気に入り・最近使用への導線を追加
- 全7ページのヘッダー・ナビゲーション・フッターを統一
- ライトモードを標準に固定（LocalStorage に保存された場合のみダークモード）
- `tools.html` で `?q=`（検索語）と `?cat=`（カテゴリーID）のクエリパラメータに対応
- カテゴリーフィルターをチップ形式で表示
- 存在しないカテゴリーIDや検索結果0件のときに適切なメッセージを表示
- `data/tools.json` に `available` / `popular` / `addedAt` を追加
- 個別ツールページが未作成（`available: false`）のツールは「準備中」と表示し、リンクを出力しない
  - Phase 4 で全20ツールの個別ページを作成し、`available: true` に変更済み
