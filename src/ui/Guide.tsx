import type { ReactNode } from 'react';
import { isNative } from '../tracking/location';
import { set, useApp, type AppState } from './store';
import { Icon } from './kit';

const go = (p: Partial<AppState>) => set({ page: null, detail: null, ...p });
const Sec = ({ icon, title, open, children }: { icon: string; title: string; open?: [string, Partial<AppState>]; children: ReactNode }) => (
  <details className="g-sec"><summary><Icon n={icon} size={24} /><span>{title}</span><Icon n="next" size={18} /></summary>
    <div className="g-body">{children}{open && <button className="btn soft sm" onClick={() => go(open[1])}>{open[0]}</button>}</div></details>
);
const Keys = ({ items }: { items: [icon: string, name: string, text: string][] }) => (
  <ul className="g-keys">{items.map(([n, t, d]) => <li key={t}><i><Icon n={n} size={21} /></i><div><b>{t}</b>{d}</div></li>)}</ul>
);
const Qa = ({ q, children }: { q: string; children: ReactNode }) => <div className="g-qa"><h3>{q}</h3><p>{children}</p></div>;

export default function Guide() {
  const loop = useApp().settings.fill === 'loop', web = !isNative(), added = matchMedia('(display-mode: standalone)').matches;
  return <div className="page detail" role="dialog" aria-label="使い方">
    <header className="top"><button className="icon-btn" onClick={() => set({ page: null })} aria-label="戻る"><Icon n="back" /></button><h1>使い方</h1></header>
    <div className="scroll guide">
      {web && !added && <section className="card g-add"><h2>先にホーム画面へ追加</h2><p>iPhoneでは、Safariの共有ボタンから「ホーム画面に追加」を選び、追加したアイコンから開いてください。Safariで開いたときの記録とは別々に保存されるため、散歩を始める前がおすすめです。</p></section>}
      <section className="block"><h2>散歩のしかた</h2><ol className="card g-steps">
        <li><div><b>「おさんぽスタート」を押す</b>位置情報の確認が出たら「許可」を選びます。外の空が見える場所だと、早く始まります。</div></li>
        <li><div><b>{web ? '画面を点けたまま歩く' : 'そのまま歩く'}</b>{web ? '画面を消したり他のアプリを開いたりすると、記録が止まります。ポケットに入れるときは「ポケットモード」を押してください。' : '画面を消しても、他のアプリを使っていても記録を続けます。'}</div></li>
        <li><div><b>「終了」を押して保存する</b>{loop ? 'ぐるっと一周した内側が、地図に色づきます。' : '歩いた道が地図に色づきます。'}休むときは「一時停止」を使います。</div></li>
      </ol></section>
      <section className="block"><h2>もっと知る</h2><div className="card flush">
        <Sec icon="map" title="地図の見かた" open={['地図を開く', { tab: 'map' }]}>
          {loop && <p>歩いた道は線で、ぐるっと囲んだ内側は色で塗られます。出発した所の約40m以内に戻れば、一周とみなします。同じ道を行って戻るだけでは塗られません。</p>}
          <p>{loop ? '何度も囲んだ場所ほど、色が濃くなります。塗った場所をタップすると、囲んだ回数が出ます。' : '何度も歩いた道ほど、色が濃くなります。塗った場所をタップすると、歩いた回数が出ます。'}上のボタンで、今週や今月だけの表示に切り替えられます。</p>
          <Keys items={[['locate', '現在地', '今いる場所へ地図を動かします。'], ['palette', '色', '塗りつぶしの色と塗り方を変えます。'], ['layers', '地図の表示', '背景の地図と、塗る場所(囲んだ中・歩いた道)を変えます。'], ['route', 'ルートの線', '歩いた道すじを線で表示します。'], ['list', '過去の散歩', '選んだ散歩だけを目立たせます。']]} />
        </Sec>
        <Sec icon="palette" title="色を変える" open={['地図を開く', { tab: 'map' }]}>
          <p>地図の色ボタンから、テーマや好きな色を選べます。塗り方は3つあります。</p>
          <ul className="g-list"><li><b>回数で濃く</b>回数が多いほど濃くなります。</li><li><b>1色</b>全部を同じ色で塗ります。</li><li><b>期間で色分け</b>月や年ごとに色を変えます。</li></ul>
          <p>気に入った組み合わせは、テーマとして保存できます。</p>
        </Sec>
        <Sec icon="camera" title="写真と動画を付ける" open={['履歴を開く', { tab: 'history' }]}>
          <p>散歩中はカメラのボタンから、終わったあとは散歩の詳細にある「追加」から入れられます。</p>
          <p>撮った時刻をもとに、歩いた道の上に置かれます。場所が違うときは、写真を開いて「場所を変える」を押し、地図をタップしてください。ひとことメモも付けられます。</p>
        </Sec>
        <Sec icon="flame" title="目標と連続記録" open={['設定を開く', { tab: 'settings' }]}>
          <p>1日の目標は「設定」で変えられます。達成すると、ホームの輪がつながり、その日のスタンプに金色の輪が付きます。</p>
          <p>連続記録は、1日1回でも散歩を保存すれば続きます。</p>
        </Sec>
        <Sec icon="medal" title="バッジ" open={['バッジを見る', { page: 'badges' }]}>
          <p>距離、連続日数、塗った広さなどの条件を満たすと、自動でもらえます。まだのバッジも、条件とあとどのくらいかを見られます。</p>
        </Sec>
        <Sec icon="town" title="まちの達成率" open={['まちの達成率を見る', { page: 'towns' }]}>
          <p>歩いた市区町村の道を、何%歩いたかが分かります。「道路を調べる」を押すと、最初に1回だけ道路のデータを読み込みます。Wi-Fiのある場所がおすすめです。</p>
        </Sec>
        <Sec icon="film" title="塗り広がる動画" open={['動画を見る', { page: 'movie' }]}>
          <p>これまで歩いた道が、順番に色づいていく様子を見られます。期間と長さを選び、「動画ファイルとして保存」で書き出せます。作っている間は、画面を開いたままにしてください。</p>
          <p>自宅の近くが映ることがあるので、人に見せる前に確かめてください。</p>
        </Sec>
        <Sec icon="stats" title="統計とカロリー" open={['統計を開く', { tab: 'stats' }]}>
          <p>「統計」で期間ごとの合計とグラフ、自己ベストを、「履歴」で1回ごとの散歩を見られます。</p>
          <p>カロリーは推定値です。「設定」で体重を入れると、自分に合った数字に近づきます。</p>
        </Sec>
        <Sec icon="share" title="バックアップ" open={['設定を開く', { tab: 'settings' }]}>
          <p>記録はこの端末の中だけにあります。アプリを消すと記録も消えるので、ときどき「設定」の「バックアップを書き出す」でファイルに保存してください。写真と動画も入ります。</p>
          <p>機種を変えたときは、新しい端末で「バックアップから復元」を押し、そのファイルを選びます。</p>
        </Sec>
      </div></section>
      <section className="block"><h2>困ったとき</h2><div className="card g-help">
        <Qa q="記録が始まらない・位置が取れない">端末の設定で、位置情報を「許可」、「正確な位置情報」をオンにしてください。建物の中や地下では取れないことがあります。</Qa>
        {web && <Qa q="途中の道が塗られていない">画面が消えていた間は記録できません。途切れた区間は、30分以内なら直線の距離だけを足します。</Qa>}
        {loop && <Qa q="一周したのに塗られない">出発した所から離れて終わったか、途中で150m以上記録が途切れた可能性があります。幅が30mほどより狭い囲みや、GPSの精度が低いときの細長い囲みも塗りません。</Qa>}
        <Qa q="散歩の途中でアプリが閉じた">もう一度開くと、それまでの記録が戻ります。続けるなら「再開」、終わるなら「終了」を押してください。</Qa>
        <Qa q="車や電車に乗ってしまった">速すぎる移動は、距離にも地図にも入りません。長く乗るときは「一時停止」を押してください。</Qa>
        {web && <Qa q="新しい機能が出てこない">アプリを完全に閉じて、開き直してください。変わらないときは、もう一度くり返してください。</Qa>}
      </div></section>
    </div>
  </div>;
}
