#!/usr/bin/env node
import { App, Tags } from 'aws-cdk-lib';
import { AuthStack } from '../lib/auth-stack';
import { REGION, resolveEnvName } from '../lib/config';
import { DataStack } from '../lib/data-stack';
import { EcrStack } from '../lib/ecr-stack';
import { NetworkStack } from '../lib/network-stack';

const app = new App();
const envName = resolveEnvName(app.node.tryGetContext('env'));
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: REGION };

Tags.of(app).add('Project', 'saunaBiyori');
Tags.of(app).add('Env', envName);

new AuthStack(app, `SaunaBiyori-${envName}-Auth`, { env, envName });

// ほかのスタックに依存しないので、単独で deploy できる
new EcrStack(app, `SaunaBiyori-${envName}-Ecr`, { env, envName });

const network = new NetworkStack(app, `SaunaBiyori-${envName}-Network`, { env });
new DataStack(app, `SaunaBiyori-${envName}-Data`, {
  env,
  vpc: network.vpc,
  springSecurityGroup: network.springSecurityGroup,
});
