#!/usr/bin/env bash
# Shared helpers for the owner-run scripts that turn a git-ignored env file into a Secret. Sourced, not run.
# The file is read as text and never executed, and only shell builtins touch a value, so it does not show up in the
# process list. A value is printed on stdout for the caller to capture; the messages name keys and files, never values.
#   . "$REPO/scripts/lib/env-file.sh"
#   env_value FILE KEY                  the value of KEY (CR and one pair of quotes removed); empty when absent
#   require_env_file FILE               fails with the way to make it when the file is missing
#   require_value FILE KEY REGEX        like env_value, but fails when the value is empty or does not match
#   check_private_key FILE              fails unless FILE is a PEM private key outside the repository

env_value() {
  local line value=""
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in "$2="*) value="${line#*=}" ;; esac
  done <"$1"
  case "$value" in
  \"*\") value="${value#\"}" value="${value%\"}" ;;
  \'*\') value="${value#\'}" value="${value%\'}" ;;
  esac
  printf '%s' "$value"
}

require_env_file() {
  [ -f "$1" ] && return 0
  echo "missing $1: copy $(basename "$1").example next to it and fill it in (git-ignored)" >&2
  return 1
}

require_value() {
  local value
  value="$(env_value "$1" "$2")"
  if [ -z "$value" ]; then
    echo "$2 is empty in $1" >&2
    return 1
  fi
  if ! [[ "$value" =~ $3 ]]; then
    echo "$2 in $1 does not have the expected form ($3)" >&2
    return 1
  fi
  printf '%s' "$value"
}

check_private_key() {
  local dir
  if [ ! -f "$1" ]; then
    echo "private key file not found: $1" >&2
    return 1
  fi
  dir="$(cd "$(dirname "$1")" && pwd)"
  case "$dir/" in "$(cd "$REPO" && pwd)"/*)
    echo "refused: $1 is inside the repository; keep the private key outside it" >&2
    return 1
    ;;
  esac
  grep -q -- '-----BEGIN .*PRIVATE KEY-----' "$1" || {
    echo "refused: $1 is not a PEM private key" >&2
    return 1
  }
}
