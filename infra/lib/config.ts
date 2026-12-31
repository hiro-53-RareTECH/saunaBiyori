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

/** `-c imageTag=<コミットの SHA>` を検証する。ECR のタグは、main のコミットの SHA（40桁）だけ */
export function resolveImageTag(value: unknown): string {
  if (typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)) return value;
  throw new Error(
    `使うイメージのタグを -c imageTag=<main のコミットの SHA（40桁）> で指定してください（指定された値: ${String(value)}）`,
  );
}

/** `-c hostedZoneId=<ID>` を検証する。実際の値はリポジトリに書かない（docs/decisions.md #70） */
export function resolveHostedZoneId(value: unknown): string {
  if (typeof value === 'string' && /^Z[A-Z0-9]{5,31}$/.test(value)) return value;
  // CI のログは誰でも見られるので、指定された値は表示しない
  throw new Error('Route 53 のホストゾーン ID を -c hostedZoneId=<Z で始まる ID> で指定してください');
}

/** Cognito の ID を渡す SSM パラメータの名前。AuthStack が書き、AppStack が読む（docs/decisions.md #79） */
export function cognitoParameterNames(envName: EnvName) {
  return {
    userPoolId: `/sauna-biyori/${envName}/cognito/user-pool-id`,
    userPoolClientId: `/sauna-biyori/${envName}/cognito/user-pool-client-id`,
  };
}

/** NAT・ECS・RDS を置く AZ（docs/architecture.md「ネットワーク」） */
export const AVAILABILITY_ZONES = ['ap-northeast-1a', 'ap-northeast-1c'];

/** アプリを公開するドメイン（docs/decisions.md #67）。www は使わない（#72） */
export const DOMAIN_NAME = 'sauna-biyori.com';
export const APP_ORIGIN = `https://${DOMAIN_NAME}`;

/**
 * GitHub Actions の OIDC トークンの `sub` のうち、このリポジトリを表す部分（docs/decisions.md #77）。
 * 2026-07-15 以降に作られたリポジトリでは、所有者とリポジトリの名前に変わらない数値 ID が付く。
 * `repo:所有者/名前:ref:...` の古い形式では一致しない。ID は GitHub の API で誰でも見られる値
 */
const GITHUB_REPOSITORY = 'repo:hiro-53-RareTECH@194663299/saunaBiyori@1493845438';

/** main ブランチの実行（environment を付けていないジョブ） */
export const GITHUB_MAIN_SUBJECT = `${GITHUB_REPOSITORY}:ref:refs/heads/main`;

/** GitHub の Environments を付けたジョブ。どのブランチの実行かは `sub` に入らない（docs/decisions.md #80） */
export function githubEnvironmentSubject(envName: EnvName): string {
  return `${GITHUB_REPOSITORY}:environment:${envName}`;
}
