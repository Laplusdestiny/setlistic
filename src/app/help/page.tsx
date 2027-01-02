import type { Metadata } from "next";
import Link from "next/link";
import { HELP_SECTIONS, HELP_TOC, helpHref, type HelpSection as SectionKey } from "@/lib/help";
import {
  RELEASES,
  RELEASES_OPEN_COUNT,
  currentVersion,
  groupReleaseChanges,
  type Release,
} from "@/lib/release-notes";
import { SUPPORTED_SERVICE_NAMES } from "@/lib/songs/services";
import { TUTORIAL_PATH } from "@/lib/tutorial";
import { HelpSection } from "./HelpSection";
import { HelpToc } from "./HelpToc";
import styles from "./help.module.css";

export const metadata: Metadata = { title: "ヘルプ" };

// 使い方とよくある困りごと（Issue #18）。ログインできないときの案内もあるので、ログイン前から読める。
// 方針：「困りごと → 一行回答 → 該当する節へのリンク」で、困っている人を使い方の説明につなげる。

/** iPhone の共有シートから登録するショートカット（URL をコピーしてホーム画面の Setlistic を開く） */
const SHORTCUT_URL = "https://www.icloud.com/shortcuts/33e3cf230bad4877ab6643c201867725";

const TROUBLES: { q: string; a: string; to: SectionKey }[] = [
  {
    q: "共有URLを貼っても読み込めない",
    a: "曲のURLか、対応しているサービスかを確かめてください。アルバムやプレイリストのURLは読めません。",
    to: "services",
  },
  {
    q: "登録した曲が見つからない",
    a: "絞り込みが残っていないか確かめて、検索欄に曲名やアーティスト名を入れてください。",
    to: "search",
  },
  {
    q: "タグが増えすぎた／名前を変えたい",
    a: "タグ管理画面で、名前の変更・統合・削除ができます。",
    to: "tags",
  },
  {
    q: "曲名やアーティストが間違っている",
    a: "曲を開いて「編集」から直せます。",
    to: "edit",
  },
  {
    q: "ホーム画面に追加できない",
    a: "iPhone は Safari で開いているか確かめてください。",
    to: "homeScreen",
  },
  {
    q: "PCでも使いたい",
    a: "同じGoogleアカウントでログインすれば、同じレパートリーが使えます。",
    to: "pc",
  },
  {
    q: "何を歌うか決められない",
    a: "レパートリーの「ランダム」で、表示中の曲から1曲選べます。",
    to: "random",
  },
  {
    q: "ジャケット画像が表示されない",
    a: "ジャケット画像は、曲の画面にだけ出ます。手入力で登録した曲など、画像が無い曲には出ません。",
    to: "edit",
  },
  {
    q: "ログインできない",
    a: "招待されたGoogleアカウントでログインしているか確かめてください。",
    to: "account",
  },
];

const id = (s: SectionKey) => HELP_SECTIONS[s];

const ITEMS = HELP_TOC.flatMap((g) => g.items);

/** 節の見出しと手がかりは目次（HELP_TOC）と同じものを使う */
const sectionProps = (s: SectionKey) => {
  const item = ITEMS.find((i) => i.id === s)!;
  return { id: id(s), title: item.label, hint: item.hint };
};

function ReleaseEntry({ release }: { release: Release }) {
  return (
    <div className={styles.release}>
      <h3>
        v{release.version}
        {release.title && <span className={styles.releaseTitle}>{release.title}</span>}
        <time dateTime={release.date}>{release.date.replaceAll("-", ".")}</time>
      </h3>
      {groupReleaseChanges(release).map((g) => (
        <div key={g.kind}>
          <p className={styles.releaseKind}>{g.label}</p>
          <ul>
            {g.items.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function HelpPage() {
  return (
    <div className={styles.page}>
      {/* JavaScript が動かないと閉じた節を開けないので、そのときは全部開いて見せる */}
      <noscript>
        <style>{`.${styles.panel}[hidden]{display:block!important}`}</style>
      </noscript>
      <p className={styles.top}>
        <Link href="/">← Setlistic に戻る</Link>
      </p>
      <header className={styles.header}>
        <p className={styles.kicker}>HELP</p>
        <h1>使い方・ヘルプ</h1>
        <p className={styles.lead}>
          はじめての方は、<Link href={TUTORIAL_PATH}>チュートリアル</Link>
          で1曲登録するところまで案内します（ログインが必要です）。
        </p>
      </header>

      <div className={styles.layout}>
        <HelpToc />
        <article className={styles.article}>
          <section id={id("trouble")} aria-labelledby="h-trouble">
            <h2 id="h-trouble">よくある困りごと</h2>
            <dl className={styles.trouble}>
              {TROUBLES.map((t) => (
                <div key={t.q}>
                  <dt>{t.q}</dt>
                  <dd>
                    {t.a}{" "}
                    <a href={helpHref(t.to)}>
                      くわしく<span className="visually-hidden">：{t.q}</span>
                    </a>
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <HelpSection {...sectionProps("register")}>
            <p>
              スマホは下のタブバー中央の「＋」、PCは左のメニューの「＋
              曲を登録」から登録画面を開きます。
            </p>
            <h3>共有リンクから登録する</h3>
            <ol>
              <li>音楽アプリで、登録したい曲を開いて「共有」を押す</li>
              <li>「リンクをコピー」を選ぶ</li>
              <li>Setlistic の登録画面の欄に貼り付けて、曲の情報を読み込む</li>
              <li>曲名・アーティストを確かめ、タグやキーを付けて保存する</li>
            </ol>
            <p>
              「共有」で出てくる文章をそのまま貼り付けても、中のURLを読み取ります。曲名などの情報は、登録するときに一度だけ取得して保存します。
            </p>
            <h3 id={id("services")}>対応しているサービス</h3>
            <ul>
              {SUPPORTED_SERVICE_NAMES.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <p>
              Spotify・YouTube Music
              のリンクは、曲名とアーティストを読み取ってから、表記をそろえるために同じ曲を探します。候補がはっきりしないときは、登録画面で候補から選べます。登録した曲は、曲の画面の「Spotifyで開く」「YouTube
              Musicで開く」から、貼り付けたリンクの曲を開けます。Amazon Music
              は、いまは対応していません。
            </p>
            <h3>うまく読み込めないとき</h3>
            <ul>
              <li>
                アルバム・プレイリスト・アーティストのページのURLは読めません。曲を開いてから「共有」してください
              </li>
              <li>
                リンクのない曲や読み込めない曲は、登録画面の「曲名で探す」か「手入力」で登録できます
              </li>
              <li>通信に失敗したときは、少し時間をおいてもう一度お試しください</li>
            </ul>
            <h3>まとめて登録する</h3>
            <p>
              登録画面の「まとめて登録」では、複数の曲のURLを1行に1つずつ貼り付けて、一度に登録できます（1回20曲まで）。曲の情報の取得とレパートリーへの追加は1曲ずつ行い、進み具合をバーで表示します。途中で画面を離れると、そこで止まります（それまでに追加した曲は残ります）。
            </p>
            <h3>そのほか</h3>
            <ul>
              <li>同じ曲を二度登録しようとすると、登録済みであることをお知らせします</li>
              <li>
                曲名とアーティストが同じ曲が登録済みのとき（別のアルバムに入っている同じ曲など）は、「同じ曲かもしれません」と登録済みの曲をお知らせします。別のバージョンなどで両方残したいときは、「それでも登録する」で登録できます。「まとめて登録」では選ばれていない状態になるので、登録するなら選んでください
              </li>
              <li>登録できる曲は、1人2,000曲までです</li>
            </ul>
          </HelpSection>

          <HelpSection {...sectionProps("edit")}>
            <p>
              レパートリーで曲を選ぶと、曲の画面が開きます（PCでは右側に表示されます）。「編集」から、曲名・アーティスト・キー・タグ・メモなどを直せます。キーは、−／＋で原曲から
              −7〜+7 の範囲で記録できます。
            </p>
            <h3>曲の画面に出るもの</h3>
            <ul>
              <li>
                ジャケット画像と「Apple
                Musicで聴く」のバッジ（手入力で登録した曲など、画像が無い曲には出ません）。バッジを押すと、その曲を
                Apple Music で開けます
              </li>
              <li>
                Spotify・YouTube Music
                から登録した曲は、「〜で開く」から、そのサービスでも開けます。画像が無い曲は「Apple
                Musicで開く」のリンクから開けます
              </li>
              <li>
                アーティスト名を押すと、そのアーティストの曲だけの一覧を開けます（登録済みの曲だけ）
              </li>
            </ul>
            <h3>「今日歌った！」で記録する</h3>
            <ul>
              <li>
                歌った日と歌いやすさ（1 余裕〜5
                辛かった）、ひとことメモを残せます。歌った回数・最後に歌った日に反映されます
              </li>
              <li>
                「練習中」「歌いたい」のタグが付いた曲では、記録のあとに「歌える」へ付け替えるかを聞きます（まだ練習中ならそのままにできます）
              </li>
            </ul>
            <h3>振り返り</h3>
            <p>
              残した記録は<Link href="/stats">振り返り</Link>
              （スマホはレパートリー右上のグラフのアイコン、PCは左のメニュー）で、今日・今月・今年・全期間ごとに集計して見られます。「期間を指定」を選ぶと、開始日と終了日を決めて集計できます。「アーティスト別」から、そのアーティストの曲の一覧も開けます。
            </p>
            <h3>1日のまとめを画像で共有する</h3>
            <p>
              振り返りの<Link href="/stats/day">1日のまとめを画像にして共有</Link>
              を開くと、歌った曲・合計時間・歌いやすさ・ジャンルやタグの内訳などを1枚の画像にまとめられます。一言を書き添えることもできます（空なら画像に出ません。保存もされません）。「画像を共有」で
              SNS
              などのアプリへ渡せます（このボタンが出ない端末では「画像を保存」を使ってください）。曲のメモと歌唱記録のひとことは画像に載りません。歌いやすさと、初めて歌った曲の「初」の印・曲数は、載せるかどうかを選べます（「初」は
              Setlistic
              に前の記録がない曲に付きます）。手入力で登録した曲など、長さの分からない曲は合計時間に入りません。
            </p>
            <h3>曲のリンクを変える</h3>
            <p>
              編集画面の「曲のリンク」を開くと、曲の画面の「〜で開く」の行き先を、Apple
              Music・Spotify・YouTube Music の曲の URL
              に変えられます。使う音楽アプリを変えたときに便利です。空にすると、Apple Music
              のリンク（登録したときに見つかった場合）に戻ります。
            </p>
            <h3>カスタム項目</h3>
            <p>最高点・機種など、自分で項目を足せます（設定 › カスタム項目）。</p>
            <h3>曲を削除する</h3>
            <p>
              曲の画面のいちばん下の「この曲を削除」から。確認のあと、その曲の歌唱記録やタグの紐づけも消えます。元に戻せません。
            </p>
          </HelpSection>

          <HelpSection {...sectionProps("tags")}>
            <p>タグは、曲を探すための目印です。最初から次のグループとタグを用意しています。</p>
            <ul>
              <li>
                <strong>歌える度</strong>：十八番・歌える・練習中・歌いたい
              </li>
              <li>
                <strong>ジャンル</strong>・<strong>シーン</strong>・<strong>マイタグ</strong>
                ：自由にタグを足せます
              </li>
            </ul>
            <h3>付け方</h3>
            <p>
              登録するとき、または曲の「編集」で、タグを選んだり新しく作ったりできます。入力すると、これまでに作ったタグが候補に出ます。毎回付けたいタグは、設定の「登録時に付けるタグ」で選んでおけます。
            </p>
            <h3>タグ管理画面</h3>
            <p>
              <Link href="/tags">タグ管理</Link>
              の「管理」で、タグを選ぶと次のことができます。
            </p>
            <ul>
              <li>
                名前の変更、並べ替え（ドラッグ・スマホは長押ししてから移動。↑↓ボタンでも）、削除
              </li>
              <li>別のタグに統合（似たタグを1つにまとめる）</li>
              <li>別名の登録（「アニソン」と「アニメ」のように、別の呼び方でも検索で見つかる）</li>
              <li>グループの追加と、グループへのタグの追加</li>
            </ul>
            <p>
              複数の曲にまとめてタグを付けたり外したりするときは、
              <Link href="/bulk">タグの一括変更</Link>
              を使います。タグ名の全角・半角や大文字・小文字の違いは同じタグとして扱いますが、ひらがなとカタカナの違いは別のタグになります。
            </p>
          </HelpSection>

          <HelpSection {...sectionProps("search")}>
            <h3>検索・絞り込み</h3>
            <ul>
              <li>
                レパートリー上部の検索欄で、曲名・アーティスト・メモ・タグから探せます（PCでは
                <kbd>/</kbd> キーで検索欄に移れます）
              </li>
              <li>検索欄の下のタグを選ぶと、そのタグの曲だけを表示します</li>
              <li>
                検索の画面では、タグをタップするたびに「含める → 除外 →
                解除」と切り替わります。タグの組み合わせは「すべて含む」「どれか」から選べます
              </li>
              <li>「詳しい条件」で、アーティスト・年代・曲の長さ・キーなどでも絞り込めます</li>
              <li>よく使う条件は「この条件に名前を付けて保存」で、あとから呼び出せます</li>
              <li>
                スマホでレパートリーを下へスクロールしているあいだは、下のタブバーの「レパートリー」が「上へ」に替わります。押すと、検索・絞り込みをそのままに、いちばん上へ戻ります
              </li>
            </ul>
            <p>
              曲が見つからないときは、絞り込みが残っていないか（「すべて」を選ぶ・リセットする）を確かめてください。
            </p>
            <h3 id={id("random")}>ランダム（今日の1曲）</h3>
            <p>
              何を歌うか迷ったら、レパートリーの「ランダム」を押してください。いま表示している曲の中から1曲を選び、曲名が切り替わって止まる演出のあと「今日の1曲」を表示します。演出はタップで飛ばせます。タグで絞り込んでから押すと、その中から選びます。今日すでに歌った曲（「今日歌った！」を記録した曲）は選びません。
            </p>
          </HelpSection>

          <HelpSection {...sectionProps("setlists")}>
            <p>
              <Link href="/setlists">セットリスト</Link>
              では、次のカラオケで歌いたい曲をまとめて、歌う順番（01, 02…）を記録しておけます。
            </p>
            <ul>
              <li>
                <strong>作成と曲の追加</strong>
                ：「＋ 新規作成」でタイトル・予定日・メモを入れて作り、「＋
                曲を追加」からレパートリーの曲を検索やタグで絞り込んで追加できます。曲の詳細画面・レパートリーの絞り込み結果（すべて／ランダムに選ぶ）・ランダム選曲の結果・タグの一括変更画面からも追加できます。たくさんの曲をまとめて選ぶときは、セットリストの一覧の「曲をまとめて追加」が便利です
              </li>
              <li>
                <strong>一覧の並び</strong>
                ：予定日の近いものから順に並びます（過ぎた予定はその下、予定日のないものは最後）。右の「並び替え」で、最近作った順・名前順にも変えられます
              </li>
              <li>
                <strong>順番の並べ替え</strong>
                ：ドラッグ（スマホは長押ししてから移動）または ↑↓ ボタンで歌う順番を入れ替えられます
              </li>
              <li>
                <strong>歌いやすさの流れ</strong>
                ：これまでの歌唱記録の歌いやすさ（1 余裕〜5
                辛かった）をもとに、序盤から後半にかけての流れをグラフで確認できます
              </li>
              <li>
                <strong>当日の進捗と歌唱記録</strong>
                ：各曲のチェックボックスで歌い済みを管理でき、「今日歌った！」を押すと歌唱記録を付けながら自動で歌い済みになります。チェックはまとめて外すこともできます
              </li>
              <li>
                <strong>複製とアーカイブ</strong>
                ：終わったセットリストはアーカイブにしまえます。同じ流れを次回も使いたいときは「複製」で未歌唱のコピーを作れます
              </li>
            </ul>
          </HelpSection>

          <HelpSection {...sectionProps("homeScreen")}>
            <p>
              ホーム画面に追加すると、アイコンからすぐ開けて、アプリのように画面を広く使えます。
            </p>
            <h3>iPhone（Safari）</h3>
            <ol>
              <li>Safari で Setlistic を開く</li>
              <li>
                画面下の「…」（その他の操作）→「共有」を押す（以前の iOS では、共有ボタン
                <span aria-hidden="true">（□に↑）</span>を押す）
              </li>
              <li>一覧を下にたどり、「その他」→「ホーム画面に追加」を選ぶ</li>
              <li>右上の「追加」を押す</li>
            </ol>
            <p>
              うまくいかないときは、LINE などのアプリ内のブラウザではなく、Safari
              で開いているかを確かめてください。
            </p>
            <h3>Android（Chrome）</h3>
            <ol>
              <li>Chrome で Setlistic を開く</li>
              <li>右上の「︙」（メニュー）を押す</li>
              <li>「アプリをインストール」または「ホーム画面に追加」を選ぶ</li>
              <li>確認が出たら「インストール」（または「追加」）を押す</li>
            </ol>
            <h3>共有から曲を登録する</h3>
            <p>
              Android では、インストールしたあと、Apple Music・Spotify・YouTube Music
              の共有メニューに「Setlistic」が出ます。選ぶと、リンクが入った状態で登録画面が開きます（出ないときは、いったんアンインストールして入れ直してください）。
            </p>
            <p>
              iPhone は共有メニューに直接出せないため、ショートカットを使います。先に、Setlistic
              をホーム画面に追加しておいてください。
            </p>
            <ol>
              <li>
                iPhone で
                <a href={SHORTCUT_URL} target="_blank" rel="noopener noreferrer">
                  ショートカット「Setlisticに登録する」
                </a>
                を開き、「ショートカットを追加」を押す
              </li>
              <li>音楽アプリで曲の「共有」を押し、一覧から「Setlisticに登録する」を選ぶ</li>
              <li>Setlistic が開いたら、下の「＋」で登録画面を開き、「ペースト」を押す</li>
              <li>
                iPhone の確認が出たら「ペースト」を選ぶ。コピーしたリンクの曲の情報が読み込まれる
              </li>
            </ol>
          </HelpSection>

          <HelpSection {...sectionProps("pc")}>
            <p>
              PCでは、左から「メニュー」「絞り込み」「曲の一覧」「選んだ曲の詳細」が並ぶ画面になります。曲を選ぶと、画面を移らずに右側で確認・編集できます。曲をまとめて登録したり、タグを整理したりするのはPCが便利です。
            </p>
            <p>
              左のメニューは、上のボタンでアイコンだけの細い帯に閉じられます。もう一度押すと開きます。閉じたかどうかは、お使いの端末（ブラウザ）ごとに覚えます。
            </p>
            <p>
              スマホと同じGoogleアカウントでログインすれば、同じレパートリーが表示されます（データはアカウントに保存されます）。
            </p>
          </HelpSection>

          <HelpSection {...sectionProps("ai")}>
            <p>
              Claude などの MCP に対応した AI アプリに Setlistic
              をつなぐと、会話からレパートリーの曲を探したり、曲を登録したり、歌唱記録を残したりできます。
            </p>
            <h3>つなぎ方（Claude の場合）</h3>
            <ol>
              <li>Claude（Web・スマホ）の「設定」→「コネクタ」→「カスタムコネクタを追加」を開く</li>
              <li>
                URL に <code>https://setlistic.laplusdestiny.com/api/mcp</code> を入れて追加する
              </li>
              <li>Setlistic の画面が開くので、ログインして内容を確認し、「許可する」を押す</li>
            </ol>
            <h3>頼み方の例</h3>
            <ul>
              <li>「最近歌ってない十八番を3曲出して」</li>
              <li>
                「声出ししやすい曲から盛り上がる曲の順で、今度のカラオケ用のセットリストを作って」
              </li>
              <li>「この URL の曲を登録して『練習中』を付けて」</li>
              <li>「今の曲を、歌いやすさ 2 で記録して」</li>
            </ul>
            <h3>できること・できないこと</h3>
            <ul>
              <li>
                できること：曲やタグ・保存した検索を見る／今日歌っていない曲からランダムに選ぶ／URL
                から曲を登録する／タグを付け外しする／歌唱記録を残す／セットリストを作る・見る・曲を足す・並べ替える
              </li>
              <li>
                同じ曲かもしれない曲が登録済みのときは、登録する前に AI
                がお知らせします。「それでも登録して」と伝えると登録できます
              </li>
              <li>できないこと：曲やタグ・歌唱記録の削除、アカウントの操作はできません</li>
            </ul>
            <h3>接続をやめるとき</h3>
            <p>
              <Link href="/settings#apps">設定の「接続しているアプリ」</Link>
              から、いつでも接続を解除できます。あわせて、AI
              アプリ側の設定画面でもコネクタを削除しておくと安心です。
            </p>
          </HelpSection>

          <HelpSection {...sectionProps("data")}>
            <p>
              設定の「データ」から、曲・タグ・カスタム項目・歌唱記録・セットリストを書き出せます。
            </p>
            <ul>
              <li>
                <strong>JSON</strong>
                ：控え（バックアップ）用。別のアカウントへの取り込みにも使えます
              </li>
              <li>
                <strong>CSV</strong>
                ：表計算アプリで見るとき用。曲の一覧だけで、セットリストは入りません
              </li>
            </ul>
            <p>
              JSON の取り込みは「追加」だけです。今あるデータは消えず、同じ曲（Apple Music
              の曲IDが同じもの）は取り込みません。
            </p>
          </HelpSection>

          <HelpSection {...sectionProps("account")}>
            <h3>ログイン</h3>
            <p>
              Setlistic は招待制で、ログインは Google アカウントだけです。招待されたメールアドレスの
              Google アカウントでログインしてください。
            </p>
            <h3>ログインできないとき</h3>
            <ul>
              <li>
                「このGoogleアカウントでは利用できません」と出るときは、招待されたものとは別の
                Google
                アカウントでログインしようとしています。アカウントを切り替えるか、招待してくれた人に、使いたいアカウントのメールアドレスを伝えてください
              </li>
              <li>
                LINE などのアプリ内のブラウザでは、Google のログインができないことがあります。Safari
                や Chrome で開き直してください
              </li>
            </ul>
            <h3>退会・データの削除</h3>
            <p>
              設定の「アカウントの削除」から退会できます。登録した曲・タグ・歌唱記録など、すべてのデータが削除され、元に戻せません。残しておきたいときは、先に
              <a href={helpHref("data")}>JSON で書き出し</a>てください。
            </p>
          </HelpSection>

          <HelpSection {...sectionProps("contact")}>
            <p>不具合や要望は、招待時にお伝えした連絡先までお寄せください。</p>
          </HelpSection>

          <HelpSection {...sectionProps("releases")}>
            <p>いまのバージョンは v{currentVersion()} です。</p>
            {RELEASES.slice(0, RELEASES_OPEN_COUNT).map((r) => (
              <ReleaseEntry key={r.version} release={r} />
            ))}
            {RELEASES.length > RELEASES_OPEN_COUNT && (
              <details className={styles.olderReleases}>
                <summary>それより前の更新</summary>
                {RELEASES.slice(RELEASES_OPEN_COUNT).map((r) => (
                  <ReleaseEntry key={r.version} release={r} />
                ))}
              </details>
            )}
          </HelpSection>
        </article>
      </div>

      <p className={styles.back}>
        <Link href="/">Setlistic に戻る</Link>
      </p>
      <p className={styles.legal}>
        <Link href="/terms">利用規約</Link>
        <Link href="/privacy">プライバシーポリシー</Link>
      </p>
    </div>
  );
}
