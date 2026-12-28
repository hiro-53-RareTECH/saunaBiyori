import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { DataStack } from '../lib/data-stack';
import { NetworkStack } from '../lib/network-stack';

const env = { account: '123456789012', region: 'ap-northeast-1' };
const app = new App();
const network = new NetworkStack(app, 'TestNetwork', { env });
const data = new DataStack(app, 'TestData', {
  env,
  vpc: network.vpc,
  springSecurityGroup: network.springSecurityGroup,
});
const template = Template.fromStack(data);

describe('DataStack: RDS', () => {
  test('マルチAZ・最小のインスタンスクラスの PostgreSQL 18 で、パブリックアクセスなし・暗号化あり', () => {
    template.resourceCountIs('AWS::RDS::DBInstance', 1);
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      Engine: 'postgres',
      EngineVersion: '18',
      DBInstanceClass: 'db.t4g.micro',
      MultiAZ: true,
      PubliclyAccessible: false,
      StorageEncrypted: true,
      StorageType: 'gp3',
      AllocatedStorage: '20',
      BackupRetentionPeriod: 7,
    });
  });

  test('削除・置き換え時に残す（RETAIN）。削除保護も有効', () => {
    template.hasResource('AWS::RDS::DBInstance', {
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
      Properties: { DeletionProtection: true },
    });
  });

  test('パスワードは RDS が Secrets Manager で管理し、テンプレートには書かない', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      DBName: 'sauna',
      MasterUsername: 'sauna',
      ManageMasterUserPassword: true,
      MasterUserPassword: Match.absent(),
    });
    expect(data.database.secret).toBeDefined();
  });

  test('NetworkStack の Db サブネット2つに置く', () => {
    const dbSubnets = network.vpc.selectSubnets({ subnetGroupName: 'Db' }).subnetIds;
    expect(dbSubnets).toHaveLength(2);
    template.resourceCountIs('AWS::RDS::DBSubnetGroup', 1);
    const [group] = Object.values(template.findResources('AWS::RDS::DBSubnetGroup'));
    const ids = group.Properties.SubnetIds.map((id: unknown) => JSON.stringify(id));
    expect(ids).toEqual([
      expect.stringContaining('DbSubnet1'),
      expect.stringContaining('DbSubnet2'),
    ]);
  });

  test('セキュリティグループは Spring の SG からの 5432 だけ許可する', () => {
    template.resourceCountIs('AWS::EC2::SecurityGroup', 1);
    template.hasResourceProperties('AWS::EC2::SecurityGroup', {
      SecurityGroupIngress: Match.absent(),
    });
    template.resourceCountIs('AWS::EC2::SecurityGroupIngress', 1);
    const [sgId] = Object.keys(template.findResources('AWS::EC2::SecurityGroup'));
    const [rule] = Object.values(template.findResources('AWS::EC2::SecurityGroupIngress'));
    expect(rule.Properties).toMatchObject({
      IpProtocol: 'tcp',
      FromPort: 5432,
      ToPort: 5432,
      GroupId: { 'Fn::GetAtt': [sgId, 'GroupId'] },
    });
    expect(JSON.stringify(rule.Properties.SourceSecurityGroupId)).toContain('SpringSecurityGroup');
    for (const cidr of ['CidrIp', 'CidrIpv6', 'SourcePrefixListId']) {
      expect(rule.Properties).not.toHaveProperty(cidr);
    }
    // RDS に付いている SG はこの1つだけ
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      VPCSecurityGroups: [{ 'Fn::GetAtt': [sgId, 'GroupId'] }],
    });
  });

  test('RDS のロググループの保存期間は1か月', () => {
    template.hasResourceProperties('AWS::RDS::DBInstance', {
      EnableCloudwatchLogsExports: ['postgresql'],
    });
    const [dbId] = Object.keys(template.findResources('AWS::RDS::DBInstance'));
    template.resourceCountIs('Custom::LogRetention', 1);
    template.hasResourceProperties('Custom::LogRetention', {
      LogGroupName: {
        'Fn::Join': ['', ['/aws/rds/instance/', { Ref: dbId }, '/postgresql']],
      },
      RetentionInDays: 30,
    });
  });
});

describe('DataStack: 写真バケット', () => {
  test('パブリックアクセスをすべてブロックする', () => {
    template.resourceCountIs('AWS::S3::Bucket', 1);
    template.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
  });

  test('削除・置き換え時に残す（RETAIN）', () => {
    template.hasResource('AWS::S3::Bucket', {
      DeletionPolicy: 'Retain',
      UpdateReplacePolicy: 'Retain',
    });
  });

  test('CORS は https://sauna-biyori.com からの GET・PUT だけ', () => {
    const [bucket] = Object.values(template.findResources('AWS::S3::Bucket'));
    const rules = bucket.Properties.CorsConfiguration.CorsRules;
    expect(rules).toHaveLength(1);
    expect(rules[0].AllowedOrigins).toEqual(['https://sauna-biyori.com']);
    expect([...rules[0].AllowedMethods].sort()).toEqual(['GET', 'PUT']);
  });

  test('HTTPS でない通信を拒否し、許可のポリシーは付けない', () => {
    const [policy] = Object.values(template.findResources('AWS::S3::BucketPolicy'));
    const statements = policy.Properties.PolicyDocument.Statement;
    expect(statements).toHaveLength(1);
    expect(statements[0]).toMatchObject({
      Effect: 'Deny',
      Condition: { Bool: { 'aws:SecureTransport': 'false' } },
    });
  });
});

test.each([
  ['NetworkStack', Template.fromStack(network)],
  ['DataStack', template],
])('%s の description は ASCII だけ（日本語は CloudFormation で化ける）', (_name, target) => {
  const descriptions: string[] = [];
  JSON.stringify(target.toJSON(), (key, value) => {
    if (/Description$/.test(key) && typeof value === 'string') descriptions.push(value);
    return value;
  });
  expect(descriptions.length).toBeGreaterThan(0);
  for (const description of descriptions) {
    expect(description).toMatch(/^[\x20-\x7e]*$/);
  }
});
