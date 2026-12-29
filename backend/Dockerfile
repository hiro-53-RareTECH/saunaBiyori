# Java のバージョンは build.gradle.kts の toolchain（25）とそろえる
ARG JDK_IMAGE=eclipse-temurin:25.0.5.1_2-jdk-noble
ARG JRE_IMAGE=eclipse-temurin:25.0.5.1_2-jre-noble

# ---- dev: compose の backend サービス（ソースはマウントする） ----
FROM ${JDK_IMAGE} AS dev
# healthcheck 用の curl。ホストのユーザー（UID 1000）と同じ UID で動かし、
# マウントしたディレクトリに root の持ち物のファイルを作らないようにする
RUN apt-get update && apt-get install -y --no-install-recommends curl \
 && rm -rf /var/lib/apt/lists/* \
 && (id -u ubuntu >/dev/null 2>&1 && userdel -r ubuntu || true) \
 && useradd -m -u 1000 app \
 && mkdir -p /app /home/app/.gradle /app/build /app/.gradle \
 && chown -R app:app /app /home/app
USER app
WORKDIR /app
EXPOSE 8080
CMD ["./gradlew", "bootRun", "--args=--spring.profiles.active=local"]

# ---- build: 実行可能 jar を作る ----
FROM ${JDK_IMAGE} AS build
WORKDIR /src
# 依存の解決を先に行い、ソースだけ変えたときはキャッシュを使う
COPY gradlew settings.gradle.kts build.gradle.kts ./
COPY gradle ./gradle
RUN ./gradlew dependencies --no-daemon -q > /dev/null
COPY src ./src
RUN ./gradlew bootJar --no-daemon -q && cp build/libs/*-SNAPSHOT.jar /app.jar

# ---- prod: 本番（ECS）で使うイメージ ----
FROM ${JRE_IMAGE} AS prod
RUN useradd -r -u 10001 app
USER app
WORKDIR /app
COPY --from=build /app.jar ./app.jar
EXPOSE 8080
# ヒープはメモリの 60%。ヒープ以外にも 250MB ほど使うので、ECS の 1GB に収まるようにする（docs/decisions.md #79）
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=60", "-jar", "app.jar"]
