import { CfnOutput, Duration, RemovalPolicy, Stack, StackProps } from 'aws-cdk-lib';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecr from 'aws-cdk-lib/aws-ecr';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as rds from 'aws-cdk-lib/aws-rds';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import * as wafv2 from 'aws-cdk-lib/aws-wafv2';
import { Construct } from 'constructs';
import { APP_ORIGIN, cognitoParameterNames, DOMAIN_NAME, EnvName } from './config';
import { SUBNET_GROUP } from './network-stack';

export interface AppStackProps extends StackProps {
  envName: EnvName;
  /** 使うイメージのタグ（main のコミットの SHA）。frontend と backend で同じ */
  imageTag: string;
  hostedZoneId: string;
  vpc: ec2.IVpc;
  springSecurityGroup: ec2.ISecurityGroup;
  database: rds.DatabaseInstance;
  photoBucket: s3.IBucket;
  frontendRepository: ecr.IRepository;
  backendRepository: ecr.IRepository;
}

/**
 * 公開するアプリ本体: ALB（TLS・JWT 検証・WAF）、ECS on Fargate（nginx・Spring）、証明書、DNS
 * （docs/architecture.md、docs/decisions.md #79）。
 */
export class AppStack extends Stack {
  constructor(scope: Construct, id: string, props: AppStackProps) {
    super(scope, id, props);

    const parameterNames = cognitoParameterNames(props.envName);
    const userPoolId = ssm.StringParameter.valueForStringParameter(this, parameterNames.userPoolId);
    const userPoolClientId = ssm.StringParameter.valueForStringParameter(
      this,
      parameterNames.userPoolClientId,
    );

    // --- セキュリティグループ（docs/architecture.md の表どおり） ---
    const albSecurityGroup = new ec2.SecurityGroup(this, 'AlbSecurityGroup', {
      vpc: props.vpc,
      description: 'ALB',
    });
    albSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'HTTPS');
    albSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), 'HTTP (redirect only)');

    const frontendSecurityGroup = new ec2.SecurityGroup(this, 'FrontendSecurityGroup', {
      vpc: props.vpc,
      description: 'nginx tasks',
    });

    // NetworkStack の SG に直接ルールを足すと、Network と App が互いに依存してしまう。
    // ID で参照し直し、ルールをこのスタックに作る
    const springSecurityGroup = ec2.SecurityGroup.fromSecurityGroupId(
      this,
      'SpringSecurityGroup',
      props.springSecurityGroup.securityGroupId,
    );
    springSecurityGroup.addIngressRule(
      albSecurityGroup,
      ec2.Port.tcp(8080),
      'HTTP from ALB to Spring',
    );

    // --- ECS ---
    const cluster = new ecs.Cluster(this, 'Cluster', { vpc: props.vpc });

    const frontend = this.createService('Frontend', {
      cluster,
      cpu: 256,
      memoryLimitMiB: 512,
      image: ecs.ContainerImage.fromEcrRepository(props.frontendRepository, props.imageTag),
      containerPort: 80,
      securityGroup: frontendSecurityGroup,
      healthCheckGracePeriod: Duration.seconds(60),
    });

    const databaseSecret = props.database.secret;
    if (!databaseSecret) throw new Error('RDS のシークレットがありません');

    const spring = this.createService('Spring', {
      cluster,
      cpu: 512,
      memoryLimitMiB: 1024,
      image: ecs.ContainerImage.fromEcrRepository(props.backendRepository, props.imageTag),
      containerPort: 8080,
      securityGroup: springSecurityGroup,
      // DB のパスワードは渡さない。Spring がシークレットを直接読む（docs/decisions.md #78）
      environment: {
        SPRING_PROFILES_ACTIVE: 'aws',
        DB_HOST: props.database.dbInstanceEndpointAddress,
        DB_SECRET_ARN: databaseSecret.secretArn,
        S3_REGION: this.region,
        S3_BUCKET: props.photoBucket.bucketName,
        USER_POOL_ID: userPoolId,
        USER_POOL_CLIENT_ID: userPoolClientId,
      },
      // DB のパスワードのローテーション中に起動すると、DB への接続を最大2分待つ
      healthCheckGracePeriod: Duration.seconds(240),
    });

    const springRole = spring.taskDefinition.taskRole;
    databaseSecret.grantRead(springRole);
    springRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
        resources: [props.photoBucket.arnForObjects('users/*')],
      }),
    );
    // ないと、アップロードされていないファイルの確認（HeadObject）が 404 ではなく 403 になり、API が 500 を返す
    springRole.addToPrincipalPolicy(
      new iam.PolicyStatement({
        actions: ['s3:ListBucket'],
        resources: [props.photoBucket.bucketArn],
      }),
    );

    // --- DNS・証明書 ---
    const hostedZone = route53.HostedZone.fromHostedZoneAttributes(this, 'HostedZone', {
      hostedZoneId: props.hostedZoneId,
      zoneName: DOMAIN_NAME,
    });
    const certificate = new acm.Certificate(this, 'Certificate', {
      domainName: DOMAIN_NAME,
      validation: acm.CertificateValidation.fromDns(hostedZone),
    });

    // --- ALB ---
    const alb = new elbv2.ApplicationLoadBalancer(this, 'Alb', {
      vpc: props.vpc,
      internetFacing: true,
      vpcSubnets: { subnetGroupName: SUBNET_GROUP.public },
      securityGroup: albSecurityGroup,
      dropInvalidHeaderFields: true,
    });
    new route53.ARecord(this, 'AliasRecord', {
      zone: hostedZone,
      target: route53.RecordTarget.fromAlias(new targets.LoadBalancerTarget(alb)),
    });

    const frontendTargetGroup = new elbv2.ApplicationTargetGroup(this, 'FrontendTargetGroup', {
      vpc: props.vpc,
      port: 80,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [frontend],
      healthCheck: { path: '/healthz' },
      deregistrationDelay: Duration.seconds(30),
    });
    const springTargetGroup = new elbv2.ApplicationTargetGroup(this, 'SpringTargetGroup', {
      vpc: props.vpc,
      port: 8080,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [spring],
      healthCheck: {
        path: '/actuator/health',
        // DB の状態も含むので、ローテーション中の1分ほどの接続エラーでタスクを入れ替えないようにする
        interval: Duration.seconds(30),
        timeout: Duration.seconds(10),
        healthyThresholdCount: 2,
        unhealthyThresholdCount: 5,
      },
      deregistrationDelay: Duration.seconds(30),
    });

    // SG は上で開けているので open: false（CDK に自動で開けさせない）
    alb.addListener('HttpListener', {
      port: 80,
      open: false,
      defaultAction: elbv2.ListenerAction.redirect({
        protocol: 'HTTPS',
        port: '443',
        permanent: true,
      }),
    });
    const httpsListener = alb.addListener('HttpsListener', {
      port: 443,
      open: false,
      certificates: [certificate],
      defaultAction: elbv2.ListenerAction.forward([frontendTargetGroup]),
    });

    // L2 の ListenerAction.authenticateJwt は iss と JWKS しか指定できず、token_use・client_id を検証できないため L1 で書く。
    // 署名と有効期限、iss は ALB が必ず検証する
    const issuer = `https://cognito-idp.${this.region}.amazonaws.com/${userPoolId}`;
    const apiRule = new elbv2.CfnListenerRule(this, 'ApiRule', {
      listenerArn: httpsListener.listenerArn,
      priority: 10,
      conditions: [{ field: 'path-pattern', pathPatternConfig: { values: ['/api/*'] } }],
      actions: [
        {
          type: 'jwt-validation',
          order: 1,
          jwtValidationConfig: {
            issuer,
            jwksEndpoint: `${issuer}/.well-known/jwks.json`,
            additionalClaims: [
              { name: 'token_use', format: 'single-string', values: ['access'] },
              { name: 'client_id', format: 'single-string', values: [userPoolClientId] },
            ],
          },
        },
        { type: 'forward', order: 2, targetGroupArn: springTargetGroup.targetGroupArn },
      ],
    });
    // ターゲットグループが ALB につながる前にサービスを作ると失敗する。L1 では CDK が順番を付けないので明示する
    spring.node.addDependency(apiRule);

    this.createWebAcl(alb);

    new CfnOutput(this, 'Url', { value: APP_ORIGIN, description: 'Application URL' });
    // イメージを変えずに deploy するときは、この値を -c imageTag に渡す
    new CfnOutput(this, 'ImageTag', {
      value: props.imageTag,
      description: 'Image tag (commit SHA) currently deployed',
    });
    new CfnOutput(this, 'ClusterName', { value: cluster.clusterName, description: 'ECS cluster' });
    new CfnOutput(this, 'FrontendServiceName', {
      value: frontend.serviceName,
      description: 'ECS service (nginx)',
    });
    new CfnOutput(this, 'SpringServiceName', {
      value: spring.serviceName,
      description: 'ECS service (Spring)',
    });
  }

  private createService(
    name: string,
    props: {
      cluster: ecs.ICluster;
      cpu: number;
      memoryLimitMiB: number;
      image: ecs.ContainerImage;
      containerPort: number;
      securityGroup: ec2.ISecurityGroup;
      environment?: Record<string, string>;
      healthCheckGracePeriod: Duration;
    },
  ): ecs.FargateService {
    const taskDefinition = new ecs.FargateTaskDefinition(this, `${name}Task`, {
      cpu: props.cpu,
      memoryLimitMiB: props.memoryLimitMiB,
      // イメージは linux/amd64 で作っている（.github/workflows/push-image.yml）
      runtimePlatform: {
        cpuArchitecture: ecs.CpuArchitecture.X86_64,
        operatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
      },
    });
    taskDefinition.addContainer(name.toLowerCase(), {
      image: props.image,
      portMappings: [{ containerPort: props.containerPort }],
      environment: props.environment,
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: name.toLowerCase(),
        logGroup: new logs.LogGroup(this, `${name}LogGroup`, {
          retention: logs.RetentionDays.ONE_MONTH,
          removalPolicy: RemovalPolicy.DESTROY,
        }),
      }),
    });

    return new ecs.FargateService(this, `${name}Service`, {
      cluster: props.cluster,
      taskDefinition,
      desiredCount: 2,
      vpcSubnets: { subnetGroupName: SUBNET_GROUP.app },
      assignPublicIp: false,
      securityGroups: [props.securityGroup],
      // 新しいタスクが healthy になってから古いタスクを止める
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      circuitBreaker: { rollback: true },
      enableExecuteCommand: true,
      healthCheckGracePeriod: props.healthCheckGracePeriod,
    });
  }

  private createWebAcl(alb: elbv2.IApplicationLoadBalancer): void {
    const visibility = (metricName: string): wafv2.CfnWebACL.VisibilityConfigProperty => ({
      cloudWatchMetricsEnabled: true,
      sampledRequestsEnabled: true,
      metricName,
    });
    const managedRule = (name: string, priority: number): wafv2.CfnWebACL.RuleProperty => ({
      name,
      priority,
      overrideAction: { none: {} },
      statement: { managedRuleGroupStatement: { vendorName: 'AWS', name } },
      visibilityConfig: visibility(name),
    });

    const webAcl = new wafv2.CfnWebACL(this, 'WebAcl', {
      scope: 'REGIONAL',
      defaultAction: { allow: {} },
      visibilityConfig: visibility('WebAcl'),
      rules: [
        {
          name: 'RateLimitPerIp',
          priority: 0,
          action: { block: {} },
          // 1つの IP から5分間に 1,000 回まで
          statement: {
            rateBasedStatement: { aggregateKeyType: 'IP', limit: 1000, evaluationWindowSec: 300 },
          },
          visibilityConfig: visibility('RateLimitPerIp'),
        },
        // 本文 8KB 超を止める SizeRestrictions_BODY も有効のまま。記録の最大の入力でも 4KB 未満（docs/decisions.md #79）
        managedRule('AWSManagedRulesCommonRuleSet', 1),
        managedRule('AWSManagedRulesKnownBadInputsRuleSet', 2),
        managedRule('AWSManagedRulesSQLiRuleSet', 3),
      ],
    });
    new wafv2.CfnWebACLAssociation(this, 'WebAclAssociation', {
      resourceArn: alb.loadBalancerArn,
      webAclArn: webAcl.attrArn,
    });
  }
}
