# 引き継ぎ書：Issue #61 AI から Setlistic を操作するリモート MCP サーバー

この文書だけ読めば実装を始められるように書いている。作業する前に、リポジトリ直下の `CLAUDE.md`（開発ルール）と `AGENTS.md` も必ず読むこと。迷ったら Issue #61（コメントの決定事項を含む）が正。

- Issue：https://github.com/Laplusdestiny/setlistic/issues/61
- 作成：2026-12-06（計画はオーナーの承認済み）
- 後回しにした機能：#70（キー・メモの編集ツール）、#71（接続しているアプリの一覧と解除）。今回は作らない

---

## 1. 目的

カラオケ店でスマホの Claude アプリなどから「最近歌ってない十八番を3曲出して」「この URL の曲を登録して『練習中』を付けて」「今の曲を記録して」と頼めるようにする。

- スマホから使うので CLI ではなく **リモート MCP サーバー（Streamable HTTP）** を、既存の Next.js アプリの中（`/api/mcp`）に作る
- 認証は **Supabase Auth の OAuth 2.1 サーバー**（Issue のコメントで決定済み。API キー方式・認証なしは採らない）

## 2. 決定事項（変えないこと）

| 項目 | 決定 |
| --- | --- |
| 置き場所 | Next.js の Route Handler（`src/app/api/[transport]/route.ts` → `/api/mcp`） |
| 認証 | Supabase の OAuth 2.1 サーバー＋動的クライアント登録。同意画面は Setlistic 側の `/oauth/consent` |
| データの読み書き | **Bearer トークンで作った Supabase クライアント**で行い、RLS を効かせる。**サービスロールキーは使わない** |
| 接続元 | MCP に対応したアプリなら何でも（Claude・ChatGPT など）。同意画面でアプリ名と戻り先を見せて本人が判断する |
| ツール | 下の 8 個（Issue の 7 個＋歌唱記録）。削除・アカウント操作など破壊的な操作は出さない |
| ジャケット画像 | ツールの結果に `artwork_url` を含めない（曲の詳細画面だけに出すルール） |
| PR の分け方 | ①下ごしらえ ②OAuth・MCP 本体 ③ヘルプ・更新履歴 の 3 つ |

## 3. 調べて分かっていること（前提）

### Supabase の OAuth 2.1 サーバー
- 公開ベータ。全プランで追加料金なし（使った人は月間アクティブユーザー数に数える）
- OAuth クライアントに発行されるアクセストークンは **通常のユーザー JWT**：`sub`＝ユーザー ID、`role`＝`authenticated`、`aud`＝`authenticated`、`iss`＝`https://<project-ref>.supabase.co/auth/v1`、加えて `client_id`。有効期限は 1 時間、リフレッシュトークンあり（更新はクライアント側の仕事）
- スコープは `openid` `email` `profile` `phone` だけ（独自スコープは無い）。どのスコープでもユーザーのデータ全体に触れる
- 利用者は `Site URL + 認可パス?authorization_id=<id>` に送られてくる。認可サーバーの URL は `https://<project-ref>.supabase.co/auth/v1`
- 同意画面の API（`@supabase/supabase-js` 2.117.3 に入っている。ログイン中のユーザーの Cookie のクライアントで呼ぶ）：
  - `supabase.auth.oauth.getAuthorizationDetails(authorizationId)`：`client.name`・`redirect_uri`・`scope`（空白区切りの文字列）など。**`authorization_id` が無ければ同意済み**なので `redirect_url` へ移る
  - `supabase.auth.oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })` / `denyAuthorization(...)`：`data.redirect_url` が返るので、そこへ移る（サーバーで呼ぶので自動移動はさせない）
- トークンの検証は `supabase.auth.getClaims(jwt)`。**署名鍵が非対称（RS256/ES256）なら JWKS でローカルに検証できる**。HS256 のままだと毎回 Auth サーバーに問い合わせる（動くが遅い）→ 運用手順で確認する
- 参考：https://supabase.com/docs/guides/auth/oauth-server ・ https://supabase.com/docs/guides/auth/oauth-server/getting-started ・ https://supabase.com/docs/guides/auth/oauth-server/oauth-flows ・ https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication

### MCP ライブラリ
- `mcp-handler`（Vercel、2.5.0、Next.js 13 以上・Node 20 以上）＋ 必須の peer `@modelcontextprotocol/server`（MCP 公式 SDK v2、2.4.0、zod v4）
  - `createMcpHandler`（ツールの登録）、`withMcpAuth`（Bearer の検証。失敗時の 401＋`WWW-Authenticate` もライブラリが返す）、`protectedResourceHandler` と `metadataCorsOptionsRequestHandler`（`/.well-known/oauth-protected-resource`）がある
  - **Next.js 16 で動くかは明記されていない** → PR② の最初に確かめる（後述）
  - API の細部（`registerTool` の引数の形など）は、入れた版の README（`node_modules/mcp-handler/README.md`）と型を見て合わせること。この文書のコードは形のスケッチ
- 参考：https://github.com/vercel/mcp-handler

### このリポジトリの事情
- 曲の登録（`register`）と URL からの取得（`lookupOne`・`lookupExternal`・`findDuplicates`・`findSourceDuplicate`）は `src/app/(app)/add/actions.ts`（先頭に `"use server"`）の**非公開関数**。このファイルから export すると、画面から呼べる Server Action になってしまう → PR① で `src/lib` に移す
- 再利用できる処理（どれも Supabase クライアントを引数に取る）：
  - `src/lib/songs/queries.ts`：`searchSongs`・`getSong`・`getSingState`・`listTagsWithCount`・`listSavedSearches`・`listCustomFields`
  - `src/lib/search/conditions.ts`：`normalizeConditions`・`EMPTY_CONDITIONS`・`pickRandom`
  - `src/lib/songs/bulk-tags.ts`：`toBulkTagPayload`（タグの付け外しの検証）→ RPC `bulk_edit_song_tags`
  - `src/lib/songs/sing-log.ts`：`toSingLogPayload`（歌唱記録の検証）→ `sing_logs` へ insert（`src/app/(app)/songs/actions.ts` の `recordSingAction` と同じ）
  - `src/lib/format.ts`：`todayJst`（日本時間の今日）
  - `src/lib/site.ts`：`SITE_ORIGIN`（`https://setlistic.laplusdestiny.com`）
  - `src/lib/supabase/env.ts`：`supabaseEnv()`（URL と公開キー）
- 認証の入口は `requireUser()`（`src/lib/supabase/user.ts`、Cookie の JWT）。ログイン前に開ける道は `src/lib/auth/paths.ts` の `PUBLIC_PATHS`。それ以外は `src/proxy.ts` が `/login?next=…` に送る（ログイン後はクエリ付きで元の URL に戻る仕組みがある）
- Next.js 16（**Cache Components が有効**）。コードを書く前に `node_modules/next/dist/docs/` の該当ガイドを読む
  - 落とし穴（#68 で実際に起きた）：ページで **`searchParams`・`cookies()`・`headers()` を読む前に `new Date()`（`todayJst()` など）を呼ぶと、ビルドの事前描画で止まる**。リクエストの値を先に読む。ページは `Suspense` で包んだ Loader で読む（`src/app/welcome/page.tsx` が手本）
- テスト：Vitest。Supabase は `src/test/fake-supabase.ts` の `fakeSupabase()` で差し替える。DB・RLS は使い捨て Postgres で `src/db/rls.test.ts`

## 4. 作業の進め方（共通）

- ブランチを PR ごとに切る：`refactor/issue-61-register-lib`、`feat/issue-61-mcp-server`、`docs/issue-61-mcp-help`（いずれも最新の `main` から）
- コミットは Conventional Commits の接頭辞＋日本語の要約（例：`refactor: 曲の取得・登録処理を lib に移す`）。コード中のコメント・PR の本文も日本語
- PR はドラフトで出す。最後の PR③ の本文に `Closes #61`（①②は「#61 の一部」と書く）
- PR を出す前に、CI と同じ内容を通す：
  ```bash
  npm ci
  npm run lint && npm run typecheck && npm run format:check
  npx vitest run --coverage --maxWorkers=2   # 負荷で時間切れが出る環境では並列を絞る
  NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=dummy npm run build
  ```
- DB のテストも流すとき（Docker が使えるなら `CLAUDE.md` の手順、無ければ apt の Postgres）：
  ```bash
  initdb -D /tmp/pgdata -U postgres --auth=trust -E UTF8 --locale=C.UTF-8   # UTF8 必須（NFKC の normalize）
  pg_ctl -D /tmp/pgdata -o "-p 54329 -k /tmp -c fsync=off -c synchronous_commit=off -c full_page_writes=off" start
  TEST_DATABASE_URL=postgres://postgres@localhost:54329/postgres npx vitest run src/db/rls.test.ts
  ```
  （fsync を切らないとディスクが遅い環境で準備処理が 10 秒の時間切れになる）
- カバレッジは約 99% を保っている。新しいファイルにはテストを付ける
- バージョン：①は据え置き（利用者に見えない）。②も、ヘルプに載せるまでは利用者に見えないので据え置きでよい。③で `.claude/skills/release-bump/SKILL.md` の手順に沿って minor を上げ、`src/lib/release-notes.ts` に利用者向けの 1 行を足す

---

## 5. PR① 下ごしらえ：取得・登録の処理を lib に移す

利用者に見える変更なし。**外から見た動きを一切変えない**こと。

### やること
1. `src/lib/songs/register.ts` を新しく作り、`src/app/(app)/add/actions.ts` から次を移す（中身は今のまま。`Client` の型も移す）：
   - `findDuplicates(supabase, trackIds)`（export する。`searchSongsAction` でも使う）
   - `findSourceDuplicate`、`lookupExternal`、`SOURCE_ERRORS`（非公開でよい）
   - `lookupOne` → **`lookupSong(supabase, input)`** として export
   - `register` → **`registerSong(supabase, raw)`** として export。`UNIQUE_VIOLATION`・`LIMIT_EXCEEDED` の定数も移す
   - 型 `LookupResult`・`SaveResult`・`Candidate`・`DuplicateInfo` は今 `src/app/(app)/add/types.ts` にある。lib から app を import しない形にしたいので、**これらの型も `src/lib/songs/register.ts`（または `src/lib/songs/types.ts`）に移し、`add/types.ts` からは re-export** する（画面側の import を壊さない）
2. `add/actions.ts` は `requireUser()` → lib の関数を呼ぶだけにする：
   - `lookupFromUrl(input)` → `lookupSong(supabase, String(input ?? "").slice(0, 2000))`
   - `saveSongAction(raw)` → `registerSong(supabase, raw)`
   - `saveBulkItemAction` → 中で `registerSong` を呼ぶ（結果の変換は今のまま）
   - `searchSongsAction` → `findDuplicates` を lib から import
3. テスト：
   - `src/app/(app)/add/actions.test.ts` のうち取得・登録の中身を確かめているものを `src/lib/songs/register.test.ts` に移す（`fakeSupabase` と、`lookupTrack`・`resolveExternal`・`searchTracks` のモックはそのまま使える）
   - `actions.test.ts` には「ログインを確かめてから lib を呼び、結果をそのまま返す」ことのテストを残す
   - `AddSong.test.tsx`・`AddSongExternal.test.tsx` は `./actions` をモックしているので、変更なしで通るはず

### 完了の条件
- `git diff` が「移動」と「呼び出しの付け替え」だけ（ロジックの変更なし）
- 全テスト・ビルドが通る。カバレッジが下がらない

---

## 6. PR② OAuth・MCP 本体

### 6.0 最初に：ライブラリが Next.js 16 で動くか確かめる（スパイク）
1. `npm install mcp-handler @modelcontextprotocol/server zod`（zod は今は間接依存なので直接にする。`@modelcontextprotocol/server` が要求する v4 に合わせる）
2. `src/app/api/[transport]/route.ts` に、認証なしで `ping` ツール 1 個だけの最小のハンドラを作り、`npm run build` と `npm run dev` で `POST /api/mcp` に `initialize` → `tools/list` → `tools/call` を送って応答を確かめる（`npx @modelcontextprotocol/inspector` でもよい）
3. 動かないときは、`mcp-handler` をやめて公式 SDK の Web 標準のトランスポート（Request/Response を受け取るもの）を Route Handler から直接使う。どちらにしたかと理由を PR の本文に書く
4. 確認できたら、認証なしの `ping` は消す（**認証なしの MCP エンドポイントを残さない**）

### 6.1 Bearer トークンの検証：`src/lib/supabase/bearer.ts`（新規）
```ts
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/** Authorization: Bearer <JWT> から、そのトークンで動く（RLS が効く）クライアントを作る。不正なら null */
export async function clientFromBearer(token: string | null | undefined) {
  if (!token) return null;
  const { url, key } = supabaseEnv();
  const supabase = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.auth.getClaims(token); // 署名と期限を検証する
  const sub = data?.claims?.sub;
  if (error || typeof sub !== "string") return null;
  return { supabase, userId: sub, clientId: (data.claims as { client_id?: string }).client_id ?? null };
}
```
- テスト：正しいトークン・期限切れ・署名違い（`getClaims` がエラー）・空の値で null になること（`@supabase/supabase-js` をモック）

### 6.2 認可サーバーの案内：`src/app/.well-known/oauth-protected-resource/route.ts`
- `protectedResourceHandler({ authServerUrls: [`${supabaseEnv().url}/auth/v1`] })` を `GET`、`metadataCorsOptionsRequestHandler()` を `OPTIONS` として export
- 返す JSON の `resource` が **`${SITE_ORIGIN}/api/mcp`** になることを確かめる（ずれると MCP クライアントが接続できない。プレビュー環境ではリクエストのホストに合わせるか、ライブラリのオプションで渡す）
- `.well-known` のフォルダが App Router で配信されることを、ビルド後に `curl` で確かめる
- 新しい環境変数は要らない（`NEXT_PUBLIC_SUPABASE_URL` から作る）

### 6.3 ログイン前に開ける道を足す：`src/lib/auth/paths.ts`
- `PUBLIC_PATHS` に `"/api/mcp"` と `"/.well-known"` を足す（proxy が `/login` に転送しないように。MCP ルートは自分で 401 を返す）
- `/oauth/consent` は足さない（ログインが必要。未ログインなら proxy が `/login?next=/oauth/consent?authorization_id=…` に送り、ログイン後に戻る）
- テスト：`src/lib/auth/paths.test.ts`（あれば）に追記

### 6.4 同意画面：`src/app/oauth/consent/`
- `page.tsx`（`Suspense` ＋ Loader。`/welcome` と同じく、アプリの外枠（サイドバー）なしの単独ページ）
  1. `searchParams` の `authorization_id` を読む（無ければ「リンクが正しくありません」）
  2. `requireUser()` で Cookie のクライアントを得る
  3. `supabase.auth.oauth.getAuthorizationDetails(id)`。エラー・期限切れなら案内（「もう一度、AI アプリから接続し直してください」）
  4. 結果に `authorization_id` が無ければ（同意済み）`redirect(details.redirect_url)`
  5. 画面に出すもの：
     - 見出し「〇〇（`client.name`）に Setlistic へのアクセスを許可しますか？」
     - 戻り先のホスト名（`new URL(redirect_uri).host`）。「心当たりのないアプリなら許可しないでください」
     - できること：セトリの曲・タグ・保存した検索を見る／URL から曲を登録する／タグを付け外しする／歌唱記録を残す。**曲やタグの削除、アカウントの操作はできません**
     - ログイン中のアカウント（JWT の `email` があれば）
     - ボタン「許可する」「許可しない」
- `actions.ts`（Server Actions）：`approveConsentAction(id)` / `denyConsentAction(id)` → `requireUser()` → `approveAuthorization(id, { skipBrowserRedirect: true })` / `denyAuthorization(...)` → 返った `redirect_url` へ `redirect()`。失敗したら画面にメッセージ
- 見た目：`docs/design-system.md` のトークンと既存の部品（`src/components/form.module.css` など）に合わせる。ボタンの押せる大きさは 44px 以上
- テスト：同意済みなら移動、許可・拒否で `redirect_url` へ、取得失敗・`authorization_id` なしの案内

### 6.5 MCP ルート：`src/app/api/[transport]/route.ts`
```ts
// 形のスケッチ。引数の形は mcp-handler の README・型に合わせる
const handler = createMcpHandler(
  (server) => registerSetlisticTools(server), // 6.6 のツールを登録
  { serverInfo: { name: "setlistic", version: "<package.json の version>" } },
  { basePath: "/api", maxDuration: 60 },
);

const verifyToken = async (_req: Request, bearer?: string) => {
  const auth = await clientFromBearer(bearer);
  if (!auth) return undefined;
  return { token: bearer!, clientId: auth.clientId ?? "", scopes: [], extra: { userId: auth.userId } };
};

const authed = withMcpAuth(handler, verifyToken, {
  required: true,
  resourceMetadataPath: "/.well-known/oauth-protected-resource",
});
export { authed as GET, authed as POST, authed as DELETE };
```
- 各ツールの中では、`extra.authInfo.token` からもう一度 `clientFromBearer` でクライアントを作る（または verifyToken で作ったものを受け渡す仕組みがあればそれを使う）。**ツールはこのクライアント以外で DB に触れない**

### 6.6 ツール：`src/lib/mcp/tools.ts`（＋必要なら `src/lib/mcp/format.ts`）
各ツールを「入力の zod スキーマ」と「`(supabase, input) => Promise<結果>`」に分け、ルートの登録関数から呼ぶ。ツールの `description` は日本語で、何ができて何ができないかを書く。結果は「短い要約の文」＋「AI が読みやすい JSON（曲 ID・曲名・アーティスト・キー・タグ・最後に歌った日・歌った回数）」。**`artwork_url` は含めない**。

| ツール | 入力（すべて任意の項目は既定を書く） | 中身 |
| --- | --- | --- |
| `search_songs` | `query?`（キーワード）、`include_tags?`（タグ名の配列）、`tag_mode?`（`and`/`or`、既定 and）、`exclude_tags?`、`sort?`（既存の並び順のキー）、`limit?`（1〜50、既定 20） | タグ名を `listTagsWithCount` で ID に引き（見つからない名前は結果に「見つからなかったタグ」として返す）、`normalizeConditions` に通して `searchSongs(supabase, conditions, sort)`。先頭 `limit` 件 |
| `get_song` | `song_id`（UUID） | `getSong`＋`getSingState`（最近の歌唱記録）＋`listCustomFields`（項目 ID を項目名に置き換える。非表示の項目は出さない）。無ければ「見つかりません」 |
| `list_tags` | なし | `listTagsWithCount`（タグ名・グループ名・曲数・別名） |
| `list_saved_searches` | なし | `listSavedSearches`（名前と条件の要約） |
| `random_songs` | `search_songs` と同じ条件＋`count?`（1〜10、既定 3） | 検索結果から、**今日（`todayJst()`）歌った曲を除いて**（#67 と同じ）`pickRandom` を重複なく `count` 回。全部歌っていたらそう伝える |
| `add_song_from_url` | `url`（共有テキスト可）、`tags?`（付けるタグ名） | `lookupSong`（PR①）。`status: "ok"` で重複が無く、Apple Music で確信あり（または Apple Music の URL）なら `registerSong(supabase, { draft, songKey: 0, memo: "", tagIds, newTags })`。タグ名は既存タグなら ID、無ければ `newTags` に。重複・曲数上限・要確認（候補を返し、登録はしない）・見つからない・取得失敗をそれぞれ文で返す |
| `update_song_tags` | `song_id`、`add?`（タグ名）、`remove?`（タグ名） | タグ名を ID に引き（`add` の無いものは新規）、`toBulkTagPayload({ songIds: [id], addTagIds, newTags, removeTagIds })` → RPC `bulk_edit_song_tags`。結果として変更後のタグを返す |
| `record_sing` | `song_id`、`sung_at?`（YYYY-MM-DD、既定は今日）、`ease?`（1〜5）、`note?` | `toSingLogPayload(raw, todayJst())` → `sing_logs` に insert（`user_id` は `clientFromBearer` の `userId`）→ `getSingState` で回数を返す |

- 入力の検証は zod とあわせて、**既存の検証関数（`normalizeConditions`・`toBulkTagPayload`・`toSingLogPayload`・`toRegisterPayload`）を必ず通す**（DB 関数の前提を崩さない）
- 「練習中」「歌いたい」→「歌える」の付け替え（#65）は画面の機能。ツールでは `update_song_tags` で AI が明示的に行う

### 6.7 テスト（PR②）
- `src/lib/mcp/tools.test.ts`：各ツールを `fakeSupabase` で。入力の境界（limit・count の範囲、存在しないタグ名、UUID でない ID）、`artwork_url` を含まないこと、`random_songs` が今日歌った曲を除くこと、`add_song_from_url` の各結果
- ルートの結合テスト：Route Handler の `POST` に JSON-RPC の `initialize` → `tools/list` → `tools/call` を送る。**トークンなし・不正なトークンは 401 と `WWW-Authenticate`（`resource_metadata` を含む）**、正しいトークン（`clientFromBearer` をモック）でツールが動くこと
- `src/db/rls.test.ts`：ツールが使う RPC（`search_songs`・`register_song`・`bulk_edit_song_tags`）と `sing_logs` で、**JWT の `sub` が違えば他人の曲・タグ・記録に触れない**ことを確認（既存のテストの `as(userId, …)` を使う）
- 同意画面・`bearer.ts`・`paths.ts` のテスト（上に書いたもの）

### 6.8 運用手順：`docs/operations.md` に「AI からの接続（MCP）」の節を追加
オーナーが本番の Supabase ダッシュボードで行う（実装はこの設定の前に進めてよい。結合の動作確認はこの後）：
1. Project Settings › JWT Keys（署名鍵）が非対称（RS256/ES256）か確認。HS256 なら移行する
2. Authentication › OAuth Server：OAuth 2.1 サーバーを有効化、認可パス（Authorization Path）を `/oauth/consent`、動的クライアント登録を有効化
3. Authentication › URL Configuration：Site URL が `https://setlistic.laplusdestiny.com` か確認
4. 登録されたクライアントを定期的に見る（Authentication › OAuth Apps）。心当たりのないものは消す
5. 接続をやめるときは、AI アプリ側でコネクタを外す（Setlistic 側の解除画面は #71）

### 完了の条件（PR②）
- 認証なしで MCP のツールを呼べない（401）。`/.well-known/oauth-protected-resource` が認可サーバーと正しい `resource` を返す
- 同意画面で許可・拒否ができ、同意済みならそのまま戻る
- 8 個のツールが動き、他人のデータに触れない（RLS）。サービスロールキーをどこでも使っていない
- 全テスト・ビルドが通る

---

## 7. PR③ ヘルプ・更新履歴

- `src/app/help/page.tsx` に「AI から使う」の節（節の id は `src/lib/help.ts` に足す）：
  - Claude（Web・スマホ）の設定 › コネクタ › カスタムコネクタを追加 で `https://setlistic.laplusdestiny.com/api/mcp` を入れ、表示される Setlistic の画面で「許可する」
  - 頼み方の例（「最近歌ってない十八番を3曲出して」「この URL の曲を登録して練習中を付けて」「今の曲を、歌いやすさ 2 で記録して」）
  - できること・できないこと（削除やアカウントの操作はできない）、接続のやめ方（AI アプリ側でコネクタを外す）
- `docs/open-questions.md` の「決定済み」に、この機能の決定事項を追記（置き場所・認証・ツール・接続元・後回しの #70 #71）
- `README.md` の機能一覧に一言
- `.claude/skills/release-bump/SKILL.md` の手順で minor を上げ、`src/lib/release-notes.ts` に「新機能：Claude などの AI アプリから、Setlistic の曲を探したり登録したりできるようにしました（ヘルプの『AI から使う』を見てください）」のような 1 行
- PR の本文に `Closes #61`

## 8. 本番相当の動作確認（PR② のプレビュー・Supabase の設定後、オーナーと一緒に）

1. `npx @modelcontextprotocol/inspector` で `https://<プレビューの URL>/api/mcp` に接続 → OAuth の流れ（Supabase → `/oauth/consent` → 許可）→ `tools/list` → 各ツール
2. Claude（Web）でカスタムコネクタとして追加 → 「十八番を3曲出して」「この URL を登録して練習中を付けて」「今の曲を記録して」
3. 同じことをスマホの Claude アプリで
4. 拒否したとき・心当たりのないアプリの表示・トークンの期限切れ後（1 時間後）に再接続されるかも見る

## 9. やってはいけないこと

- サービスロールキー（`sb_secret_…`）や直接の DB 接続でユーザーのデータを読み書きすること（`CLAUDE.md` の禁止事項）
- 認証なしで呼べる MCP のエンドポイントやツールを残すこと
- ツールの結果に `artwork_url`（ジャケット画像）を含めること
- 削除系のツール（曲・タグ・歌唱記録の削除、アカウント操作）を出すこと
- 同意画面を作らずに本番へ出すこと
- 秘密情報（Supabase のキーなど）をコミットすること。新しい環境変数が要るなら `.env.example` にキー名だけ置く
- `src/app/(app)/add/actions.ts` から非公開の関数を export すること（画面から呼べる Server Action になる）

## 10. 未決・リスク

- `mcp-handler` と Next.js 16（Cache Components・`src/proxy.ts`）の相性 → 6.0 で確かめる
- Supabase の OAuth 2.1 サーバーはベータ。正式版で有料になったら見直す（Issue #61 に記録する）
- ツールの説明文や結果の文は、Claude で試しながら直してよい（AI が誤解しない書き方を優先）
