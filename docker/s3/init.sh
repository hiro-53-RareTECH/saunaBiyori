#!/bin/sh
# s3-init サービス: バケットを作成し、CORS を設定して終了する（何度実行しても同じ結果）
# 本番のバケットは CDK で作る。ここではローカルの S3 互換ストレージに同じ設定を再現する
set -eu
aws_s3() { aws --endpoint-url "$S3_ENDPOINT" s3api "$@"; }

if aws_s3 head-bucket --bucket "$S3_BUCKET" 2>/dev/null; then
  echo "bucket $S3_BUCKET already exists"
else
  aws_s3 create-bucket --bucket "$S3_BUCKET" \
    --create-bucket-configuration "LocationConstraint=$AWS_DEFAULT_REGION"
  echo "bucket $S3_BUCKET created"
fi

aws_s3 put-bucket-cors --bucket "$S3_BUCKET" --cors-configuration file:///s3-init/cors.json
echo "CORS configured"
