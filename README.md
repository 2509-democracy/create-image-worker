# Image Generation Worker

Cloudflare WorkersとGemini APIを使用して、アイデアから画像を生成しR2に保存するAPIです。

## セットアップ

### 1. 依存関係のインストール
```txt
npm install
```

### 2. 環境変数の設定
プロジェクトルートに`.env`ファイルを作成し、Gemini API キーを設定してください：
```bash
# .env ファイルを作成
GEMINI_API_KEY=your-actual-gemini-api-key-here
```

**注意**: `.env`ファイルは`.gitignore`に追加して、Gitにコミットしないようにしてください。

### 3. R2バケットの作成
Cloudflareダッシュボードで`idea-images`という名前のR2バケットを作成してください。

### 4. R2公開ドメインの設定
`src/index.ts`の73行目で、実際のR2公開ドメインに置き換えてください：
```ts
imageUrl = `https://your-actual-r2-domain.r2.dev/${key}`
```

## 開発

```txt
npm run dev
```

## デプロイ

```txt
npm run deploy
```

## API使用方法

### POST /create
作品のアイデアから画像を生成します。

**リクエスト:**
```json
{
  "idea": "美しい夕日の海岸線"
}
```

**レスポンス:**
```json
{
  "success": true,
  "message": "画像が正常に生成されました",
  "imageUrl": "https://your-r2-domain.r2.dev/images/generated-1234567890-abc123.png",
  "idea": "美しい夕日の海岸線"
}
```

## 型生成

```txt
npm run cf-typegen
```
