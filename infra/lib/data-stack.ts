import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';
import { APP_ORIGIN } from './config';
import { SUBNET_GROUP } from './network-stack';

export interface DataStackProps extends StackProps {
  vpc: ec2.IVpc;
  /** RDS への接続を許可する Spring のタスクの SG */
  springSecurityGroup: ec2.ISecurityGroup;
}

/**
 * RDS for PostgreSQL（認証情報は Secrets Manager）と写真用 S3 バケット
 * （docs/architecture.md「データベース」「画像（S3）」、docs/decisions.md #75）。
 */
export class DataStack extends Stack {
  /** 認証情報のシークレットは `database.secret` */
  readonly database: rds.DatabaseInstance;
  /** 写真とプロフィール画像（`users/{id}/...`） */
  readonly photoBucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: DataStackProps) {
    super(scope, id, props);

    const databaseSecurityGroup = new ec2.SecurityGroup(this, 'DatabaseSecurityGroup', {
      vpc: props.vpc,
      description: 'RDS for PostgreSQL',
    });
    databaseSecurityGroup.addIngressRule(
      props.springSecurityGroup,
      ec2.Port.tcp(5432),
      'PostgreSQL from Spring tasks',
    );

    this.database = new rds.DatabaseInstance(this, 'Database', {
      // マイナーバージョンは RDS の自動アップグレードに任せる（固定すると cdk と実物がずれる）
      engine: rds.DatabaseInstanceEngine.postgres({ version: rds.PostgresEngineVersion.VER_18 }),
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO),
      multiAz: true,
      vpc: props.vpc,
      vpcSubnets: { subnetGroupName: SUBNET_GROUP.db },
      securityGroups: [databaseSecurityGroup],
      publiclyAccessible: false,
      databaseName: 'sauna',
      // パスワードは RDS が Secrets Manager に作り、自動でローテーションする（既定は7日ごと）
      credentials: rds.Credentials.fromUsername('sauna'),
      manageMasterUserPassword: true,
      storageType: rds.StorageType.GP3,
      allocatedStorage: 20,
      storageEncrypted: true,
      backupRetention: Duration.days(7),
      cloudwatchLogsExports: ['postgresql'],
      // 指定しないと無期限に残る
      cloudwatchLogsRetention: logs.RetentionDays.ONE_MONTH,
      // 作り直すとデータが消えるため残す
      removalPolicy: RemovalPolicy.RETAIN,
      deletionProtection: true,
    });

    // バージョニングは有効にしない（利用者が削除した写真を残さないため）
    this.photoBucket = new s3.Bucket(this, 'PhotoBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      // ブラウザから署名付き URL で直接 GET・PUT する（ローカルは docker/s3/cors.json）
      cors: [
        {
          allowedOrigins: [APP_ORIGIN],
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.PUT],
          allowedHeaders: ['*'],
          maxAge: 3000,
        },
      ],
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // デプロイ後の確認で使う（docs/roadmap.md 5-3）
    new CfnOutput(this, 'DatabaseInstanceIdentifier', {
      value: this.database.instanceIdentifier,
      description: 'RDS instance identifier',
    });
    new CfnOutput(this, 'PhotoBucketName', {
      value: this.photoBucket.bucketName,
      description: 'S3 bucket for photos and profile images',
    });
  }
}
