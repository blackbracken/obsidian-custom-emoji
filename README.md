# Obsidian Custom Emoji

Obsidianのノートでカスタム絵文字を使用するためのプラグイン。vault直下のcustom-emojiフォルダに画像ファイルを配置することで、:emoji_name:の形式でテキスト内に絵文字を表示できる。

## 機能
- :filename:の形式でテキスト内に書くとプレビュー時に絵文字として表示
- エディタ上での自動補完
- 絵文字の追加に動的に対応

## インストール

ビルド後に `<vault-dir>/.obsidian/plugins/obsidian-custom-emoji` へ下記のファイルを配置して、ObsidianのCommunity Pluginsから有効にする

- `main.js`
- `manifest.json`

## 開発環境
### セットアップ

```bash
pnpm install
pnpm run dev
pnpm run build
```

## ライセンス

MIT