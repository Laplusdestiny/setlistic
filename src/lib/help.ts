// ヘルプページ（/help）の場所と目次。チュートリアルや設定・エラー表示から節へ直接リンクする。

export const HELP_PATH = "/help";

/** ヘルプの節の id（URL の # に使う） */
export const HELP_SECTIONS = {
  trouble: "trouble",
  register: "register",
  services: "services",
  edit: "edit",
  tags: "tags",
  search: "search",
  random: "random",
  setlists: "setlists",
  homeScreen: "home-screen",
  pc: "pc",
  ai: "ai",
  data: "data",
  account: "account",
  contact: "contact",
  releases: "releases",
} as const;

export type HelpSection = keyof typeof HELP_SECTIONS;

export const helpHref = (section?: HelpSection) =>
  section ? `${HELP_PATH}#${HELP_SECTIONS[section]}` : HELP_PATH;

export type HelpTocItem = {
  id: HelpSection;
  label: string;
  /** スマホで閉じた見出しの下に出す、中身の手がかり */
  hint?: string;
};

/** 目次。本文の並び順と同じにする（いま読んでいる節を上から順に探すため） */
export const HELP_TOC: { label: string; items: HelpTocItem[] }[] = [
  { label: "困ったとき", items: [{ id: "trouble", label: "よくある困りごと" }] },
  {
    label: "基本の使い方",
    items: [
      {
        id: "register",
        label: "曲を登録する",
        hint: "共有リンク・対応サービス・まとめて登録",
      },
      {
        id: "edit",
        label: "曲の編集と歌唱記録",
        hint: "ジャケット画像・今日歌った！・振り返り・画像で共有・曲のリンク・削除",
      },
      { id: "tags", label: "タグを使う", hint: "付け方・名前の変更・統合・一括変更" },
      {
        id: "search",
        label: "曲を探す・ランダムに選ぶ",
        hint: "検索・絞り込み・条件の保存・今日の1曲",
      },
      {
        id: "setlists",
        label: "セットリストを使う",
        hint: "作成・並べ替え・当日の進み具合・複製",
      },
    ],
  },
  {
    label: "端末・AIとの連携",
    items: [
      {
        id: "homeScreen",
        label: "ホーム画面に追加する",
        hint: "iPhone・Android・共有から登録",
      },
      { id: "pc", label: "PCで使う", hint: "画面の見かた・スマホと同じデータを使う" },
      { id: "ai", label: "AIから使う", hint: "つなぎ方・頼み方の例・接続をやめる" },
    ],
  },
  {
    label: "そのほか",
    items: [
      { id: "data", label: "データの書き出し・取り込み", hint: "JSON・CSV" },
      { id: "account", label: "アカウント", hint: "ログインできないとき・退会" },
      { id: "contact", label: "お問い合わせ", hint: "不具合・要望の連絡先" },
      { id: "releases", label: "更新履歴", hint: "いまのバージョン・最近の変更" },
    ],
  },
];

/** 節の見出しが画面の上からこの位置より上に来たら、その節を読んでいるとみなす */
const READING_LINE = 120;

/**
 * いま読んでいる節の id。sections は本文の並び順で、top は画面の上端からの位置。
 * ページの末尾では短い節の見出しが上まで届かないので、リンク先の節（hash）が見えていればそれを、
 * 見えていなければ最後の節を返す。
 */
export function currentHelpSection(
  sections: { id: string; top: number }[],
  { atBottom, viewportHeight, hash }: { atBottom: boolean; viewportHeight: number; hash: string },
): string | null {
  if (sections.length === 0) return null;
  if (atBottom) {
    const target = sections.find((s) => s.id === hash);
    if (target && target.top >= 0 && target.top < viewportHeight) return target.id;
    return sections[sections.length - 1].id;
  }
  let current = sections[0].id;
  for (const s of sections) if (s.top <= READING_LINE) current = s.id;
  return current;
}
