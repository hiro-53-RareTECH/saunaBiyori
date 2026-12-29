import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';
import { cognitoParameterNames, EnvName } from './config';

export interface AuthStackProps extends StackProps {
  envName: EnvName;
}

/**
 * Cognito ユーザープールとアプリクライアント。
 * ログイン・新規登録は React から Amplify で直接呼ぶ（docs/architecture.md「認証（Cognito）」）。
 */
export class AuthStack extends Stack {
  readonly userPool: cognito.UserPool;
  readonly userPoolClient: cognito.UserPoolClient;

  constructor(scope: Construct, id: string, props: AuthStackProps) {
    super(scope, id, props);

    this.userPool = new cognito.UserPool(this, 'UserPool', {
      userPoolName: `sauna-biyori-${props.envName}`,
      signInAliases: { email: true },
      selfSignUpEnabled: true,
      autoVerify: { email: true },
      userVerification: { emailStyle: cognito.VerificationEmailStyle.CODE },
      standardAttributes: {
        email: { required: true, mutable: true },
        // マイページでユーザー名を変更できるため mutable
        preferredUsername: { required: true, mutable: true },
      },
      // 画面の表示（8文字以上）に合わせ、文字種は要求しない（docs/decisions.md #35）
      passwordPolicy: {
        minLength: 8,
        requireLowercase: false,
        requireUppercase: false,
        requireDigits: false,
        requireSymbols: false,
      },
      // メールアドレス変更の確認が終わるまで、元のメールアドレスでサインインできるようにする
      keepOriginal: { email: true },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      // 作り直すとユーザーと sub（users.cognito_sub）が消えるため残す
      removalPolicy: RemovalPolicy.RETAIN,
    });

    this.userPoolClient = this.userPool.addClient('WebClient', {
      userPoolClientName: `sauna-biyori-${props.envName}-web`,
      // ブラウザ（SPA）から使うためシークレットなし
      generateSecret: false,
      // SRP のみ。リフレッシュトークンのフロー（ALLOW_REFRESH_TOKEN_AUTH）は Cognito が常に有効にする
      authFlows: { userSrp: true },
      // Hosted UI（OAuth）は使わない（画面は React の独自画面）。CDK の既定では有効になるため止める
      disableOAuth: true,
      preventUserExistenceErrors: true,
      // JWT はログアウト後も期限まで使えるため短めにする（docs/decisions.md #12・#36）
      accessTokenValidity: Duration.minutes(30),
      idTokenValidity: Duration.minutes(30),
      refreshTokenValidity: Duration.days(30),
    });

    // AppStack が deploy のときに読む。ID は秘密の値ではないので String でよい（docs/decisions.md #79）
    const parameterNames = cognitoParameterNames(props.envName);
    new ssm.StringParameter(this, 'UserPoolIdParameter', {
      parameterName: parameterNames.userPoolId,
      stringValue: this.userPool.userPoolId,
    });
    new ssm.StringParameter(this, 'UserPoolClientIdParameter', {
      parameterName: parameterNames.userPoolClientId,
      stringValue: this.userPoolClient.userPoolClientId,
    });

    // CloudFormation は日本語を「?」に化けさせて保存し、cdk diff に毎回差分が出るため description は英語で書く
    new CfnOutput(this, 'UserPoolId', {
      value: this.userPool.userPoolId,
      description: 'Set as USER_POOL_ID in .env',
    });
    new CfnOutput(this, 'UserPoolClientId', {
      value: this.userPoolClient.userPoolClientId,
      description: 'Set as USER_POOL_CLIENT_ID in .env',
    });
  }
}
