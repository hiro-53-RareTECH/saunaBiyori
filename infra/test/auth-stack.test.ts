import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { AuthStack } from '../lib/auth-stack';
import { resolveEnvName } from '../lib/config';

function synth(): Template {
  const app = new App();
  const stack = new AuthStack(app, 'TestAuth', {
    env: { account: '123456789012', region: 'ap-northeast-1' },
    envName: 'dev',
  });
  return Template.fromStack(stack);
}

describe('AuthStack', () => {
  const template = synth();

  test('ユーザープールは1つで、削除・置き換え時に残す（RETAIN）', () => {
    template.resourceCountIs('AWS::Cognito::UserPool', 1);
    template.hasResource('AWS::Cognito::UserPool', {
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
    });
  });

  test('メールアドレスでサインインし、自己サインアップを許可、メールで確認する', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      UserPoolName: 'sauna-biyori-dev',
      UsernameAttributes: ['email'],
      AutoVerifiedAttributes: ['email'],
      AdminCreateUserConfig: { AllowAdminCreateUserOnly: false },
      VerificationMessageTemplate: Match.objectLike({ DefaultEmailOption: 'CONFIRM_WITH_CODE' }),
      AccountRecoverySetting: {
        RecoveryMechanisms: [{ Name: 'verified_email', Priority: 1 }],
      },
    });
  });

  test('必須の属性は email と preferred_username', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      Schema: Match.arrayWith([
        { Name: 'email', Required: true, Mutable: true },
        { Name: 'preferred_username', Required: true, Mutable: true },
      ]),
    });
  });

  test('パスワードは8文字以上で、文字種は要求しない', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      Policies: {
        PasswordPolicy: Match.objectLike({
          MinimumLength: 8,
          RequireLowercase: false,
          RequireUppercase: false,
          RequireNumbers: false,
          RequireSymbols: false,
        }),
      },
    });
  });

  test('メールアドレス変更は確認が終わるまで元のアドレスを有効にしておく', () => {
    template.hasResourceProperties('AWS::Cognito::UserPool', {
      UserAttributeUpdateSettings: { AttributesRequireVerificationBeforeUpdate: ['email'] },
    });
  });

  test('アプリクライアントはシークレットなし、SRP とリフレッシュトークンだけ、OAuth は使わない', () => {
    template.resourceCountIs('AWS::Cognito::UserPoolClient', 1);
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      GenerateSecret: false,
      AllowedOAuthFlowsUserPoolClient: false,
      AllowedOAuthFlows: Match.absent(),
      CallbackURLs: Match.absent(),
    });
    const clients = template.findResources('AWS::Cognito::UserPoolClient');
    const flows = Object.values(clients)[0].Properties.ExplicitAuthFlows;
    expect([...flows].sort()).toEqual(['ALLOW_REFRESH_TOKEN_AUTH', 'ALLOW_USER_SRP_AUTH']);
  });

  test('アクセストークン・IDトークンは30分、リフレッシュトークンは30日', () => {
    template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
      AccessTokenValidity: 30,
      IdTokenValidity: 30,
      RefreshTokenValidity: 43200,
      TokenValidityUnits: { AccessToken: 'minutes', IdToken: 'minutes', RefreshToken: 'minutes' },
      PreventUserExistenceErrors: 'ENABLED',
    });
  });

  test('ユーザープールIDとクライアントIDを出力する', () => {
    template.hasOutput('UserPoolId', {});
    template.hasOutput('UserPoolClientId', {});
  });

  test('出力の説明は ASCII だけ（日本語は CloudFormation で化け、cdk diff に差分が出続ける）', () => {
    for (const output of Object.values(template.findOutputs('*'))) {
      expect(output.Description ?? '').toMatch(/^[\x20-\x7e]*$/);
    }
  });
});

describe('resolveEnvName', () => {
  test.each(['dev', 'prod'])('%s は受け付ける', (value) => {
    expect(resolveEnvName(value)).toBe(value);
  });

  test.each([undefined, '', 'staging', 'Dev'])('%p はエラー', (value) => {
    expect(() => resolveEnvName(value)).toThrow('-c env=');
  });
});
