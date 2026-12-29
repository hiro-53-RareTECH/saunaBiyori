#!/usr/bin/env node
import { App, Tags } from 'aws-cdk-lib';
import { AppStack } from '../lib/app-stack';
import { AuthStack } from '../lib/auth-stack';
import { REGION, resolveEnvName, resolveHostedZoneId, resolveImageTag } from '../lib/config';
import { DataStack } from '../lib/data-stack';
import { EcrStack } from '../lib/ecr-stack';
import { NetworkStack } from '../lib/network-stack';

const app = new App();
const envName = resolveEnvName(app.node.tryGetContext('env'));
const imageTag = resolveImageTag(app.node.tryGetContext('imageTag'));
const hostedZoneId = resolveHostedZoneId(app.node.tryGetContext('hostedZoneId'));
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: REGION };

Tags.of(app).add('Project', 'saunaBiyori');
Tags.of(app).add('Env', envName);

const auth = new AuthStack(app, `SaunaBiyori-${envName}-Auth`, { env, envName });

// ほかのスタックに依存しないので、単独で deploy できる
const ecr = new EcrStack(app, `SaunaBiyori-${envName}-Ecr`, { env, envName });

const network = new NetworkStack(app, `SaunaBiyori-${envName}-Network`, { env });
const data = new DataStack(app, `SaunaBiyori-${envName}-Data`, {
  env,
  vpc: network.vpc,
  springSecurityGroup: network.springSecurityGroup,
});

const appStack = new AppStack(app, `SaunaBiyori-${envName}-App`, {
  env,
  envName,
  imageTag,
  hostedZoneId,
  vpc: network.vpc,
  springSecurityGroup: network.springSecurityGroup,
  database: data.database,
  photoBucket: data.photoBucket,
  frontendRepository: ecr.frontendRepository,
  backendRepository: ecr.backendRepository,
});
// SSM パラメータ経由の受け渡しは CDK が依存として認識しないので、順番を明示する
appStack.addStackDependency(auth);
