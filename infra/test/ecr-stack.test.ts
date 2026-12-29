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
const [role] = Object.values(template.findResources('AWS::IAM::Role'));
const [policy] = Object.values(template.findResources('AWS::IAM::Policy'));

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

  test('新しい順に 10 個だけ残す', () => {
    for (const repository of Object.values(repositories)) {
      const { rules } = JSON.parse(repository.Properties.LifecyclePolicy.LifecyclePolicyText);
      expect(rules).toHaveLength(1);
      expect(rules[0]).toMatchObject({
        selection: { tagStatus: 'any', countType: 'imageCountMoreThan', countNumber: 10 },
        action: { type: 'expire' },
      });
    }
  });
});

describe('GitHub Actions の push 用ロール', () => {
  test('OIDC プロバイダーは GitHub で、audience は STS だけ', () => {
    template.resourceCountIs('AWS::IAM::OIDCProvider', 1);
    template.hasResourceProperties('AWS::IAM::OIDCProvider', {
      Url: 'https://token.actions.githubusercontent.com',
      ClientIdList: ['sts.amazonaws.com'],
    });
  });

  test('引き受けられるのは、このリポジトリの main ブランチの実行だけ', () => {
    template.resourceCountIs('AWS::IAM::Role', 1);
    const [providerId] = Object.keys(template.findResources('AWS::IAM::OIDCProvider'));
    // 部分一致では余分な許可を見落とすので、信頼ポリシー全体を比べる
    expect(role.Properties.AssumeRolePolicyDocument.Statement).toEqual([
      {
        Effect: 'Allow',
        Action: 'sts:AssumeRoleWithWebIdentity',
        Principal: { Federated: { Ref: providerId } },
        Condition: {
          StringEquals: {
            'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
            'token.actions.githubusercontent.com:sub':
              'repo:hiro-53-RareTECH@194663299/saunaBiyori@1493845438:ref:refs/heads/main',
          },
        },
      },
    ]);
  });

  test('権限は、2つのリポジトリへの push とログインだけ', () => {
    template.resourceCountIs('AWS::IAM::Policy', 1);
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

test('AWS への問い合わせ（lookup）をしない（cdk.context.json にアカウント ID を残さない）', () => {
  expect(app.synth().manifest.missing ?? []).toEqual([]);
});
