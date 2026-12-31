import { App } from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import { EcrStack } from '../lib/ecr-stack';

const app = new App();
const stack = new EcrStack(app, 'TestEcr', {
  env: { account: '123456789012', region: 'ap-northeast-1' },
  envName: 'dev',
});
const template = Template.fromStack(stack);

const repositories = template.findResources('AWS::ECR::Repository');
const roles = template.findResources('AWS::IAM::Role');
const policies = Object.values(template.findResources('AWS::IAM::Policy'));

/** 論理 ID の先頭でロールを探し、そのロールに付いたポリシーと一緒に返す */
function findRole(idPrefix: string) {
  const ids = Object.keys(roles).filter((id) => id.startsWith(idPrefix));
  expect(ids).toHaveLength(1);
  const attached = policies.filter((p) =>
    p.Properties.Roles.some((r: { Ref: string }) => r.Ref === ids[0]),
  );
  return { role: roles[ids[0]], attached };
}

/** 部分一致では余分な許可を見落とすので、信頼ポリシー全体を比べる */
function expectTrustOnly(role: (typeof roles)[string], sub: string) {
  const [providerId] = Object.keys(template.findResources('AWS::IAM::OIDCProvider'));
  expect(role.Properties.AssumeRolePolicyDocument.Statement).toEqual([
    {
      Effect: 'Allow',
      Action: 'sts:AssumeRoleWithWebIdentity',
      Principal: { Federated: { Ref: providerId } },
      Condition: {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': sub,
        },
      },
    },
  ]);
}

test('ロールは push 用とデプロイ用の2つだけで、ポリシーも1つずつ', () => {
  template.resourceCountIs('AWS::IAM::Role', 2);
  template.resourceCountIs('AWS::IAM::Policy', 2);
  template.resourceCountIs('AWS::IAM::ManagedPolicy', 0);
});

describe('ECR のリポジトリ', () => {
  test('frontend と backend の2つ', () => {
    const names = Object.values(repositories).map((r) => r.Properties.RepositoryName);
    expect(names.sort()).toEqual(['sauna-biyori-dev-backend', 'sauna-biyori-dev-frontend']);
  });

  test('push 時の脆弱性スキャンと、タグの上書き禁止が有効', () => {
    template.allResourcesProperties('AWS::ECR::Repository', {
      ImageScanningConfiguration: { ScanOnPush: true },
      ImageTagMutability: 'IMMUTABLE',
    });
  });

  test('スタックの削除と一緒に、イメージごと消える', () => {
    template.allResourcesProperties('AWS::ECR::Repository', { EmptyOnDelete: true });
    template.allResources('AWS::ECR::Repository', {
      DeletionPolicy: 'Delete',
      UpdateReplacePolicy: 'Delete',
    });
  });

  test('新しい順に 30 個だけ残す', () => {
    for (const repository of Object.values(repositories)) {
      const { rules } = JSON.parse(repository.Properties.LifecyclePolicy.LifecyclePolicyText);
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({
        selection: { tagStatus: 'any', countType: 'imageCountMoreThan', countNumber: 30 },
        action: { type: 'expire' },
      });
    }
  });
});

describe('GitHub Actions の push 用ロール', () => {
  const { role, attached } = findRole('ImagePushRole');

  test('OIDC プロバイダーは GitHub で、audience は STS だけ', () => {
    template.resourceCountIs('AWS::IAM::OIDCProvider', 1);
    template.hasResourceProperties('AWS::IAM::OIDCProvider', {
      Url: 'https://token.actions.githubusercontent.com',
      ClientIdList: ['sts.amazonaws.com'],
    });
  });

  test('引き受けられるのは、このリポジトリの main ブランチの実行だけ', () => {
    expectTrustOnly(
      role,
      'repo:hiro-53-RareTECH@194663299/saunaBiyori@1493845438:ref:refs/heads/main',
    );
  });

  test('権限は、2つのリポジトリへの push とログインだけ', () => {
    expect(attached).toHaveLength(1);
    const [policy] = attached;
    expect(role.Properties.ManagedPolicyArns).toBeUndefined();
    expect(role.Properties.Policies).toBeUndefined();

    expect(policy.Properties.PolicyDocument.Statement).toEqual([
      {
        Effect: 'Allow',
        Action: [
          'ecr:BatchCheckLayerAvailability',
          'ecr:BatchGetImage',
          'ecr:CompleteLayerUpload',
          'ecr:InitiateLayerUpload',
          'ecr:PutImage',
          'ecr:UploadLayerPart',
        ],
        Resource: expect.any(Array),
      },
      { Effect: 'Allow', Action: 'ecr:GetAuthorizationToken', Resource: '*' },
    ]);
    const arns = policy.Properties.PolicyDocument.Statement[0].Resource;
    expect(arns.map((arn: { 'Fn::GetAtt': string[] }) => arn['Fn::GetAtt']).sort()).toEqual(
      Object.keys(repositories)
        .sort()
        .map((id) => [id, 'Arn']),
    );
  });
});

describe('GitHub Actions のデプロイ用ロール', () => {
  const { role, attached } = findRole('DeployRole');

  test('引き受けられるのは、このリポジトリの Environments の dev のジョブだけ', () => {
    expectTrustOnly(
      role,
      'repo:hiro-53-RareTECH@194663299/saunaBiyori@1493845438:environment:dev',
    );
  });

  test('権限は、CDK の bootstrap のロールの引き受けだけ', () => {
    expect(role.Properties.ManagedPolicyArns).toBeUndefined();
    expect(role.Properties.Policies).toBeUndefined();
    expect(attached).toHaveLength(1);

    const statements = attached[0].Properties.PolicyDocument.Statement;
    expect(statements).toHaveLength(1);
    const { Resource: resource, ...rest } = statements[0];
    expect(rest).toEqual({ Effect: 'Allow', Action: 'sts:AssumeRole' });
    // ARN は 'arn:'、パーティション、'...' の結合になる。パーティションだけ置き換えて全体を比べる
    expect(
      resource['Fn::Join'][1].map((part: unknown) => (typeof part === 'string' ? part : 'aws')).join(''),
    ).toBe('arn:aws:iam::123456789012:role/cdk-hnb659fds-*');
  });
});

test('AWS への問い合わせ（lookup）をしない（cdk.context.json にアカウント ID を残さない）', () => {
  expect(app.synth().manifest.missing ?? []).toEqual([]);
});
