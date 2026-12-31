# ハンズオン: 5章の復習（CDK の基礎とデプロイの流れ）

サウナ日和の5章で作ったものを、小さな練習用のスタックで作り直しながら復習する。約2時間。

## 終わったときにできること
- CDK のコードを書き、`synth` → `diff` → `deploy` の順に進められる
- `cdk diff` を読んで、「そのまま deploy してよい変更」と「止めるべき変更」を見分けられる
- スタックを分ける理由と、スタック間の参照（weak）の注意点を説明できる
- SHA を指定したデプロイと、元に戻す仕組みを説明できる
- GitHub Actions が、アクセスキーなしで AWS にデプロイできる理由を説明できる

## 進め方

| 章 | 内容 | 目安 | AWS への変更 |
|---|---|---|---|
| [0](#0-準備5分) | 準備 | 5分 | なし |
| [1](#1-全体像を思い出す10分) | 全体像を思い出す | 10分 | なし |
| [2](#2-最初のスタックを作る20分) | 最初のスタックを作る | 20分 | 練習用だけ |
| [3](#3-スタックを分けてテストを書く20分) | スタックを分けて、テストを書く | 20分 | 練習用だけ |
| [4](#4-cdk-diff-を読む15分) | `cdk diff` を読む | 15分 | なし |
| [5](#5-デプロイして元に戻す15分) | デプロイして、元に戻す | 15分 | 練習用だけ |
| [6](#6-github-actions-と-oidc15分) | GitHub Actions と OIDC | 15分 | なし |
| [7](#7-本物のスタックを読む10分) | 本物のスタックを読む | 10分 | なし（見るだけ） |
| [8](#8-片付けとまとめ10分) | 片付けとまとめ | 10分 | 練習用だけ |

- コードはコピーせず、できるだけ手で打つ。問題は、答えを開く前に自分の言葉で答えを書く
- 時間が足りないときは、6 と 7 を別の日に回してもよい。**8 の片付けは必ず行う**

**本番のアプリには影響しない。** 練習用のスタックは名前（`CdkHandson-dev-...`）も置き場所も別にする。作るのは空の S3 バケットと SSM パラメータ（標準）だけで、費用はほぼかからない。`cdk deploy` と `cdk destroy` の前に、**スタック名が `CdkHandson-` で始まること**を毎回確かめる。

---

## 0. 準備（5分）

必要なもの: Node.js 22 以上、AWS CLI（プロファイル `sauna-dev`）。CDK の bootstrap は、本物のデプロイで済んでいるものを使う。

1. リポジトリのルートで、最新の main にする
   ```bash
   git switch main && git pull
   ```
2. リポジトリの**外**に練習用のフォルダを作り、本物と同じバージョンのパッケージを入れる
   ```bash
   mkdir -p ~/cdk-handson/bin ~/cdk-handson/lib ~/cdk-handson/test
   cp infra/package.json infra/package-lock.json infra/tsconfig.json infra/jest.config.js ~/cdk-handson/
   cd ~/cdk-handson && npm ci
   ```
3. AWS につながることを確かめる。エラーが出たら、AWS にログインし直す
   ```bash
   export AWS_PROFILE=sauna-dev AWS_REGION=ap-northeast-1
   aws sts get-caller-identity --query Arn --output text
   ```

以降、とくに書いていなければ `~/cdk-handson` で実行する。ターミナルを開き直したら、手順3の `export` と、3-4 で入れる `A`・`B` をもう一度入れる。

---

## 1. 全体像を思い出す（10分）

何も見ずに、紙に書き出してみる。

**問1** 5つのスタックの名前と、それぞれに入っている主なリソースは？

<details><summary>答え</summary>

| スタック | 主なリソース |
|---|---|
| Network | VPC、サブネット、NAT Gateway、S3 のエンドポイント、Spring の SG |
| Data | RDS、写真の S3 バケット |
| Auth | Cognito、ID を渡すための SSM パラメータ |
| Ecr | ECR のリポジトリ、GitHub の OIDC プロバイダー、push 用とデプロイ用のロール |
| App | ECS、ALB、証明書、WAF、DNS のレコード |

</details>

**問2** 5-3 → 5-4 → 5-5 の順に作った。ECR（5-4）を AppStack（5-5）より先に作ったのはなぜ？

<details><summary>答え</summary>

ECS のタスクは、起動するときに ECR からイメージを取る。ECR が AppStack の中にあると、イメージが1つもない状態で ECS サービスを作ることになり、タスクが起動できない。先に ECR を作り、GitHub Actions でイメージを push しておけば、AppStack は最初から2タスクで作れる（decisions #73）。

</details>

**問3** コードを直してから、本番の画面が変わるまでの流れを、次の言葉をすべて使って並べる。
`承認` `ECR` `PR` `cdk deploy` `ci-ok` `SHA` `マージ` `ローリング更新`

<details><summary>答え</summary>

PR を作る → CI が通り `ci-ok` が成功 → main にマージ → 「Push images」がイメージを作り、コミットの SHA をタグにして ECR に push →「Deploy」を SHA を指定して手動で実行 → 自分で承認 → `cdk deploy` で AppStack を更新 → ECS がローリング更新で新しいタスクに入れ替える。

**マージしただけでは画面は変わらない**のがポイント。

</details>

---

## 2. 最初のスタックを作る（20分）

### CDK の3つの部品

| 部品 | 役割 | 本物の例 |
|---|---|---|
| App | 全体の入口。どのスタックを作るか決める | `infra/bin/infra.ts` |
| Stack | まとめて作る・消す単位。CloudFormation のスタックになる | `infra/lib/data-stack.ts` |
| Construct | リソースの部品 | `s3.Bucket`、`rds.DatabaseInstance` |

CDK は、TypeScript のコードから CloudFormation のテンプレートを作る道具。実際に AWS のリソースを作るのは CloudFormation。

### 2-1. コードを書く

`cdk.json`（CDK の設定。`app` は、テンプレートを作るときに実行するコマンド）:
```json
{
  "app": "npx tsx bin/handson.ts",
  "context": {
    "@aws-cdk/core:defaultCrossStackReferences": "weak"
  }
}
```

`lib/data-stack.ts`（本物の DataStack の写真バケットを、小さくしたもの）:
```ts
import { CfnOutput, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

export class DataStack extends Stack {
  readonly photoBucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, props);

    this.photoBucket = new s3.Bucket(this, 'PhotoBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    new CfnOutput(this, 'PhotoBucketName', { value: this.photoBucket.bucketName });
  }
}
```

`bin/handson.ts`:
```ts
import { App } from 'aws-cdk-lib';
import { DataStack } from '../lib/data-stack';

const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' };

new DataStack(app, 'CdkHandson-dev-Data', { env });
```

### 2-2. synth: テンプレートを見る
AWS には何も作らない。
```bash
npm run build
npx cdk synth CdkHandson-dev-Data
```

**問4** 出てきたテンプレートで、次の3つを探す。
1. コードに書いた `'PhotoBucket'` は、どんな名前になっているか
2. `removalPolicy: RETAIN` は、何という設定になっているか
3. `enforceSSL: true` の1行から、何というリソースが増えたか

<details><summary>答え</summary>

1. `PhotoBucket465738B3`。これを**論理 ID** という。CloudFormation は、この名前でリソースを見分ける
2. `DeletionPolicy: Retain` と `UpdateReplacePolicy: Retain`
3. `AWS::S3::BucketPolicy`。HTTPS でない通信を断るポリシー。1つの部品から複数のリソースができるのが、L2 Construct の便利なところ

</details>

> **L1 と L2**: `s3.Bucket` のような使いやすい部品が L2、`CfnBucket` のように CloudFormation の設定をそのまま書くものが L1。本物の AppStack では、ALB の JWT 検証の追加のクレーム（`token_use`・`client_id`）を L2 で書けなかったので、そこだけ L1 の `CfnListenerRule` を使った。

### 2-3. diff と deploy
```bash
npx cdk diff CdkHandson-dev-Data
```
初めてなので、すべて `[+]`（追加）になる。スタック名を確かめてから deploy する。確認を求められたら、内容を見て `y` と答える。
```bash
npx cdk deploy CdkHandson-dev-Data
```
できたことを確かめる。
```bash
aws cloudformation describe-stacks --stack-name CdkHandson-dev-Data --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output table
```

もう一度 `npx cdk diff CdkHandson-dev-Data` を実行し、差分がないことを見る。**「deploy した後の diff は空になる」**が基本。空にならなければ、何かがずれている。

---

## 3. スタックを分けて、テストを書く（20分）

本物と同じように、「残すもの」（Data）と「何度も更新するもの」（App）を分ける。

### 3-1. 先にテストを書く
`test/handson.test.ts`:
```ts
import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { AppStack } from '../lib/app-stack';
import { resolveImageTag } from '../lib/config';
import { DataStack } from '../lib/data-stack';

const TAG = 'a'.repeat(40);
const env = { account: '123456789012', region: 'ap-northeast-1' };
const app = new App();
const data = new DataStack(app, 'TestData', { env });
const appStack = new AppStack(app, 'TestApp', { env, imageTag: TAG, photoBucket: data.photoBucket });

test('写真バケットは、スタックを消しても残る', () => {
  Template.fromStack(data).hasResource('AWS::S3::Bucket', {
    DeletionPolicy: 'Retain',
    UpdateReplacePolicy: 'Retain',
  });
});

test('写真バケットは、公開アクセスを4項目ともブロックする', () => {
  Template.fromStack(data).hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
  });
});

test('今のタグが Output で分かる', () => {
  Template.fromStack(appStack).hasOutput('ImageTag', { Value: TAG });
});

test.each(['latest', '1fea37f', undefined])('SHA でない imageTag（%s）は断る', (value) => {
  expect(() => resolveImageTag(value)).toThrow('imageTag');
});
```

### 3-2. テストが通るように実装する

**課題1** `lib/config.ts` に `resolveImageTag(value: unknown): string` を書く。40桁の SHA（`0-9`・`a-f`）ならそのまま返し、違えば `imageTag` という言葉を含むエラーを投げる。

<details><summary>答えの例</summary>

`lib/config.ts`:
```ts
export function resolveImageTag(value: unknown): string {
  if (typeof value === 'string' && /^[0-9a-f]{40}$/.test(value)) return value;
  throw new Error(`-c imageTag=<コミットの SHA（40桁）> を指定してください（指定された値: ${String(value)}）`);
}
```
</details>

**課題2** `lib/app-stack.ts` の `???` を埋める。本物の「タスク定義」の代わりに、使うイメージとバケット名を1つの文字列にして SSM パラメータに入れる。

```text
import { CfnOutput, Stack, StackProps } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';

export interface AppStackProps extends StackProps {
  imageTag: string;
  photoBucket: ???;
}

export class AppStack extends Stack {
  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);

    // 本物のタスク定義の代わり
    new ssm.StringParameter(this, 'TaskSetting', {
      parameterName: '/cdk-handson/dev/task-setting',
      stringValue: `image=${???} bucket=${???}`,
    });

    new CfnOutput(this, ???, { value: ??? });
  }
}
```

<details><summary>答え</summary>

`lib/app-stack.ts`:
```ts
import { CfnOutput, Stack, StackProps } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';

export interface AppStackProps extends StackProps {
  imageTag: string;
  photoBucket: s3.IBucket;
}

export class AppStack extends Stack {
  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);

    // 本物のタスク定義の代わり
    new ssm.StringParameter(this, 'TaskSetting', {
      parameterName: '/cdk-handson/dev/task-setting',
      stringValue: `image=${props.imageTag} bucket=${props.photoBucket.bucketName}`,
    });

    new CfnOutput(this, 'ImageTag', { value: props.imageTag });
  }
}
```
</details>

`bin/handson.ts` を、2つのスタックを作る形に書き換える:
```ts
import { App } from 'aws-cdk-lib';
import { AppStack } from '../lib/app-stack';
import { resolveImageTag } from '../lib/config';
import { DataStack } from '../lib/data-stack';

const app = new App();
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'ap-northeast-1' };
const imageTag = resolveImageTag(app.node.tryGetContext('imageTag'));

const data = new DataStack(app, 'CdkHandson-dev-Data', { env });
new AppStack(app, 'CdkHandson-dev-App', { env, imageTag, photoBucket: data.photoBucket });
```

型チェックとテストを実行する。6件とも成功すればよい。
```bash
npm run build && npm test
```

### 3-3. テストが守ってくれることを確かめる
`lib/data-stack.ts` の `RETAIN` を `DESTROY` に変えて `npm test` を実行する。「スタックを消しても残る」が失敗することを見たら、**`RETAIN` に戻す**。

### 3-4. deploy する
`-c imageTag` を付けないと、テンプレートを作る前に止まる。わざと付けずに実行してみる。
```bash
npx cdk diff
```
SHA の代わりに、40桁の `a` と `b` を使う。
```bash
A=$(printf 'a%.0s' {1..40}); B=$(printf 'b%.0s' {1..40})
npx cdk diff -c imageTag="$A"
```
Data には、`PublishOutput...` という Output が1つ増えるだけ。App はすべて `[+]`。確かめたら deploy する。
```bash
npx cdk deploy --all -c imageTag="$A"
aws ssm get-parameter --name /cdk-handson/dev/task-setting --query Parameter.Value --output text
```

**問5** `bin/handson.ts` では、バケット名を文字で書いていない。App は、どうやって Data のバケット名を知ったのか？ `npx cdk synth CdkHandson-dev-App -c imageTag="$A"` の `Value` を見て答える。

<details><summary>答え</summary>

`Fn::GetStackOutput` で、Data スタックの Output（`PublishOutputRefPhotoBucket...`）を読んでいる。`props` で `photoBucket` を渡しただけで、CDK が Data に Output を足し、App に読む側を書いてくれた。5-5 の初回の `cdk diff` で、Network・Data・Ecr に `[+] Output Publish/Output...` が出たのは、これと同じ。

</details>

---

## 4. `cdk diff` を読む（15分）

この章では **diff だけを実行し、deploy はしない**。1つ試すたびに、コードを元に戻す。

| 印 | 意味 | どうする |
|---|---|---|
| `[+]` | 追加 | 覚えがあればよい |
| `[~]` | その場で変更 | 内容を見る |
| `[~]` と `replace` | **作り直し**（新しく作って、古いものを消す） | データを持つものなら止める |
| `[-]` と `destroy` | **削除** | 覚えがなければ止める |
| `[-]` と `orphan` | スタックの管理から外れる。実物は残る | RETAIN のもの。残って費用がかかり続ける |

### 実験1: タグを変える
先に予想する。どのスタックの、何が、どの印で出るか。
```bash
npx cdk diff -c imageTag="$B"
```
<details><summary>結果</summary>

App だけに差分が出る。`TaskSetting` の `[~] Value` と、`[~] Output ImageTag`。Data は差分なし。スタックを分けておくと、アプリの更新がデータに触れないことが diff で分かる。

</details>

### 実験2: 部品の名前を変える
`lib/data-stack.ts` の `new s3.Bucket(this, 'PhotoBucket', {` の `'PhotoBucket'` を `'ImageBucket'` に変える。TypeScript の変数名を直すような、軽い気持ちの変更に見える。
```bash
npx cdk diff CdkHandson-dev-Data --exclusively -c imageTag="$A"
```
<details><summary>結果</summary>

```text
[-] AWS::S3::Bucket PhotoBucket PhotoBucket465738B3 orphan
[-] AWS::S3::BucketPolicy PhotoBucket/Policy PhotoBucketPolicy60C1073C destroy
[+] AWS::S3::Bucket ImageBucket ImageBucket97210811
[+] AWS::S3::BucketPolicy ImageBucket/Policy ImageBucketPolicy9E7B0384
```
論理 ID が変わると、CloudFormation には**別のリソース**に見える。deploy すると、空の新しいバケットができ、写真の入った古いバケットは管理から外れる。`RETAIN` でなければ `destroy` になる。

RDS で同じことをすると、空の DB に切り替わる。だから本物の手順には「`[-]` や `orphan` が出たら止める」と書いてある。

</details>

`'PhotoBucket'` に**戻す**。

### 実験3: 作り直しになる変更
`lib/app-stack.ts` の `/cdk-handson/dev/task-setting` を `/cdk-handson/dev/task` に変える。
```bash
npx cdk diff CdkHandson-dev-App --exclusively -c imageTag="$A"
```
<details><summary>結果</summary>

`TaskSetting` に `replace`、`Name` に `(requires replacement)` が出る。同じ `[~]` でも、値（`Value`）の変更はその場で済み、名前（`Name`）の変更は作り直しになる。どちらになるかは、リソースの種類と項目ごとに決まっている。

本物の `AWS::ECS::TaskDefinition` は、イメージのタグを変えるたびに `replace` になる。タスク定義はデータを持たないので、**これは正常**。「`replace` は全部だめ」ではなく、「何が `replace` されるか」を見る。

</details>

`task-setting` に**戻す**。

### 実験4: スタック間の参照を strong にする
`cdk.json` の `"weak"` を `"strong"` に変えて、テンプレートを見比べる。
```bash
npx cdk synth CdkHandson-dev-App -c imageTag="$A"
npx cdk synth CdkHandson-dev-Data -c imageTag="$A"
```
<details><summary>結果</summary>

App は `Fn::ImportValue` に、Data の Output は `Export` 付きに変わる。

| | strong（`Export` / `Fn::ImportValue`） | weak（`Fn::GetStackOutput`） |
|---|---|---|
| 使われている値の変更・削除 | CloudFormation が**止める** | **止めない** |
| 良いところ | うっかり壊さない | スタックを別々に更新・削除しやすい |
| 気をつけること | 参照をやめる deploy を先にしないと、変更できない | 自分で順番を守る。作る側 → 使う側の順に deploy、消すときは使う側が先 |

</details>

`"weak"` に**戻し**、差分がないことを確かめてから次へ進む。
```bash
npx cdk diff -c imageTag="$A"
```

---

## 5. デプロイして、元に戻す（15分）

本物の「Deploy」のワークフローと同じことを、手で行う。`aaaa…` を今のバージョン、`bbbb…` を新しいバージョンとする。

### 5-1. 今のタグを控える
```bash
tag() { aws cloudformation describe-stacks --stack-name CdkHandson-dev-App --query "Stacks[0].Outputs[?OutputKey=='ImageTag'].OutputValue" --output text; }
BEFORE=$(tag); echo "$BEFORE"
```

### 5-2. 新しいバージョンを deploy する
```bash
npx cdk diff CdkHandson-dev-App --exclusively -c imageTag="$B"
npx cdk deploy CdkHandson-dev-App --exclusively -c imageTag="$B" --require-approval never
tag
```

### 5-3. 元に戻す
控えておいたタグで、同じコマンドをもう一度実行する。
```bash
npx cdk deploy CdkHandson-dev-App --exclusively -c imageTag="$BEFORE" --require-approval never
tag
```
特別な「戻す」操作はない。**「前の SHA でもう一度デプロイする」だけ**。これができるのは、タグが SHA で、ECR のタグを上書き禁止にしているから。

### 5-4. CDK の外で変えると、どうなるか
CDK を通さずに、値を直接書き換えてみる。
```bash
aws ssm put-parameter --name /cdk-handson/dev/task-setting --value "image=manual" --overwrite
npx cdk diff CdkHandson-dev-App --exclusively -c imageTag="$BEFORE"
```

**問6** 実際の値は変わったのに、diff には出ない。なぜ？ 次に `$B` で deploy すると、手で入れた値はどうなる？

<details><summary>答え</summary>

`cdk diff` が比べるのは、手元のコードと「前回 deploy したテンプレート」で、実物ではない。このずれを**ドリフト**という。次に `Value` を変える deploy をすると、手で入れた値は上書きされて消える。

ECS のタスク定義も同じで、CDK の外で新しいイメージに変えると、次の `cdk deploy` で古いイメージに戻ってしまう。だから、イメージの更新も `cdk deploy -c imageTag` だけで行うと決めた（decisions #79）。

</details>

`$B` で deploy し、値が CDK のものに戻ることを確かめる。
```bash
npx cdk deploy CdkHandson-dev-App --exclusively -c imageTag="$B" --require-approval never
aws ssm get-parameter --name /cdk-handson/dev/task-setting --query Parameter.Value --output text
```

**問7** 本物のアプリで前の SHA に戻しても、**戻らないもの**は何か？ 戻す前に何を確かめるか？

<details><summary>答え</summary>

DB のスキーマとデータ。イメージを戻しても、新しいバージョンが適用したマイグレーションは残る。戻し先より後に追加されたマイグレーションを調べ、古いアプリが新しいスキーマで動くか（列の削除や改名がないか）を確かめる。AppStack などのインフラも戻らない（docs/operations.md「元に戻す」）。

</details>

---

## 6. GitHub Actions と OIDC（15分）

ここからは**リポジトリのファイルを読む**。リポジトリのルートに移動する。

### 6-1. ワークフローを読む
`.github/workflows/deploy.yml` を開き、5 で手で行った操作が、どのステップに当たるか対応させる。

**問8** 次の設定は、それぞれ何を防いでいるか？
1. `environment: dev`
2. `concurrency` の `cancel-in-progress: false`
3. SHA の形の確認と、ECR にイメージがあるかの確認
4. `--exclusively`

<details><summary>答え</summary>

1. 承認なしのデプロイ。GitHub の Environments の設定で、自分の承認と、main からの実行だけに制限している
2. 2つのデプロイが同時に走ることと、CloudFormation の更新中に途中で止まること
3. 打ち間違いや、イメージのない SHA でデプロイして、タスクが起動しなくなること
4. AppStack 以外（Network や Data）が、ついでに更新されること。ほかのスタックは、差分を見てから手元で deploy する

</details>

### 6-2. アクセスキーなしで AWS を使える理由
```text
GitHub Actions ──①「このリポジトリの dev のジョブです」という署名つきのトークン──▶ AWS STS
AWS STS ──②信頼ポリシーと照らし合わせて、短い時間だけ使える認証情報を渡す──▶ GitHub Actions
GitHub Actions ──③CDK の bootstrap のロールを引き受けて、cdk deploy──▶ CloudFormation
```
`infra/lib/ecr-stack.ts` の2つのロールを見比べる。

**問9** 表を埋める。

| | push 用 | デプロイ用 |
|---|---|---|
| `sub` の最後の部分 | ? | ? |
| できること | ? | ? |

<details><summary>答え</summary>

| | push 用 | デプロイ用 |
|---|---|---|
| `sub` の最後の部分 | `:ref:refs/heads/main` | `:environment:dev` |
| できること | 2つのリポジトリへの ECR の push | `cdk-hnb659fds-*` のロールの引き受けだけ |

デプロイ用の権限は1つだけに見えるが、引き受けた先の bootstrap のロールは**全スタックを変更できる**。実際に守っているのは、Environments の承認と、使えるブランチを main だけにする設定（decisions #80）。

</details>

### 6-3. テストで信頼ポリシーを守る
わざと危ない設定にする。`infra/lib/config.ts` の `githubEnvironmentSubject` の、`:environment:${envName}` を `:*` に変えて、テストを実行する。
```bash
cd infra && npm ci && npx jest test/ecr-stack.test.ts
```
「引き受けられるのは、このリポジトリの Environments の dev のジョブだけ」が失敗する。**変更を取り消す。**
```bash
git restore lib/config.ts && git status --short && cd ..
```
`git status` に何も出なければ、元に戻っている。

**問10** 信頼ポリシーの `sub` が `repo:...:*` のまま deploy されたら、何が起きうるか？

<details><summary>答え</summary>

この条件は `StringEquals` なので、`*` はただの文字として扱われ、どのジョブも一致せずデプロイできなくなる。もし `StringLike` と組み合わせてしまうと、`*` が「何でもよい」の意味になり、**どのブランチのワークフローでも、承認なしで**デプロイ用のロールを使えてしまう。

</details>

---

## 7. 本物のスタックを読む（10分）

**この章は `cdk diff` だけ。`cdk deploy` は実行しない。** 本物の環境につながるので、コマンドをよく見てから実行する。

1. リポジトリのルートで、[docs/operations.md](../operations.md) の「0. 準備」の最初のブロックを実行し、`TAG` と `ZONE` を入れる
2. 今のタグで差分を見る。5つのスタックとも、差分がないはず
   ```bash
   cd infra && npm ci
   npx cdk diff -c env=dev -c imageTag="$TAG" -c hostedZoneId="$ZONE"
   ```
3. 1つ前のバージョン（5-1）に戻すとしたら、何が変わるかを見る。**見るだけ**
   ```bash
   npx cdk diff SaunaBiyori-dev-App --exclusively -c env=dev -c imageTag=2327f3b68520550de6cc1ca7a606f42662c67bfc -c hostedZoneId="$ZONE"
   ```

**問11** 3 の結果に `replace` が出る。止めるべきか？

<details><summary>答え</summary>

止めなくてよい差分。`replace` されるのは `AWS::ECS::TaskDefinition` の2つ（frontend と Spring）で、イメージのタグを変えれば必ず出る。ほかに `Output ImageTag` が変わり、`AWS::ECS::Service` の `[~]` が出ることもある。

RDS・S3・Cognito・ALB などに `replace` や `[-]` が出たら止める。

</details>

4. 練習用のフォルダに戻る
   ```bash
   cd ~/cdk-handson
   ```

---

## 8. 片付けとまとめ（10分）

### 片付け
**問12** App と Data、どちらを先に消すか？ Data を消したら、バケットはどうなるか？

<details><summary>答え</summary>

App（使う側）が先。weak なので、Data を先に消しても CloudFormation は止めてくれない。Data を消しても、バケットは RETAIN なので残る。手で消すまで残り続ける。

</details>

バケット名は Data を消すと調べにくくなるので、先に控える。
```bash
BUCKET=$(aws cloudformation describe-stacks --stack-name CdkHandson-dev-Data --query "Stacks[0].Outputs[?OutputKey=='PhotoBucketName'].OutputValue" --output text); echo "$BUCKET"
```
**スタック名が `CdkHandson-` で始まることを確かめて**、1つずつ消す。
```bash
npx cdk destroy CdkHandson-dev-App --exclusively -c imageTag="$B"
```
```bash
npx cdk destroy CdkHandson-dev-Data --exclusively -c imageTag="$B"
```
バケットが残っていることを見てから、消す。名前が `cdkhandson-` で始まることを確かめる。
```bash
aws s3 ls | grep cdkhandson
```
```bash
aws s3 rb "s3://$BUCKET"
```
練習用のスタックが残っていないことを確かめる。何も出なければよい。
```bash
aws cloudformation list-stacks --query "StackSummaries[?starts_with(StackName,'CdkHandson-') && StackStatus!='DELETE_COMPLETE'].[StackName,StackStatus]" --output text
```
手元のフォルダ `~/cdk-handson` は、もう使わなければ消してよい。

### まとめ
何も見ずに、声に出して説明できるか試す。

- [ ] `synth`・`diff`・`deploy` は、それぞれ何をするか
- [ ] 論理 ID が変わると、何が起きるか
- [ ] `replace` が出ても問題ないリソースと、止めるべきリソース
- [ ] weak の参照で、自分が守らなければいけないこと
- [ ] タグに `latest` ではなく SHA を使う理由
- [ ] マージとデプロイを分けた理由
- [ ] アクセスキーを保存せずにデプロイできる理由
- [ ] 元に戻すとき、イメージのほかに気をつけること

言葉に詰まったところは、下の対応表の docs を読み直す。

| 内容 | 読むところ |
|---|---|
| スタックの分け方、参照の注意 | [architecture.md](../architecture.md)「IaC・デプロイ」、[infra/CLAUDE.md](../../infra/CLAUDE.md) |
| 決めた理由 | [decisions.md](../decisions.md) #66〜#80 |
| デプロイ、元に戻す、片付け | [operations.md](../operations.md) |
| 実際に行った手順 | [roadmap.md](../roadmap.md) の5章 |

### 余裕があれば
1. `AppStack` のテストに、「`TaskSetting` の `Value` に、渡したタグが入っている」を足す（ヒント: `Template.fromStack(appStack).findResources('AWS::SSM::Parameter')` の結果を `JSON.stringify` で文字列にする）
2. `DataStack` に、`expiration` が7日のライフサイクルルールを足し、`diff` の印が `[~]` になることを予想してから確かめる
3. RDS のスナップショットを取る手順を、`cdk destroy` の前に入れるならどこか、operations.md の「公開を終えるときの片付け」で確かめる
