import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import { EnvName, GITHUB_MAIN_SUBJECT } from './config';

export interface EcrStackProps extends StackProps {
  envName: EnvName;
}

/**
 * ECR のリポジトリと、GitHub Actions がイメージを push するための OIDC プロバイダー・ロール
 * （docs/architecture.md「IaC・デプロイ」、docs/decisions.md #69・#73・#77）。
 */
export class EcrStack extends Stack {
  readonly frontendRepository: ecr.Repository;
  readonly backendRepository: ecr.Repository;

  constructor(scope: Construct, id: string, props: EcrStackProps) {
    super(scope, id, props);

    // 名前は .github/workflows/push-image.yml でも使う。変えるときは両方を直す
    this.frontendRepository = this.createRepository(
      'FrontendRepository',
      `sauna-biyori-${props.envName}-frontend`,
    );
    this.backendRepository = this.createRepository(
      'BackendRepository',
      `sauna-biyori-${props.envName}-backend`,
    );

    // 同じ URL のプロバイダーは AWS アカウントに1つしか作れない
    const github = new iam.OidcProviderNative(this, 'GitHubOidcProvider', {
      url: 'https://token.actions.githubusercontent.com',
      clientIds: ['sts.amazonaws.com'],
    });

    const pushRole = new iam.Role(this, 'ImagePushRole', {
      description: 'GitHub Actions on the main branch pushes images to ECR',
      // main ブランチの実行だけが引き受けられる。StringLike やワイルドカードにしない
      assumedBy: new iam.WebIdentityPrincipal(github.oidcProviderArn, {
        StringEquals: {
          'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
          'token.actions.githubusercontent.com:sub': GITHUB_MAIN_SUBJECT,
        },
      }),
      maxSessionDuration: Duration.hours(1),
    });

    // grantPush には BatchGetImage がないので自分で書く（push の前に同じタグの有無を確認するのに必要）。
    // イメージの中身を取得する GetDownloadUrlForLayer は付けない
    pushRole.addToPolicy(
      new iam.PolicyStatement({
        actions: [
          'ecr:BatchCheckLayerAvailability',
          'ecr:BatchGetImage',
          'ecr:CompleteLayerUpload',
          'ecr:InitiateLayerUpload',
          'ecr:PutImage',
          'ecr:UploadLayerPart',
        ],
        resources: [
          this.frontendRepository.repositoryArn,
          this.backendRepository.repositoryArn,
        ],
      }),
    );
    // docker login 用。このアクションはリソースを絞れない（AWS の仕様）
    pushRole.addToPolicy(
      new iam.PolicyStatement({ actions: ['ecr:GetAuthorizationToken'], resources: ['*'] }),
    );

    new CfnOutput(this, 'ImagePushRoleArn', {
      value: pushRole.roleArn,
      description: 'Set as AWS_ECR_PUSH_ROLE_ARN in GitHub Secrets',
    });
  }

  private createRepository(id: string, repositoryName: string): ecr.Repository {
    return new ecr.Repository(this, id, {
      repositoryName,
      imageScanOnPush: true,
      // タグはコミットの SHA。あとから別のイメージに差し替えられないようにする
      imageTagMutability: ecr.TagMutability.IMMUTABLE,
      lifecycleRules: [{ description: 'Keep the 10 most recent images', maxImageCount: 10 }],
      // イメージは CI で作り直せるので、スタックの削除と一緒に消す（docs/decisions.md #73）
      removalPolicy: RemovalPolicy.DESTROY,
      emptyOnDelete: true,
    });
  }
}
