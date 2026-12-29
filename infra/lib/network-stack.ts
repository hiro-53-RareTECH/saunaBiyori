import { RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import { AVAILABILITY_ZONES } from './config';

/** サブネットの種類。ほかのスタックは `vpcSubnets: { subnetGroupName: SUBNET_GROUP.db }` のように選ぶ */
export const SUBNET_GROUP = { public: 'Public', app: 'App', db: 'Db' } as const;

/**
 * VPC、NAT Gateway、S3 ゲートウェイ型エンドポイント、VPC Flow Logs（docs/architecture.md「ネットワーク」）。
 */
export class NetworkStack extends Stack {
  readonly vpc: ec2.Vpc;
  /** Spring のタスクの SG。RDS の SG が送信元に指定するため、DataStack・AppStack より先にここで作る */
  readonly springSecurityGroup: ec2.SecurityGroup;

  /**
   * AZ を固定する。既定の動作では AWS に問い合わせ（lookup）、結果がアカウント ID ごと
   * cdk.context.json に保存されてしまう（docs/decisions.md #70）
   */
  get availabilityZones(): string[] {
    return AVAILABILITY_ZONES;
  }

  constructor(scope: Construct, id: string, props: StackProps) {
    super(scope, id, props);

    const flowLogGroup = new logs.LogGroup(this, 'FlowLogGroup', {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    this.vpc = new ec2.Vpc(this, 'Vpc', {
      ipAddresses: ec2.IpAddresses.cidr('10.0.0.0/16'),
      availabilityZones: AVAILABILITY_ZONES,
      // コスト優先で 1a に1台だけ（docs/decisions.md #16）
      natGateways: 1,
      // CIDR は /24 を上から順に割り当てる。App を 10.0.10.0、Db を 10.0.20.0 から始めるため、間を予約して空ける
      subnetConfiguration: [
        {
          name: SUBNET_GROUP.public,
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
          // ALB・NAT Gateway は自分でパブリック IP を持つので、自動割り当ては不要
          mapPublicIpOnLaunch: false,
        },
        ...reservedSubnets('ReservedA'),
        { name: SUBNET_GROUP.app, subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS, cidrMask: 24 },
        ...reservedSubnets('ReservedB'),
        { name: SUBNET_GROUP.db, subnetType: ec2.SubnetType.PRIVATE_ISOLATED, cidrMask: 24 },
      ],
      gatewayEndpoints: {
        S3: {
          service: ec2.GatewayVpcEndpointAwsService.S3,
          subnets: [{ subnetGroupName: SUBNET_GROUP.app }],
        },
      },
      flowLogs: {
        CloudWatch: { destination: ec2.FlowLogDestination.toCloudWatchLogs(flowLogGroup) },
      },
    });

    // インバウンド（8080 ← ALB の SG）は、ALB を作る AppStack（5-5）で追加する
    this.springSecurityGroup = new ec2.SecurityGroup(this, 'SpringSecurityGroup', {
      vpc: this.vpc,
      description: 'Spring tasks',
    });
  }
}

/** 2AZ × 4種類 = /24 を8つ分、実際には作らずに空ける */
function reservedSubnets(prefix: string): ec2.SubnetConfiguration[] {
  return [1, 2, 3, 4].map((n) => ({
    name: `${prefix}${n}`,
    subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
    cidrMask: 24,
    reserved: true,
  }));
}
