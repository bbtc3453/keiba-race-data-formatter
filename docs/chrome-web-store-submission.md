# 1.6.0 公開手順

- Node.js、Playwright、Chromiumのある環境で python3 test/package.py を実行。出力ZIPを一時フォルダへ展開し node test/extension.cjs 展開先 で検査。
- test/release-checklist.md に沿って実ページのJRA、中央・地方、未確定、結果、旧版購入者の更新動作を確認。
- 公開プライバシーポリシーに履歴、収集、設定、任意のCSV保存を反映する。権限追加なし。
- Chrome Web Storeの説明を日英とも chrome-web-store-listing.md に差し替え。スクリーンショット、旧版の購入案内、Payhipと関連noteの旧価格を点検。
- 審査承認後に手動で公開。新バージョンの表示と動作を確認し、Payhipで価格改定日時を案内してから14.99 USDへ変更。旧版利用者のためにも決済価格を明示する。既存ライセンスを変更しない。
- 公開後に英語版、無料から購入画面、購入済みのキー入力と出力、旧価格の残存を再確認する。
