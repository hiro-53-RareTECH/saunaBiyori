import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { AppStack } from '../lib/app-stack';
import { AuthStack } from '../lib/auth-stack';
import { resolveHostedZoneId, resolveImageTag } from '../lib/config';
import { DataStack } from '../lib/data-stack';
import { EcrStack } from '../lib/ecr-stack';
import { NetworkStack } from '../lib/network-stack';

const IMAGE_TAG = '0123456789abcdef0123456789abcdef01234567';
const HOSTED_ZONE_ID = 'Z00000000000000000000';

const env = { account: '123456789012', region: 'ap-northeast-1' };
// フラグで権限やスタック間の参照が変わるので、実際の synth と同じ cdk.json の設定で確かめる
const { context } = JSON.parse(readFileSync(join(__dirname, '../cdk.json'), 'utf8'));
const app = new App({ context });
const network = new NetworkStack(app, 'TestNetwork', { env });
const data = new DataStack(app, 'TestData', {
  env,
  vpc: network.vpc,
  springSecurityGroup: network.springSecurityGroup,
});
const ecr = new EcrStack(app, 'TestEcr', { env, envName: 'dev' });
const auth = new AuthStack(app, 'TestAuth', { env, envName: 'dev' });
const stack = new AppStack(app, 'TestApp', {
  env,
  envName: 'dev',
  imageTag: IMAGE_TAG,
  hostedZoneId: HOSTED_ZONE_ID,
  vpc: network.vpc,
  springSecurityGroup: network.springSecurityGroup,
  database: data.database,
  photoBucket: data.photoBucket,
  frontendRepository: ecr.frontendRepository,
  backendRepository: ecr.backendRepository,
});
const template = Template.fromStack(stack);

const resources = (type: string) => Object.entries(template.findResources(type));
/** 論理 ID が prefix で始まるリソース（1つだけ） */
function resource(type: string, prefix: string): { id: string; [key: string]: any } {
  const found = resources(type).filter(([id]) => id.startsWith(prefix));
  expect(found).toHaveLength(1);
  return { id: found[0][0], ...found[0][1] };
}
/** ロールに付いたポリシーの文。それ以外の付け方をしていないことも確かめる */
function statements(rolePrefix: string) {
  const role = resource('AWS::IAM::Role', rolePrefix);
  expect(role.Properties.ManagedPolicyArns).toBeUndefined();
  expect(role.Properties.Policies).toBeUndefined();
  return resources('AWS::IAM::Policy')
    .filter(([, p]) => p.Properties.Roles.some((r: { Ref: string }) => r.Ref === role.id))
    .flatMap(([, p]) => p.Properties.PolicyDocument.Statement);
}

describe('ECS', () => {
  test('nginx と Spring の2サービスが、希望タスク数 2 で動く', () => {
    template.resourceCountIs('AWS::ECS::Service', 2);
    template.allResourcesProperties('AWS::ECS::Service', { DesiredCount: 2, LaunchType: 'FARGATE' });
  });

  test('App サブネットに置き、パブリック IP を割り当てない', () => {
    for (const [, service] of resources('AWS::ECS::Service')) {
      const config = service.Properties.NetworkConfiguration.AwsvpcConfiguration;
      expect(config.AssignPublicIp).toBe('DISABLED');
      expect(config.Subnets).toHaveLength(2);
      for (const subnet of config.Subnets) expect(JSON.stringify(subnet)).toContain('AppSubnet');
    }
  });

  test('サーキットブレーカー（ロールバックあり）と ECS Exec が有効', () => {
    template.allResourcesProperties('AWS::ECS::Service', {
      DeploymentConfiguration: Match.objectLike({
        DeploymentCircuitBreaker: { Enable: true, Rollback: true },
      }),
      EnableExecuteCommand: true,
    });
  });

  test.each([
    ['FrontendTask', 'FrontendRepository', '256', '512'],
    ['SpringTask', 'BackendRepository', '512', '1024'],
  ])('%s は、%s の imageTag のイメージを使う', (task, repository, cpu, memory) => {
    const found = resources('AWS::ECS::TaskDefinition').filter(([id]) => id.startsWith(task));
    expect(found).toHaveLength(1);
    const { Properties: props } = found[0][1];
    expect([props.Cpu, props.Memory]).toEqual([cpu, memory]);
    const image = JSON.stringify(props.ContainerDefinitions[0].Image);
    expect(image).toContain(repository);
    expect(image).toContain(`:${IMAGE_TAG}`);
  });

  test('Spring には接続先とシークレットの ARN だけを渡し、パスワードは渡さない', () => {
    const [container] = resource('AWS::ECS::TaskDefinition', 'SpringTask').Properties
      .ContainerDefinitions;
    expect(container.Environment.map((e: { Name: string }) => e.Name).sort()).toEqual([
      'DB_HOST',
      'DB_SECRET_ARN',
      'S3_BUCKET',
      'S3_REGION',
      'SPRING_PROFILES_ACTIVE',
      'USER_POOL_CLIENT_ID',
      'USER_POOL_ID',
    ]);
    expect(container.Environment).toContainEqual({ Name: 'SPRING_PROFILES_ACTIVE', Value: 'aws' });
    expect(container.Secrets).toBeUndefined();
    expect(JSON.stringify(template.toJSON())).not.toContain('{{resolve:secretsmanager');
  });

  test('ログの保存期間は1か月', () => {
    template.resourceCountIs('AWS::Logs::LogGroup', 2);
    template.allResourcesProperties('AWS::Logs::LogGroup', { RetentionInDays: 30 });
  });

  test('Spring は、DB への接続を待つ2分より長く起動を待つ', () => {
    const service = resource('AWS::ECS::Service', 'SpringService');
    expect(service.Properties.HealthCheckGracePeriodSeconds).toBeGreaterThan(120);
  });
});

describe('IAM', () => {
  const EXEC = {
    Effect: 'Allow',
    Action: [
      'ssmmessages:CreateControlChannel',
      'ssmmessages:CreateDataChannel',
      'ssmmessages:OpenControlChannel',
      'ssmmessages:OpenDataChannel',
    ],
    Resource: '*',
  };

  test('Spring のタスクロールは、写真バケットと RDS のシークレット、ECS Exec だけ', () => {
    const found = statements('SpringTaskTaskRole');
    expect(found).toHaveLength(4);
    expect(found).toContainEqual(EXEC);
    const by = (action: string) => found.find((s) => [s.Action].flat().includes(action));

    const secret = by('secretsmanager:GetSecretValue');
    expect([...secret.Action].sort()).toEqual([
      'secretsmanager:DescribeSecret',
      'secretsmanager:GetSecretValue',
    ]);
    expect(JSON.stringify(secret.Resource)).toContain('MasterUserSecret');

    const objects = by('s3:GetObject');
    expect([...objects.Action].sort()).toEqual([
      's3:DeleteObject',
      's3:GetObject',
      's3:PutObject',
    ]);
    expect(objects.Resource['Fn::Join'][1]).toEqual([bucketArn(), '/users/*']);
  });

  test('s3:ListBucket の対象は、写真バケットの ARN だけ', () => {
    const list = statements('SpringTaskTaskRole').filter((s) =>
      [s.Action].flat().includes('s3:ListBucket'),
    );
    expect(list).toEqual([{ Effect: 'Allow', Action: 's3:ListBucket', Resource: bucketArn() }]);
  });

  test('nginx のタスクロールは ECS Exec だけ', () => {
    expect(statements('FrontendTaskTaskRole')).toEqual([EXEC]);
  });

  test.each(['FrontendTaskExecutionRole', 'SpringTaskExecutionRole'])(
    '%s は ECR の pull とログ出力だけ',
    (role) => {
      const actions = statements(role).flatMap((s) => [s.Action].flat());
      expect(actions.sort()).toEqual([
        'ecr:BatchCheckLayerAvailability',
        'ecr:BatchGetImage',
        'ecr:GetAuthorizationToken',
        'ecr:GetDownloadUrlForLayer',
        'logs:CreateLogStream',
        'logs:PutLogEvents',
      ]);
    },
  );

  /** DataStack の写真バケットの ARN への参照そのもの */
  function bucketArn() {
    return {
      'Fn::GetStackOutput': {
        StackName: 'TestData',
        Region: 'ap-northeast-1',
        OutputName: expect.stringMatching(/PhotoBucket.*Arn/),
      },
    };
  }
});

describe('セキュリティグループ（docs/architecture.md の表）', () => {
  const ALL_OUTBOUND = [expect.objectContaining({ CidrIp: '0.0.0.0/0', IpProtocol: '-1' })];

  test('ALB は 443 と 80 だけを、インターネットに開ける', () => {
    const sg = resource('AWS::EC2::SecurityGroup', 'AlbSecurityGroup');
    expect(
      sg.Properties.SecurityGroupIngress.map((r: Record<string, unknown>) => [
        r.CidrIp,
        r.IpProtocol,
        r.FromPort,
        r.ToPort,
      ]),
    ).toEqual([
      ['0.0.0.0/0', 'tcp', 443, 443],
      ['0.0.0.0/0', 'tcp', 80, 80],
    ]);
    expect(sg.Properties.SecurityGroupEgress).toEqual(ALL_OUTBOUND);
  });

  test('nginx の 80 と Spring の 8080 は、ALB の SG からだけ', () => {
    template.resourceCountIs('AWS::EC2::SecurityGroup', 2);
    const alb = resource('AWS::EC2::SecurityGroup', 'AlbSecurityGroup').id;
    const frontend = resource('AWS::EC2::SecurityGroup', 'FrontendSecurityGroup');
    expect(frontend.Properties.SecurityGroupIngress).toBeUndefined();
    expect(frontend.Properties.SecurityGroupEgress).toEqual(ALL_OUTBOUND);

    const rules = resources('AWS::EC2::SecurityGroupIngress').map(([, r]) => r.Properties);
    expect(rules).toHaveLength(2);
    for (const rule of rules) {
      expect(rule.SourceSecurityGroupId).toEqual({ 'Fn::GetAtt': [alb, 'GroupId'] });
      expect(rule.IpProtocol).toBe('tcp');
      expect(rule.FromPort).toBe(rule.ToPort);
      for (const cidr of ['CidrIp', 'CidrIpv6']) expect(rule).not.toHaveProperty(cidr);
    }
    const byPort = (port: number) => rules.find((r) => r.FromPort === port);
    expect(byPort(80)?.GroupId).toEqual({ 'Fn::GetAtt': [frontend.id, 'GroupId'] });
    expect(JSON.stringify(byPort(8080)?.GroupId)).toContain('SpringSecurityGroup');
  });

  test('サービスには、それぞれの SG だけを付ける', () => {
    const groups = (name: string) =>
      resource('AWS::ECS::Service', name).Properties.NetworkConfiguration.AwsvpcConfiguration
        .SecurityGroups;
    expect(groups('FrontendService')).toHaveLength(1);
    expect(JSON.stringify(groups('FrontendService'))).toContain('FrontendSecurityGroup');
    expect(groups('SpringService')).toHaveLength(1);
    expect(JSON.stringify(groups('SpringService'))).toContain('SpringSecurityGroup');
  });
});

describe('ALB', () => {
  test('インターネット向けで、Public サブネットに置く', () => {
    const alb = resource('AWS::ElasticLoadBalancingV2::LoadBalancer', 'Alb');
    expect(alb.Properties.Scheme).toBe('internet-facing');
    expect(JSON.stringify(alb.Properties.Subnets)).toContain('PublicSubnet1');
    expect(JSON.stringify(alb.Properties.Subnets)).toContain('PublicSubnet2');
  });

  test('80 は HTTPS へリダイレクトする', () => {
    template.resourceCountIs('AWS::ElasticLoadBalancingV2::Listener', 2);
    template.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener', {
      Port: 80,
      DefaultActions: [
        {
          Type: 'redirect',
          RedirectConfig: { Protocol: 'HTTPS', Port: '443', StatusCode: 'HTTP_301' },
        },
      ],
    });
  });

  test('443 は証明書を使い、既定で nginx へ転送する', () => {
    const certificate = resource('AWS::CertificateManager::Certificate', 'Certificate').id;
    const target = resource('AWS::ElasticLoadBalancingV2::TargetGroup', 'FrontendTargetGroup').id;
    template.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener', {
      Port: 443,
      Protocol: 'HTTPS',
      Certificates: [{ CertificateArn: { Ref: certificate } }],
      DefaultActions: [{ Type: 'forward', TargetGroupArn: { Ref: target } }],
    });
  });

  test('/api/* は、JWT（iss・token_use・client_id）を検証してから Spring へ転送する', () => {
    // ほかにルールがない（JWT 検証なしで Spring に届く経路がない）ことも確かめる
    template.resourceCountIs('AWS::ElasticLoadBalancingV2::ListenerRule', 1);
    const rule = resource('AWS::ElasticLoadBalancingV2::ListenerRule', 'ApiRule').Properties;
    expect(rule.Conditions).toEqual([
      { Field: 'path-pattern', PathPatternConfig: { Values: ['/api/*'] } },
    ]);
    const poolId = parameterRef('/sauna-biyori/dev/cognito/user-pool-id');
    const clientId = parameterRef('/sauna-biyori/dev/cognito/user-pool-client-id');
    const issuer = 'https://cognito-idp.ap-northeast-1.amazonaws.com/';
    const target = resource('AWS::ElasticLoadBalancingV2::TargetGroup', 'SpringTargetGroup').id;
    expect(rule.Actions).toEqual([
      {
        Type: 'jwt-validation',
        Order: 1,
        JwtValidationConfig: {
          Issuer: { 'Fn::Join': ['', [issuer, poolId]] },
          JwksEndpoint: { 'Fn::Join': ['', [issuer, poolId, '/.well-known/jwks.json']] },
          AdditionalClaims: [
            { Name: 'token_use', Format: 'single-string', Values: ['access'] },
            { Name: 'client_id', Format: 'single-string', Values: [clientId] },
          ],
        },
      },
      { Type: 'forward', Order: 2, TargetGroupArn: { Ref: target } },
    ]);
  });

  test('Spring のサービスは、/api/* のルールのあとに作る', () => {
    const rule = resource('AWS::ElasticLoadBalancingV2::ListenerRule', 'ApiRule').id;
    expect(resource('AWS::ECS::Service', 'SpringService').DependsOn).toContain(rule);
  });

  test.each([
    ['FrontendTargetGroup', 80, '/healthz'],
    ['SpringTargetGroup', 8080, '/actuator/health'],
  ])('%s はポート %d で、%s をヘルスチェックする', (id, port, path) => {
    const group = resource('AWS::ElasticLoadBalancingV2::TargetGroup', id).Properties;
    expect(group).toMatchObject({ Port: port, Protocol: 'HTTP', HealthCheckPath: path });
  });
});

describe('DNS・証明書', () => {
  test('証明書は sauna-biyori.com だけで、DNS 検証', () => {
    template.resourceCountIs('AWS::CertificateManager::Certificate', 1);
    template.hasResourceProperties('AWS::CertificateManager::Certificate', {
      DomainName: 'sauna-biyori.com',
      SubjectAlternativeNames: Match.absent(),
      ValidationMethod: 'DNS',
      DomainValidationOptions: [{ DomainName: 'sauna-biyori.com', HostedZoneId: HOSTED_ZONE_ID }],
    });
  });

  test('レコードは、sauna-biyori.com から ALB への A（Alias）だけ', () => {
    template.resourceCountIs('AWS::Route53::RecordSet', 1);
    const record = resource('AWS::Route53::RecordSet', 'AliasRecord').Properties;
    const alb = resource('AWS::ElasticLoadBalancingV2::LoadBalancer', 'Alb').id;
    expect(record).toMatchObject({
      Name: 'sauna-biyori.com.',
      Type: 'A',
      HostedZoneId: HOSTED_ZONE_ID,
    });
    expect(JSON.stringify(record.AliasTarget.DNSName)).toContain(alb);
  });

  test('ホストゾーンは作らない', () => {
    template.resourceCountIs('AWS::Route53::HostedZone', 0);
  });
});

describe('WAF', () => {
  test('マネージドルール3つと IP レート制限を、ALB に関連付ける', () => {
    const acl = resource('AWS::WAFv2::WebACL', 'WebAcl');
    const rules = acl.Properties.Rules;
    expect(
      rules.map((r: any) => r.Statement.ManagedRuleGroupStatement?.Name ?? r.Name),
    ).toEqual([
      'RateLimitPerIp',
      'AWSManagedRulesCommonRuleSet',
      'AWSManagedRulesKnownBadInputsRuleSet',
      'AWSManagedRulesSQLiRuleSet',
    ]);
    expect(rules[0]).toMatchObject({
      Action: { Block: {} },
      Statement: { RateBasedStatement: { AggregateKeyType: 'IP', Limit: 1000 } },
    });
    // Count にすると検知するだけで止めない
    for (const rule of rules.slice(1)) expect(rule.OverrideAction).toEqual({ None: {} });
    template.hasResourceProperties('AWS::WAFv2::WebACLAssociation', {
      ResourceArn: { Ref: resource('AWS::ElasticLoadBalancingV2::LoadBalancer', 'Alb').id },
      WebACLArn: { 'Fn::GetAtt': [acl.id, 'Arn'] },
    });
  });
});

describe('Cognito の ID', () => {
  test('AuthStack が SSM パラメータに書き、AppStack が同じ名前から読む', () => {
    const written = Object.values(
      Template.fromStack(auth).findResources('AWS::SSM::Parameter'),
    ).map((p) => p.Properties.Name);
    const read = Object.values(template.toJSON().Parameters as Record<string, any>)
      .filter((p) => p.Default.startsWith('/sauna-biyori/'))
      .map((p) => p.Default);
    expect(written).toHaveLength(2);
    expect(read.sort()).toEqual(written.sort());
  });
});

describe('-c の値', () => {
  test('imageTag は 40桁の SHA だけ受け付ける', () => {
    expect(resolveImageTag(IMAGE_TAG)).toBe(IMAGE_TAG);
    for (const value of [undefined, '', 'latest', '2327f3b', `${IMAGE_TAG}0`]) {
      expect(() => resolveImageTag(value)).toThrow('imageTag');
    }
  });

  test('hostedZoneId は Z で始まる ID だけ受け付け、エラーに値を表示しない', () => {
    expect(resolveHostedZoneId(HOSTED_ZONE_ID)).toBe(HOSTED_ZONE_ID);
    for (const value of [undefined, '', '/hostedzone/Z000000']) {
      expect(() => resolveHostedZoneId(value)).toThrow('hostedZoneId');
    }
    expect(() => resolveHostedZoneId('secret-value')).toThrow(/^(?!.*secret-value)/);
  });

  test.each([
    ['imageTag', { env: 'dev', hostedZoneId: HOSTED_ZONE_ID }],
    ['hostedZoneId', { env: 'dev', imageTag: IMAGE_TAG }],
  ])('%s がないと、synth が失敗する', (name, given) => {
    const result = spawnSync('npx', ['tsx', 'bin/infra.ts'], {
      cwd: join(__dirname, '..'),
      env: { ...process.env, CDK_CONTEXT_JSON: JSON.stringify(given) },
      encoding: 'utf8',
    });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain(`-c ${name}=`);
  }, 30_000);
});

test('description は ASCII だけ（日本語は CloudFormation で化ける）', () => {
  JSON.stringify(template.toJSON(), (key, value) => {
    if (/Description$/.test(key) && typeof value === 'string') {
      expect(value).toMatch(/^[\x20-\x7e]*$/);
    }
    return value;
  });
});

test('AWS への問い合わせ（lookup）をしない（cdk.context.json にアカウント ID を残さない）', () => {
  expect(app.synth().manifest.missing ?? []).toEqual([]);
});

/** SSM パラメータを読む CloudFormation のパラメータへの Ref */
function parameterRef(name: string) {
  const found = Object.entries(template.toJSON().Parameters as Record<string, any>).filter(
    ([, p]) => p.Default === name,
  );
  expect(found).toHaveLength(1);
  return { Ref: found[0][0] };
}
