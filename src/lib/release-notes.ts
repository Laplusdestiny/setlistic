// 更新履歴（ヘルプの「更新履歴」に表示する）。新しい順に並べる。
// 利用者に見える変更を入れる PR で、package.json の version とあわせて1件足す（.claude/skills/release-bump を参照）。
// 書き方：PR の技術的な説明ではなく、利用者向けの言葉で「〜できるようにしました」「〜を直しました」と書く。

export type ReleaseChangeKind = "feature" | "change" | "fix";

export type ReleaseChange = { kind: ReleaseChangeKind; text: string };

export type Release = {
  /** semver（x.y.z）。package.json の version と最新のものをそろえる */
  version: string;
  /** YYYY-MM-DD（バージョンを上げた日） */
  date: string;
  /** 見出しに添える一言（任意） */
  title?: string;
  changes: ReleaseChange[];
};

export const RELEASE_KIND_LABELS: Record<ReleaseChangeKind, string> = {
  feature: "新機能",
  change: "変更",
  fix: "不具合の修正",
};

const KIND_ORDER: ReleaseChangeKind[] = ["feature", "change", "fix"];

export const RELEASES: Release[] = [
  {
    version: "0.25.1",
    date: "2027-01-03",
    changes: [
      {
        kind: "fix",
        text: "1日のまとめの画像で、手入力で登録した曲があると、合計時間の曲数が歌った曲数と食い違って見えていたのを直しました",
      },
    ],
  },
  {
    version: "0.25.0",
    date: "2027-01-02",
    changes: [
      {
        kind: "feature",
        text: "カラオケに行った日のまとめを、1枚の画像にして SNS などに共有できるようにしました。歌った曲や合計時間、歌いやすさ・ジャンル・タグの内訳が入り、一言も書き添えられます。振り返りの「1日のまとめを画像にして共有」から開けます",
      },
    ],
  },
  {
    version: "0.24.0",
    date: "2027-01-01",
    changes: [
      {
        kind: "feature",
        text: "パソコンや iPad で、左のメニューをアイコンだけの細い帯に閉じられるようにしました。閉じたかどうかは端末ごとに覚えます",
      },
      {
        kind: "change",
        text: "左のメニューの各項目に、アイコンを付けました",
      },
    ],
  },
  {
    version: "0.23.0",
    date: "2026-12-31",
    changes: [
      {
        kind: "change",
        text: "ヘルプを見やすくしました。スマホでは見出しを押すと中身が開き、パソコンや iPad では、横の目次でいま読んでいるところが分かります",
      },
      {
        kind: "change",
        text: "ヘルプの「曲の編集と歌唱記録」に、曲の画面・「今日歌った！」・振り返りの説明をまとめました",
      },
    ],
  },
  {
    version: "0.22.1",
    date: "2026-12-31",
    changes: [
      {
        kind: "fix",
        text: "ヘルプの、ジャケット画像・AIでできること・データの書き出しなどの説明を、いまの画面に合わせて直しました",
      },
      {
        kind: "fix",
        text: "登録した曲の一覧の呼び名に「セトリ」と「レパートリー」が混ざっていたのを、「レパートリー」にそろえました",
      },
    ],
  },
  {
    version: "0.22.0",
    date: "2026-12-30",
    changes: [
      {
        kind: "change",
        text: "パソコンや iPad で、「レパートリー」の見出しの横に出ていた曲数をなくしました。曲数は、一覧のすぐ上で見られます",
      },
      {
        kind: "fix",
        text: "iPad を縦向きにしたとき、「レパートリー」の見出しが1文字ずつ縦に並んでしまうのを直しました。検索欄は見出しの下に広く表示します",
      },
    ],
  },
  {
    version: "0.21.0",
    date: "2026-12-27",
    changes: [
      {
        kind: "feature",
        text: "別のアルバムに入っている同じ曲を登録しようとしたとき、「同じ曲かもしれません」と登録済みの曲をお知らせするようにしました。別のバージョンなどで両方残したいときは、そのまま登録できます",
      },
    ],
  },
  {
    version: "0.20.1",
    date: "2026-12-26",
    changes: [
      {
        kind: "fix",
        text: "スマホで、レパートリーの「SET LIST」の見出しが窮屈に改行されていたのを直しました。「セットリストにする」は、検索・絞り込みをしたときに「○曲が見つかりました」の枠に出ます",
      },
    ],
  },
  {
    version: "0.20.0",
    date: "2026-12-25",
    changes: [
      {
        kind: "feature",
        text: "曲の画面のアーティスト名と、振り返りの「アーティスト別」から、そのアーティストの曲の一覧を開けるようにしました",
      },
    ],
  },
  {
    version: "0.19.0",
    date: "2026-12-19",
    changes: [
      {
        kind: "feature",
        text: "曲の詳細画面・レパートリーの検索結果・ランダム選曲の結果・タグの一括変更画面・セットリスト一覧の「曲をまとめて追加」から、既存のセットリストへの追加や新しいセットリストの作成ができるようにしました（検索結果からランダムに指定曲数を選んで作ることもできます）",
      },
      {
        kind: "feature",
        text: "Claude などの AI アプリから、セットリストの一覧・詳細（歌いやすさの流れを含む）の確認、作成、曲の追加、曲順の並べ替えができるようにしました",
      },
    ],
  },
  {
    version: "0.18.0",
    date: "2026-12-19",
    changes: [
      {
        kind: "feature",
        text: "歌う順番をまとめて管理できる「セットリスト」を追加しました。曲の追加やドラッグ・↑↓ボタンでの並べ替え、歌いやすさの流れの確認、歌い済みチェックと「今日歌った！」の連動、複製・アーカイブ、データの書き出し・取り込みに対応しています",
      },
      {
        kind: "change",
        text: "ホームの全曲一覧の呼び名を「レパートリー」に改め、スマホの下部タブバーからセットリストを直接開けるようにしました",
      },
    ],
  },
  {
    version: "0.17.1",
    date: "2026-12-13",
    changes: [
      {
        kind: "feature",
        text: "設定画面に「接続しているアプリ」を追加し、接続を許可した AI アプリの確認と接続の解除ができるようにしました",
      },
    ],
  },
  {
    version: "0.17.0",
    date: "2026-12-11",
    changes: [
      {
        kind: "feature",
        text: "Claude などの AI アプリから、Setlistic の曲を探したり登録したりできるようにしました（詳しくはヘルプの「AIから使う」を見てください）",
      },
    ],
  },
  {
    version: "0.16.1",
    date: "2026-12-07",
    changes: [
      {
        kind: "change",
        text: "削除やタグ統合などの確認画面を、ブラウザのポップアップではなくアプリ内のダイアログに統一しました",
      },
      {
        kind: "change",
        text: "ボタン・入力欄・通知・読み込み中の表示や文字の書体、タグの「#」・「キャンセル」などの表記を画面全体でそろえました",
      },
      {
        kind: "fix",
        text: "PC で「振り返り」「検索」「曲の詳細」画面を開いたときに不要な戻るボタンが出ていたのを直しました",
      },
      {
        kind: "fix",
        text: "セトリの読み込み中に不要な曲番号が出ていた点や、一部の画面でボタンが押しづらかった・画面の端に重なりやすかった箇所を直しました",
      },
    ],
  },
  {
    version: "0.16.0",
    date: "2026-11-28",
    changes: [
      {
        kind: "feature",
        text: "振り返りで、「今日」や、開始日と終了日を指定した期間で集計できるようにしました",
      },
      {
        kind: "change",
        text: "「ランダムに1曲」で、今日すでに歌った曲は選ばないようにしました",
      },
    ],
  },
  {
    version: "0.15.0",
    date: "2026-11-26",
    changes: [
      {
        kind: "feature",
        text: "「今日歌った！」を記録したとき、その曲に「練習中」「歌いたい」のタグが付いていれば、「歌える」に付け替えるかを聞くようにしました",
      },
    ],
  },
  {
    version: "0.14.0",
    date: "2026-11-24",
    changes: [
      {
        kind: "change",
        text: "まとめて登録で、曲の情報の取得とセトリへの追加の進み具合を、バーで表示するようにしました",
      },
    ],
  },
  {
    version: "0.13.0",
    date: "2026-11-23",
    changes: [
      {
        kind: "feature",
        text: "スマホのセトリで下へスクロールしているあいだ、下のタブバーの「セトリ」が「上へ」に替わり、押すといちばん上へ戻れるようにしました",
      },
    ],
  },
  {
    version: "0.12.1",
    date: "2026-11-22",
    changes: [
      {
        kind: "fix",
        text: "「ランダムに1曲」で、最初の1回だけ外側に青い枠が出ていたのを直しました。あわせて、PC で「もう一回」を押したあと、Enter キーで演出を飛ばせなかったのも直しました",
      },
    ],
  },
  {
    version: "0.12.0",
    date: "2026-11-21",
    changes: [
      {
        kind: "change",
        text: "検索した結果から曲を開いたとき、「戻る」で検索結果に戻るようにしました",
      },
      {
        kind: "change",
        text: "iPhone のホーム画面から開くたびに出ていた「コピーしたURLから登録」の帯をやめました。ショートカットで開いたときは、「＋」の登録画面で「ペースト」を押すと、そのまま曲の情報を読み込みます",
      },
    ],
  },
  {
    version: "0.11.1",
    date: "2026-11-13",
    changes: [
      {
        kind: "fix",
        text: "セトリの検索欄で、一度検索した語を消して入力し直すときなどに、入力中の文字が消えたり変換が途中で切れたりしていたのを直しました",
      },
    ],
  },
  {
    version: "0.11.0",
    date: "2026-11-13",
    changes: [
      {
        kind: "feature",
        text: "曲の画面に、ジャケット画像を表示するようにしました。画像の下の「Apple Musicで聴く」のバッジから、その曲を Apple Music で開けます（手入力で登録した曲など、画像が無い曲には出ません）",
      },
      {
        kind: "change",
        text: "どの画面がよく使われているかを知るために、画面の表示回数の集計を始めました。Cookie は使わず、個人やアカウントとは結び付けません。あわせてプライバシーポリシーを更新しました",
      },
    ],
  },
  {
    version: "0.10.0",
    date: "2026-11-08",
    changes: [
      {
        kind: "feature",
        text: "iPhone でも、ショートカットを使うと、音楽アプリの共有から曲を登録できるようにしました（ヘルプからショートカットを追加できます）",
      },
      {
        kind: "feature",
        text: "Android でホーム画面に追加（インストール）すると、共有メニューから Setlistic を選んで登録画面を開けるようにしました",
      },
    ],
  },
  {
    version: "0.9.1",
    date: "2026-11-07",
    changes: [
      {
        kind: "fix",
        text: "YouTube Music のリンクから登録するとき、アーティスト名が英語の表記で取れてしまい、Apple Music の曲が見つからないことが多かったのを直しました",
      },
    ],
  },
  {
    version: "0.9.0",
    date: "2026-11-06",
    changes: [
      {
        kind: "change",
        text: "Spotify・YouTube Music から登録した曲は、曲の画面のボタンが「Spotifyで開く」「YouTube Musicで開く」になり、登録したときのリンクの曲を開けるようにしました",
      },
      {
        kind: "feature",
        text: "曲の編集画面の「曲のリンク」から、曲を開くリンクを別のサービスの URL に変えられるようにしました",
      },
    ],
  },
  {
    version: "0.8.0",
    date: "2026-10-24",
    changes: [
      {
        kind: "feature",
        text: "歌唱記録を振り返るページを追加しました。今月・今年・全期間ごとに、歌った回数や曲数、月ごとの推移、よく歌った曲、しばらく歌っていない曲を確かめられます。スマホはセトリ右上のグラフのアイコンから、PC は左のメニューの「振り返り」から開けます",
      },
    ],
  },
  {
    version: "0.7.0",
    date: "2026-10-24",
    changes: [{ kind: "feature", text: "ヘルプに、この更新履歴を載せました" }],
  },
  {
    version: "0.6.0",
    date: "2026-10-19",
    changes: [
      {
        kind: "feature",
        text: "タグ管理で、タグをドラッグして並べ替えられるようにしました。スマホでは長押ししてから動かします。別のグループへ動かすと、そのグループへ移ります",
      },
    ],
  },
  {
    version: "0.5.0",
    date: "2026-10-18",
    changes: [
      {
        kind: "feature",
        text: "初めてログインしたときに、使い方を案内するチュートリアルを出すようにしました。設定からいつでも見返せます",
      },
      { kind: "feature", text: "このヘルプページを追加しました" },
      {
        kind: "change",
        text: "公開URLを setlistic.laplusdestiny.com に変えました。前のURLを開いても新しいURLへ自動で移ります",
      },
    ],
  },
  {
    version: "0.4.0",
    date: "2026-10-16",
    changes: [
      {
        kind: "feature",
        text: "「ランダム」で1曲選ぶとき、スロットのように曲名が回って止まる演出を出すようにしました。「もう一回」で選び直せます。端末で動きを減らす設定にしていると、演出なしで結果だけを出します",
      },
    ],
  },
  {
    version: "0.3.1",
    date: "2026-10-15",
    changes: [
      {
        kind: "fix",
        text: "曲を追加したあとに登録画面を開き直すと、前の曲の確認画面が残っていた問題を直しました",
      },
    ],
  },
  {
    version: "0.3.0",
    date: "2026-10-13",
    changes: [
      {
        kind: "feature",
        text: "セトリを読み込んでいるあいだ、真っ白な画面ではなく、アイコンとセトリの形をした仮の表示を出すようにしました",
      },
      { kind: "fix", text: "iPhone で、歌唱記録の日付欄が右にはみ出ていたのを直しました" },
      {
        kind: "fix",
        text: "Android で、並び替えメニューがタグの下に隠れて押せなかったのを直しました",
      },
      { kind: "fix", text: "ログイン画面の説明文が、語の途中で改行されていたのを直しました" },
    ],
  },
  {
    version: "0.2.0",
    date: "2026-10-12",
    changes: [
      {
        kind: "feature",
        text: "Spotify と YouTube Music の共有URLから曲を登録できるようにしました",
      },
      {
        kind: "feature",
        text: "カラオケ機種のタグ（DAM・JOYSOUND）を、タグ管理のボタンからまとめて作れるようにしました",
      },
      { kind: "feature", text: "タグ管理の画面から、新しいグループをその場で作れるようにしました" },
      {
        kind: "feature",
        text: "LINE や X でリンクを共有したときに、サイトの説明と画像が出るようにしました",
      },
    ],
  },
  {
    version: "0.1.0",
    date: "2026-10-12",
    title: "最初の公開",
    changes: [
      { kind: "feature", text: "Google アカウントでのログイン（招待制）" },
      {
        kind: "feature",
        text: "曲の登録：Apple Music の共有URL、曲名での検索、手入力、まとめて登録",
      },
      {
        kind: "feature",
        text: "セトリ（曲の一覧）・曲の詳細・編集、「今日歌った！」で歌った記録を残す",
      },
      { kind: "feature", text: "検索・絞り込み・並べ替え・ランダム" },
      {
        kind: "feature",
        text: "タグ：入力中に過去のタグを候補に出す、グループ分け、複数の曲のタグをまとめて変える",
      },
      { kind: "feature", text: "データの書き出し（JSON・CSV）と取り込み、アカウントの削除" },
      { kind: "feature", text: "ホーム画面に追加して、アプリのように使える" },
      { kind: "feature", text: "登録できる曲は1人2,000曲まで" },
    ],
  },
];

/** 最初から開いて見せる件数。それより古いものは畳む */
export const RELEASES_OPEN_COUNT = 3;

export const currentVersion = () => RELEASES[0].version;

/** 変更を種類ごと（新機能 → 変更 → 修正）にまとめる。空の種類は出さない */
export function groupReleaseChanges(release: Release) {
  return KIND_ORDER.map((kind) => ({
    kind,
    label: RELEASE_KIND_LABELS[kind],
    items: release.changes.filter((c) => c.kind === kind).map((c) => c.text),
  })).filter((g) => g.items.length > 0);
}

/** "1.2.3" を比較用の数の組にする。形が違えば null */
export function parseVersion(version: string): [number, number, number] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** a が b より新しければ正、古ければ負、同じなら0 */
export function compareVersions(a: string, b: string) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) throw new Error(`バージョンの形が違います: ${a} / ${b}`);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}
