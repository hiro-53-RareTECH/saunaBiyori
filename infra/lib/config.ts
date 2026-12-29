// AWS に作る環境は dev の1つだけ（docs/decisions.md #66）
export const ENV_NAMES = ['dev'] as const;
export type EnvName = (typeof ENV_NAMES)[number];

export const REGION = 'ap-northeast-1';

/** `-c env=dev` の値を検証する。未指定・想定外の値なら誤った環境に作らないよう止める */
export function resolveEnvName(value: unknown): EnvName {
  if (typeof value === 'string' && (ENV_NAMES as readonly string[]).includes(value)) {
    return value as EnvName;
  }
  throw new Error(
    `環境を -c env=<${ENV_NAMES.join('|')}> で指定してください（指定された値: ${String(value)}）`,
  );
}

/** NAT・ECS・RDS を置く AZ（docs/architecture.md「ネットワーク」） */
export const AVAILABILITY_ZONES = ['ap-northeast-1a', 'ap-northeast-1c'];

/** アプリを公開するドメイン（docs/decisions.md #67）。www は使わない（#72） */
export const DOMAIN_NAME = 'sauna-biyori.com';
export const APP_ORIGIN = `https://${DOMAIN_NAME}`;

/**
 * main ブランチで動く GitHub Actions の OIDC トークンの `sub`（docs/decisions.md #77）。
 * 2026-07-15 以降に作られたリポジトリでは、所有者とリポジトリの名前に変わらない数値 ID が付く。
 * `repo:所有者/名前:ref:...` の古い形式では一致しない。ID は GitHub の API で誰でも見られる値
 */
export const GITHUB_MAIN_SUBJECT =
  'repo:hiro-53-RareTECH@194663299/saunaBiyori@1493845438:ref:refs/heads/main';
