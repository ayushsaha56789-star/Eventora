# Eventora in one container: the Spring Boot API, which also serves the built Angular app on the
# same address (/api/... is the API, every other path is the app). Made for a small free host
# such as Render's free plan (512 MB of memory); docs/DEPLOYMENT.md has the steps.
#
#   docker build -t eventora .
#   docker run -p 8080:8080 -e DB_URL=... -e DB_USERNAME=... -e DB_PASSWORD=... \
#     -e EVENTORA_JWT_SECRET=<random, 32+ characters> eventora
#
# The image holds no secrets and no demo data: the database and the JWT secret come from the host.

# 1. The Angular app (production build).
FROM node:24-slim AS frontend
WORKDIR /src/frontend
ENV CI=true NG_CLI_ANALYTICS=false
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# 2. The Spring Boot jar, unpacked (it starts faster that way).
FROM eclipse-temurin:21-jdk AS backend
WORKDIR /src/backend
COPY backend/mvnw backend/pom.xml ./
COPY backend/.mvn .mvn
# A Windows checkout can give the wrapper CRLF line endings, which sh can't run.
RUN sed -i 's/\r$//' mvnw .mvn/wrapper/maven-wrapper.properties \
    && chmod +x mvnw \
    && ./mvnw -B -ntp -q dependency:go-offline
COPY backend/src src
RUN ./mvnw -B -ntp -q package -Dmaven.test.skip=true \
    && java -Djarmode=tools -jar target/eventora-backend-*.jar extract --destination /app \
    && mv /app/eventora-backend-*.jar /app/eventora.jar

# 3. What runs: a Java runtime, the app and the built frontend, as a user without root rights.
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S eventora && adduser -S -D -H -G eventora eventora
WORKDIR /app
COPY --from=backend /app ./
COPY --from=frontend /src/frontend/dist/eventora-frontend/browser ./web

# Settings for a small machine; any of them can be changed with an environment variable.
# - The Java heap gets 40% of the memory (about 200 MB of 512 MB); the rest is for the runtime
#   itself, which needs about 230 MB here. With half for the heap, a full heap came within 17 MB
#   of 512 MB in the B7 check (docs/SECURITY.md).
# - Serial GC and the quick (C1) compiler need the least memory and CPU.
# - A few request threads and database connections are plenty for a demo.
# - Java keeps a buffer as big as the largest file each thread has read (a 5 MB photo upload),
#   one per thread and never handed back; maxCachedBufferSize stops it keeping the big ones. In
#   the B7 check these came to 60 MB.
ENV SPRING_PROFILES_ACTIVE=prod \
    EVENTORA_WEB_DIR=/app/web \
    SERVER_TOMCAT_THREADS_MAX=20 \
    SPRING_DATASOURCE_HIKARI_MAXIMUMPOOLSIZE=5 \
    JAVA_OPTS="-XX:MaxRAMPercentage=40 -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -Xss512k -XX:+ExitOnOutOfMemoryError -Djdk.nio.maxCachedBufferSize=262144"

# A class data sharing archive, so the app starts faster on a small CPU: one trial start here
# records the classes Spring loads, and every real start reads them ready-made. The trial start
# stops before it serves anything and needs no database (it skips the migrations and the checks
# against the tables). Its signing key is a throwaway one that isn't kept.
RUN EVENTORA_JWT_SECRET="$(head -c 48 /dev/urandom | base64)" java $JAVA_OPTS \
      -XX:ArchiveClassesAtExit=eventora.jsa -Dspring.context.exit=onRefresh \
      -Dspring.flyway.enabled=false -Dspring.jpa.hibernate.ddl-auto=none \
      -Dspring.jpa.properties.hibernate.boot.allow_jdbc_metadata_access=false \
      -Dspring.jpa.database-platform=org.hibernate.dialect.PostgreSQLDialect \
      -jar eventora.jar
USER eventora
EXPOSE 8080

# Hosts such as Render say which port to listen on in PORT, and where the site is in
# RENDER_EXTERNAL_URL (used for the links in emails, when emails are turned on).
CMD ["sh", "-c", "export SERVER_PORT=\"${SERVER_PORT:-${PORT:-8080}}\"; export EVENTORA_APP_URL=\"${EVENTORA_APP_URL:-${RENDER_EXTERNAL_URL:-http://localhost:$SERVER_PORT}}\"; exec java -XX:SharedArchiveFile=/app/eventora.jsa $JAVA_OPTS -jar /app/eventora.jar"]
