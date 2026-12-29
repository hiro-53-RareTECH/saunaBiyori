import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { NetworkStack } from '../lib/network-stack';

const app = new App();
const stack = new NetworkStack(app, 'TestNetwork', {
  env: { account: '123456789012', region: 'ap-northeast-1' },
});
const template = Template.fromStack(stack);

/** サブネットの種類（Public・App・Db）ごとの論理 ID とプロパティ */
function subnets(group: string) {
  return Object.entries(
    template.findResources('AWS::EC2::Subnet', {
      Properties: { Tags: Match.arrayWith([{ Key: 'aws-cdk:subnet-name', Value: group }]) },
    }),
  ).map(([logicalId, resource]) => ({ logicalId, ...resource.Properties }));
}

/** サブネットの種類ごとの、ルートテーブルにあるルート */
function routes(group: string) {
  const subnetIds = subnets(group).map((s) => s.logicalId);
  const tableIds = Object.values(
    template.findResources('AWS::EC2::SubnetRouteTableAssociation'),
  )
    .filter((a) => subnetIds.includes(a.Properties.SubnetId.Ref))
    .map((a) => a.Properties.RouteTableId.Ref as string);
  // 対応するルートテーブルを見つけられていないのに「ルートなし」と判定しないようにする
  expect(tableIds).toHaveLength(2);
  const all = Object.values(template.findResources('AWS::EC2::Route')).map((r) => r.Properties);
  return { tableIds, routes: all.filter((r) => tableIds.includes(r.RouteTableId.Ref)) };
}

describe('NetworkStack', () => {
  test('VPC は 10.0.0.0/16', () => {
    template.resourceCountIs('AWS::EC2::VPC', 1);
    template.hasResourceProperties('AWS::EC2::VPC', { CidrBlock: '10.0.0.0/16' });
  });

  test.each([
    ['Public', '10.0.0.0/24', '10.0.1.0/24'],
    ['App', '10.0.10.0/24', '10.0.11.0/24'],
    ['Db', '10.0.20.0/24', '10.0.21.0/24'],
  ])('%s サブネットは 1a が %s、1c が %s（docs/architecture.md の表）', (group, a, c) => {
    expect(subnets(group).map((s) => [s.AvailabilityZone, s.CidrBlock])).toEqual([
      ['ap-northeast-1a', a],
      ['ap-northeast-1c', c],
    ]);
  });

  test('サブネットは6つだけ（予約した範囲は作らない）', () => {
    template.resourceCountIs('AWS::EC2::Subnet', 6);
  });

  test.each(['App', 'Db'])('%s サブネットはパブリック IP を割り当てない', (group) => {
    const found = subnets(group);
    expect(found).toHaveLength(2);
    for (const subnet of found) {
      expect(subnet.MapPublicIpOnLaunch).toBe(false);
    }
  });

  test('NAT Gateway は 1a のパブリックサブネットに1台だけ', () => {
    template.resourceCountIs('AWS::EC2::NatGateway', 1);
    const publicA = subnets('Public').find((s) => s.AvailabilityZone === 'ap-northeast-1a');
    template.hasResourceProperties('AWS::EC2::NatGateway', {
      SubnetId: { Ref: publicA?.logicalId },
    });
  });

  test('App サブネットの外向き通信は、両 AZ とも NAT Gateway を通る（インターネットから直接届かない）', () => {
    const app = routes('App').routes;
    expect(app).toHaveLength(2);
    for (const route of app) {
      expect(route.DestinationCidrBlock).toBe('0.0.0.0/0');
      expect(route.NatGatewayId).toBeDefined();
      expect(route.GatewayId).toBeUndefined();
    }
  });

  test('Db サブネットには外向きのルートがない', () => {
    expect(routes('Db').routes).toEqual([]);
  });

  test('S3 はゲートウェイ型エンドポイントで、App サブネットのルートテーブルだけに付ける', () => {
    template.resourceCountIs('AWS::EC2::VPCEndpoint', 1);
    template.hasResourceProperties('AWS::EC2::VPCEndpoint', {
      VpcEndpointType: 'Gateway',
      RouteTableIds: routes('App').tableIds.map((id) => ({ Ref: id })),
    });
    expect(JSON.stringify(template.findResources('AWS::EC2::VPCEndpoint'))).toContain('.s3');
  });

  test('VPC Flow Logs は全通信を CloudWatch Logs に出し、1か月保存する', () => {
    template.resourceCountIs('AWS::Logs::LogGroup', 1);
    template.hasResourceProperties('AWS::Logs::LogGroup', { RetentionInDays: 30 });
    template.hasResourceProperties('AWS::EC2::FlowLog', {
      ResourceType: 'VPC',
      TrafficType: 'ALL',
      LogDestinationType: 'cloud-watch-logs',
    });
  });

  test('Spring の SG にはインバウンドの許可がまだない（AppStack で ALB の SG からだけ許可する）', () => {
    template.resourceCountIs('AWS::EC2::SecurityGroup', 1);
    template.hasResourceProperties('AWS::EC2::SecurityGroup', {
      SecurityGroupIngress: Match.absent(),
    });
    template.resourceCountIs('AWS::EC2::SecurityGroupIngress', 0);
  });

  test('AWS への問い合わせ（lookup）をしない（cdk.context.json にアカウント ID を残さない）', () => {
    expect(app.synth().manifest.missing ?? []).toEqual([]);
  });
});
