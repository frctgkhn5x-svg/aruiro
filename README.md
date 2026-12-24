# あるいろ

歩いた場所が地図の上で色づいていく、散歩記録アプリです。

| 版 | 画面を消したときの記録 | 必要なもの |
|---|---|---|
| Web版(PWA) | 止まる。画面を点けたまま使う(ポケットモードあり) | httpsで公開する場所(GitHub Pagesなど) |
| Android版 | 続く | GitHub Actions または Android Studio |
| iPhone版 | 続く | Apple IDでの署名(Mac + Xcode、または署名ツール) |

**注意:** 記録は版ごと・公開先のURLごとに別々に保存されます。移るときは、「設定」→「バックアップを書き出す」と「バックアップから復元」を使ってください。

> このリポジトリに入れたのはWeb版に必要なファイルだけです。Android版とiPhone版を作るときは、`aruiro.zip` の `android`・`ios` フォルダと `.github/workflows` の `android.yml`・`ios.yml` を追加してください。

## 1. スマホで使う(Web版)

完成したWeb版は `docs` フォルダに入っています。

1. GitHub Desktopでこのフォルダを公開リポジトリとして公開する。
2. GitHubの Settings → Pages で、Source を「Deploy from a branch」、Branch を「main」と「/docs」にして Save を押す。
3. 数分後に表示されるURLをスマホで開き、ホーム画面に追加する。

**重要:** iPhoneでは、Safariで開いたときとホーム画面から開いたときで保存場所が分かれます。必ずホーム画面のアイコンから使ってください。

プログラムを直したときは、`npm run build` でできた `dist` の中身を `docs` に上書きしてから公開します(`.nojekyll` は残す)。

## 2. Android版(画面を消しても記録)

- **GitHubで作る:** Actions →「Android版を作成」→ Run workflow。終わったら Artifacts からAPKをダウンロードして、スマホに入れる。
- **パソコンで作る:** `npm install && npm run sync` のあと、Android Studioで `android` フォルダを開いて実行する。

電池の設定でアプリが「制限」になっていると、記録が止まることがあります。「制限なし」にしてください。

`android/app/debug.keystore` は開発用の鍵です。Google Playで公開するときは、別の鍵を作ってください。

## 3. iPhone版(画面を消しても記録)

- **Macがある場合:** `npm install && npm run sync && npx cap open ios`。Xcodeの Signing & Capabilities で自分のApple IDを選んで実行する。無料のApple IDでは7日ごとに入れ直しが必要。
- **Macがない場合:** Actions →「iPhone版を作成」で未署名のIPAを作れる。端末に入れるには署名が必要。

## 4. 開発

Node.js 24以上が必要です。

```sh
npm install
npm run dev     # 開発サーバー
npm test        # 計算ロジックのテスト
npm run build   # dist/ に出力
```

位置情報は `https` か `localhost` でしか使えません。同じWi-Fiのスマホから `http://192.168.…` で開いても、GPSは動きません。

```
src/core/      計算だけの部分(GPSフィルタ・塗りつぶし・カロリー・集計・色)
src/data/      保存・バックアップ・同期の差し込み口
src/tracking/  測位と記録の進行
src/map/       地図と塗りつぶしの描画
src/ui/        画面
```

### 仕組み

**距離(`gpsFilter.ts`)** 次の順に処理します。

1. 誤差の大きい測位(初期値35m超)を捨てる。
2. 12km/hを超える移動を、乗り物やGPSの飛びとして捨てる。落ち着いたら別の区間として再開する。
3. カルマンフィルタで揺れをならす。
4. 誤差の範囲内の動きは静止とみなす。

45秒以上かつ60m以上途切れたときは、直線距離だけを加え、地図は塗りません。

**囲んだ中を塗る(`enclose.ts`)** 初期設定です。歩いた線を片側8mの壁として格子に描き、外側から塗りつぶして届かなかった所を「囲んだ内側」とします。出発点の40m以内に戻れば一周とみなし、150mまでの途切れは線でつなぎます。GPSの揺れでできる細いすき間は除きます。「地図の表示」で「歩いた道」を塗る形にも切り替えられます。まちの達成率は、どちらの形でも歩いた道で数えます。

**塗りつぶし(`paint.ts`)** ズーム23相当のマス(日本付近で約4m四方)ごとに、歩いた回数と初回・最後の日付を持ちます。1回の散歩で同じマスを何度通っても1回と数えます。保存するのは経路だけで、マスは起動時に計算し直します。そのため、塗る幅を後から変えられ、散歩を消すと塗りつぶしも正しく戻ります。拡大表示では、GPSの揺れで縁に出る色の点をならしています。面積の計算には影響しません。

**カロリー(`calories.ts`)** どちらの方法も安静時の消費を含む推定値です。

- 標準: METs × 体重(kg)× 時間(h)× 1.05
- 個人補正: METs × 基礎代謝 × 1.1 ÷ 24 × 時間。基礎代謝は国立健康・栄養研究所の式(Ganpuleら 2007)
- METsは2011 Compendium of Physical Activitiesの歩行の値を、速度で補間したもの。坂道は考慮しない

**クラウド同期を足すとき(`sync.ts`)** `SyncAdapter` の `pull` と `push` を実装して `syncOnce` に渡します。記録には `id`・`updatedAt`・`deleted` があり、新しい方を残す方式で動きます。

### 目標・バッジ・写真・動画

- **連続記録(`streak.ts`)・バッジ(`badges.ts`)** 保存せず、散歩の記録から毎回計算します。
- **写真と動画(`media.ts`)** 写真は長辺2048pxのJPEGにして端末内に保存します。動画は1本300MBまでそのまま保存します。撮影時刻から、経路のどこで撮ったかを求めます。
- **バックアップ(`backup.ts`・`zip.ts`)** 写真や動画があるときはZIP、なければJSONになります。
- **まちの達成率(`towns.ts`)** OpenStreetMapの道路(trunk〜minor)を約12mごとの点にし、塗った場所から約8m以内にある割合を出します。市区町村ごとに1回だけ地図データを読み込みます。境界は `public/towns` にあり、`tools/make-towns.py` で作り直せます。元データは「国土数値情報(行政区域データ)」(国土交通省、2021年)を簡素化した smartnews-smri/japan-topography です。
- **塗り広がる動画(`movie/engine.ts`)** 画面に描いた絵を MediaRecorder で録画します。録画中は画面を開いたままにする必要があります。

文言を増やしたときは、`tools/make-font.py` で文字の抜き出しをやり直してください。

### 地図

国土地理院タイルとOpenStreetMapを使います。どちらも出典の表示が必要なので、地図の左下の表記は消さないでください。利用者の多いアプリとして公開する場合は、[OSMのタイル利用規約](https://operations.osmfoundation.org/policies/tiles/)を確認してください。
