FROM node:22-bookworm-slim AS frontend
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM python:3.12-slim AS editions
WORKDIR /src
COPY --from=frontend /src/web/dist web/dist
COPY --from=frontend /src/web/dist-standalone web/dist-standalone
COPY web/offline.py web/
COPY evaluation/check_frontend.py evaluation/
RUN python web/offline.py && python evaluation/check_frontend.py

FROM maven:3.9-eclipse-temurin-21 AS package
WORKDIR /src
COPY pom.xml .
COPY src/ src/
COPY web/catalog.json web/
COPY --from=editions /src/web/dist web/dist
RUN mvn -B -ntp clean verify

FROM eclipse-temurin:21-jre-jammy
WORKDIR /app
RUN mkdir /data && chown 10001:10001 /data
COPY --from=package /src/target/clipmind.jar app.jar
ENV CLIPMIND_DATA=/data/library CLIPMIND_STORE=files CLIPMIND_QUEUE=local
ENV SERVER_SERVLET_SESSION_COOKIE_NAME=CLIPMINDCLASSROOM
USER 10001:10001
EXPOSE 18731
ENTRYPOINT ["java","-XX:MaxRAMPercentage=65","-jar","app.jar","--server.address=0.0.0.0","--clipmind.learning-only=true"]
