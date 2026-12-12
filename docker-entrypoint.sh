#!/bin/sh
# =============================================================================
# docker-entrypoint.sh
# Injects the runtime API_BASE_URL into static files via sed,
# then starts Apache httpd in the foreground.
#
# Environment variables:
#   API_BASE_URL  - The API base URL (default: https://api.yo-momma.io)
# =============================================================================

set -e

HTDOCS="/usr/local/apache2/htdocs"
# Must match the URL committed in the files below exactly (scheme included),
# or sed silently replaces nothing.
DEFAULT_URL="https://api.yo-momma.io"

# ---------------------------------------------------------------------------
# Fail fast if API_BASE_URL is unset or empty.
# The Dockerfile sets a default, but an explicit -e API_BASE_URL= at
# container run-time would override it with an empty string.
# ---------------------------------------------------------------------------
: "${API_BASE_URL:?Error: API_BASE_URL is not set or empty}"

# ---------------------------------------------------------------------------
# Escape the API_BASE_URL for safe use in a sed replacement string.
# We use '@' as the sed delimiter to avoid escaping '/' in URLs, so we
# must also escape '@' in the value in addition to '&' and '\'.
# ---------------------------------------------------------------------------
ESCAPED_URL=$(printf '%s\n' "${API_BASE_URL}" | sed 's/[&\@]/\\&/g')

echo "==> Injecting API_BASE_URL: ${API_BASE_URL}"

# ---------------------------------------------------------------------------
# inject FILE: replace DEFAULT_URL with API_BASE_URL in one file.
# Reports a file that holds neither URL, so a mismatch (e.g. http vs https)
# shows up in the container log instead of silently leaving the default.
# On a container restart the files already hold API_BASE_URL: that's fine.
# ---------------------------------------------------------------------------
inject() {
    target="${HTDOCS}/$1"
    if grep -qF "${DEFAULT_URL}" "${target}"; then
        sed -i "s@${DEFAULT_URL}@${ESCAPED_URL}@g" "${target}"
        echo "    [OK] $1"
    elif grep -qF "${API_BASE_URL}" "${target}"; then
        echo "    [OK] $1 (already set)"
    else
        echo "    [WARN] $1: neither ${DEFAULT_URL} nor ${API_BASE_URL} found" >&2
    fi
}

# index.html: <meta name="api-base-url"> (read by js/api-client.js) and the
#             API nav links (Swagger, GraphQL, OpenAPI schema, ReDoc)
inject index.html
# 403.html / 500.html: <meta name="api-base-url">
inject 403.html
inject 500.html
# js/api-client.js: fallback base URL when a page has no meta tag
inject js/api-client.js
# includes/getting-started.html: docs links and examples in the modal,
# fetched at runtime by component-loader.js
inject includes/getting-started.html

echo "==> API_BASE_URL injection complete."
echo "==> Starting Apache httpd..."

# ---------------------------------------------------------------------------
# exec replaces this shell with httpd, making it PID 1.
# This is required for proper signal handling (SIGTERM, SIGINT) in Docker.
# ---------------------------------------------------------------------------
exec httpd -D FOREGROUND
