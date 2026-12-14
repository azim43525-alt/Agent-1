#!/bin/sh
# Gradle startup script for My AI Agent (Android)
# Uses gradle-wrapper.jar if present; otherwise delegates to system gradle (provided by GitHub Actions setup-gradle).
APP_HOME="$(cd "$(dirname "$0")" && pwd -P)"
WRAPPER_JAR="$APP_HOME/gradle/wrapper/gradle-wrapper.jar"

if [ -f "$WRAPPER_JAR" ]; then
  exec "${JAVA_HOME:+$JAVA_HOME/bin/}java" -Xmx3072m -classpath "$WRAPPER_JAR" org.gradle.wrapper.GradleWrapperMain "$@"
elif command -v gradle >/dev/null 2>&1; then
  exec gradle "$@"
else
  echo "ERROR: Neither gradle/wrapper/gradle-wrapper.jar nor system 'gradle' was found." >&2
  echo "Open android/ in Android Studio to sync Gradle Wrapper or install Gradle 8.7." >&2
  exit 1
fi
