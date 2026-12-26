#!/usr/bin/env bash
set -euo pipefail

# MetaOntic Media HTTP MCP 部署脚本。
# 通过 SSH/rsync 将本目录部署到目标服务器，并维护 systemd、nginx 与证书。

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

DEPLOY_HOST="${DEPLOY_HOST:-39.107.85.202}"
DEPLOY_USER="${DEPLOY_USER:-root}"
DEPLOY_PORT="${DEPLOY_PORT:-22}"
DEPLOY_SSH_TARGET="${DEPLOY_SSH_TARGET:-${DEPLOY_USER}@${DEPLOY_HOST}}"
DEPLOY_PATH="${DEPLOY_PATH:-/home/biu/mcp-http}"
DOMAIN="${DOMAIN:-m.hadloop.com}"
MCP_PORT="${MCP_PORT:-8000}"
SERVICE_NAME="${SERVICE_NAME:-metaontic-mcp-http}"
NGINX_CONF="${NGINX_CONF:-/etc/nginx/conf.d/${DOMAIN}.conf}"
SSL_DIR="${SSL_DIR:-/etc/nginx/ssl}"
WEBROOT="${WEBROOT:-/usr/local/nginx/html}"
ACME_SH="${ACME_SH:-/root/.acme.sh/acme.sh}"
MCP_SERVER_NAME="${MCP_SERVER_NAME:-MetaOntic Media MCP HTTP}"
MCP_MODEL_BASE_URL="${MCP_MODEL_BASE_URL:-https://ai.bileego.com/v1}"
MCP_LOG_LEVEL="${MCP_LOG_LEVEL:-INFO}"
DRY_RUN=false
if [[ -z "${MCP_AUTH_MODE:-}" ]]; then
  MCP_AUTH_MODE=preserve
  if [[ "$DOMAIN" == m.hadloop.com ]]; then MCP_AUTH_MODE=auto; fi
fi
case "$MCP_AUTH_MODE" in
  auto|preserve|bearer|model-key) ;;
  *) echo "不支持的 MCP_AUTH_MODE" >&2; exit 1 ;;
esac

usage() {
  cat <<'EOF'
用法: apps/mcp-http/deploy.sh [--market] [--dry-run]
  --market  明确切换到 model-key 市场模式，旧静态令牌客户端将失效。
  市场域名新站默认 model-key，已有基础站须显式选择 --market 或 MCP_AUTH_MODE=bearer。
  MCP_AUTH_MODE=preserve 保留原模式，其他域名默认 preserve。

环境变量:
  DEPLOY_HOST          目标主机，默认 39.107.85.202
  DEPLOY_USER          SSH 用户，默认 root
  DEPLOY_PORT          SSH 端口，默认 22
  DEPLOY_SSH_TARGET    直接指定 SSH 目标（如 simon2），优先于 HOST/USER
  DEPLOY_PATH          远端部署目录，默认 /home/biu/mcp-http
  DOMAIN               对外域名，默认 m.hadloop.com
  MCP_PORT             本机监听端口，默认 8000
  SERVICE_NAME         systemd 服务名，默认 metaontic-mcp-http
  NGINX_CONF           nginx 站点配置路径，默认 /etc/nginx/conf.d/${DOMAIN}.conf
  SSL_DIR              证书目录，默认 /etc/nginx/ssl
  WEBROOT              ACME webroot，默认 /usr/local/nginx/html
  ACME_SH              acme.sh 路径，默认 /root/.acme.sh/acme.sh
  MCP_SERVER_NAME      MCP 服务名，默认 MetaOntic Media MCP HTTP
  MCP_MODEL_BASE_URL   模型服务基础地址，默认 https://ai.bileego.com/v1
  MCP_LOG_LEVEL        日志级别，默认 INFO

首次部署会在远端生成随机 MCP_AUTH_TOKEN 并写入 600 权限的 .env；
已有 .env 的 Token 不会被覆盖。证书不存在时自动通过 acme.sh 申请。
EOF
}

info() { printf '[deploy] %s\n' "$*"; }
warn() { printf '[deploy] WARN: %s\n' "$*" >&2; }
die() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --market)
      [[ "$MCP_AUTH_MODE" != bearer ]] || die "--market 与 MCP_AUTH_MODE=bearer 冲突"
      MCP_AUTH_MODE=model-key
      shift
      ;;
    --dry-run)
      DRY_RUN=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      usage >&2
      die "未知参数: $1"
      ;;
  esac
done

if [[ "$MCP_AUTH_MODE" == model-key ]]; then
  [[ "$DOMAIN" == m.hadloop.com ]] || die "市场包固定使用 m.hadloop.com"
  warn "本次指定市场模式，旧静态令牌客户端需迁移"
fi
[[ "$DEPLOY_PATH" == /* ]] || die "DEPLOY_PATH 必须是绝对路径"
[[ "$DEPLOY_PATH" != *".."* ]] || die "DEPLOY_PATH 不能包含 .."
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || die "DOMAIN 格式无效"
[[ "$MCP_PORT" =~ ^[0-9]+$ ]] || die "MCP_PORT 必须是数字"
if (( MCP_PORT < 1 || MCP_PORT > 65535 )); then
  die "MCP_PORT 必须在 1-65535 之间"
fi
[[ "$SERVICE_NAME" =~ ^[A-Za-z0-9_.-]+$ ]] || die "SERVICE_NAME 格式无效"

if [[ "$MCP_AUTH_MODE" == model-key || "$MCP_AUTH_MODE" == auto || "$MCP_AUTH_MODE" == preserve ]]; then
  command -v curl >/dev/null 2>&1 || die "公网验收需要 curl"
fi
command -v ssh >/dev/null 2>&1 || die "缺少 ssh"
command -v rsync >/dev/null 2>&1 || die "缺少 rsync"
[[ -f "$SCRIPT_DIR/pyproject.toml" ]] || die "缺少 pyproject.toml"
[[ -f "$SCRIPT_DIR/uv.lock" ]] || die "缺少 uv.lock"

SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=10 -p "$DEPLOY_PORT")
RSYNC_SSH="ssh -p ${DEPLOY_PORT} -o BatchMode=yes -o ConnectTimeout=10"

run_remote_script() {
  local command="bash -s --"
  local arg
  for arg in "$@"; do
    command+=" $(printf '%q' "$arg")"
  done
  ssh "${SSH_OPTS[@]}" "$DEPLOY_SSH_TARGET" "$command"
}

# macOS Bash 3.2 会在带引号的命令替换中误解析远端脚本里的 case 分支。
run_preflight() {
  run_remote_script "$DEPLOY_PATH" "$DRY_RUN" "$MCP_AUTH_MODE" "$DOMAIN" <<'REMOTE'
set -euo pipefail
DEPLOY_PATH="$1"
DRY_RUN="$2"
MODE="$3"
DOMAIN="$4"

# 在写入部署目录和同步代码之前确定鉴权模式。旧站不得静默改变授权方式。
if [[ "$MODE" == auto || "$MODE" == preserve ]]; then
  previous=bearer
  if [[ -f "$DEPLOY_PATH/.env" ]]; then
    stored="$(sed -n 's/^MCP_AUTH_MODE=//p' "$DEPLOY_PATH/.env" | tail -1)"
    previous="${stored:-bearer}"
    if [[ "$DOMAIN" == m.hadloop.com && "$MODE" == auto && "$previous" != model-key ]]; then
      echo "旧站尚未启用市场模式，已停止同步。迁移旧客户端后用 ./deploy.sh --market；保留基础模式用 MCP_AUTH_MODE=bearer ./deploy.sh。" >&2
      exit 1
    fi
  elif [[ "$DOMAIN" == m.hadloop.com && "$MODE" == auto ]]; then
    previous=model-key
  fi
  MODE="$previous"
fi
case "$MODE" in
  model-key) [[ "$DOMAIN" == m.hadloop.com ]] || { echo "市场域名不一致" >&2; exit 1; } ;;
  bearer) ;;
  *) echo "无效的远端鉴权模式" >&2; exit 1 ;;
esac

for cmd in nginx systemctl openssl curl; do
  command -v "$cmd" >/dev/null 2>&1 || {
    echo "远端缺少命令: $cmd" >&2
    exit 1
  }
done
if ! command -v uv >/dev/null 2>&1 && [[ ! -x /root/.local/bin/uv ]]; then
  echo "远端缺少 uv" >&2
  exit 1
fi
nginx -t >/dev/null 2>&1 || {
  echo "远端 nginx 配置校验失败" >&2
  exit 1
}
pgrep -x nginx >/dev/null 2>&1 || {
  echo "远端 nginx 未运行" >&2
  exit 1
}
if [[ "$DRY_RUN" != "true" ]]; then
  mkdir -p "$DEPLOY_PATH"
  chmod 755 "$DEPLOY_PATH"
fi
echo "remote_preflight=$MODE"
REMOTE
}

info "检查远端环境: ${DEPLOY_SSH_TARGET}"
preflight="$(run_preflight)"
case "$preflight" in
  remote_preflight=model-key) MCP_AUTH_MODE=model-key ;;
  remote_preflight=bearer) MCP_AUTH_MODE=bearer ;;
  *) die "未能确认目标鉴权模式，已停止同步" ;;
esac
info "目标域名 ${DOMAIN}，鉴权模式 ${MCP_AUTH_MODE}"

info "同步源码到 ${DEPLOY_SSH_TARGET}:${DEPLOY_PATH}"
RSYNC_ARGS=(
  -az
  --delete
  --exclude='.venv/'
  --exclude='.python/'
  --exclude='.pytest_cache/'
  --exclude='.ruff_cache/'
  --exclude='__pycache__/'
  --exclude='*.py[cod]'
  --exclude='dist/'
  --exclude='build/'
  --exclude='*.egg-info/'
  --exclude='log/'
  --exclude='cloud-images/'
  --exclude='.DS_Store'
  --include='.env.example'
  --exclude='.env'
  --exclude='.env.*'
)
if [[ "$DRY_RUN" == true ]]; then
  RSYNC_ARGS+=(--dry-run)
fi
rsync "${RSYNC_ARGS[@]}" -e "$RSYNC_SSH" "$SCRIPT_DIR/" "${DEPLOY_SSH_TARGET}:${DEPLOY_PATH}/"

if [[ "$DRY_RUN" == true ]]; then
  info "dry-run 完成，未修改远端服务"
  exit 0
fi

info "安装依赖并配置 systemd/nginx"
run_remote_script \
  "$DEPLOY_PATH" "$DOMAIN" "$MCP_PORT" "$SERVICE_NAME" "$NGINX_CONF" \
  "$SSL_DIR" "$WEBROOT" "$ACME_SH" "$MCP_SERVER_NAME" "$MCP_MODEL_BASE_URL" \
  "$MCP_LOG_LEVEL" "$MCP_AUTH_MODE" <<'REMOTE'
set -euo pipefail

DEPLOY_PATH="$1"
DOMAIN="$2"
MCP_PORT="$3"
SERVICE_NAME="$4"
NGINX_CONF="$5"
SSL_DIR="$6"
WEBROOT="$7"
ACME_SH="$8"
MCP_SERVER_NAME="$9"
MCP_MODEL_BASE_URL="${10}"
MCP_LOG_LEVEL="${11}"
MODE="${12}"

export PATH="/root/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:${PATH:-}"
UV_BIN="$(command -v uv || true)"
[[ -n "$UV_BIN" ]] || { echo "未找到 uv" >&2; exit 1; }

mkdir -p "$DEPLOY_PATH"
chmod 755 "$DEPLOY_PATH"

ENV_FILE="$DEPLOY_PATH/.env"
umask 077
if [[ ! -f "$ENV_FILE" ]]; then
  token="$(openssl rand -hex 32)"
  cat > "$ENV_FILE" <<EOF
MCP_SERVER_NAME="${MCP_SERVER_NAME}"
MCP_HOST=127.0.0.1
MCP_PORT=${MCP_PORT}
MCP_PATH=/mcp
MCP_ENV=production
MCP_MODEL_BASE_URL=${MCP_MODEL_BASE_URL}
MCP_AUTH_MODE=${MODE}
MCP_AUTH_TOKEN=${token}
MCP_LOG_LEVEL=${MCP_LOG_LEVEL}
MCP_ALLOWED_HOSTS=${DOMAIN},${DOMAIN}:443,${DOMAIN}:*
MCP_ALLOWED_ORIGINS=https://${DOMAIN}
MCP_MAX_REQUEST_BODY_SIZE=4194304
MCP_JSON_RESPONSE=true
MCP_STATELESS_HTTP=true
EOF
else
  set_env() {
    local key="$1"
    local value="$2"
    if grep -q "^${key}=" "$ENV_FILE"; then
      # BSD sed 的 -i 必须显式传入备份后缀，避免为凭证文件生成备份。
      local inplace=(-i)
      if [[ "$OSTYPE" == darwin* ]]; then inplace+=(""); fi
      sed "${inplace[@]}" "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
    else
      printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
    fi
  }
  ensure_env() {
    local key="$1"
    local value="$2"
    if ! grep -q "^${key}=" "$ENV_FILE"; then
      printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
    fi
  }

  set_env MCP_HOST 127.0.0.1
  set_env MCP_PORT "$MCP_PORT"
  set_env MCP_PATH /mcp
  set_env MCP_ENV production
  set_env MCP_AUTH_MODE "$MODE"
  set_env MCP_LOG_LEVEL "$MCP_LOG_LEVEL"
  set_env MCP_SERVER_NAME "\"${MCP_SERVER_NAME}\""
  set_env MCP_ALLOWED_HOSTS "${DOMAIN},${DOMAIN}:443,${DOMAIN}:*"
  set_env MCP_ALLOWED_ORIGINS "https://${DOMAIN}"
  current_model_url="$(grep '^MCP_MODEL_BASE_URL=' "$ENV_FILE" | tail -n 1 | cut -d= -f2- || true)"
  if [[ "$current_model_url" != https://* ]]; then
    set_env MCP_MODEL_BASE_URL "$MCP_MODEL_BASE_URL"
  fi
  ensure_env MCP_MAX_REQUEST_BODY_SIZE 4194304
  ensure_env MCP_JSON_RESPONSE true
  if [[ "$MODE" == model-key ]]; then
    set_env MCP_STATELESS_HTTP true
  else
    ensure_env MCP_STATELESS_HTTP true
  fi

  token_line="$(grep '^MCP_AUTH_TOKEN=' "$ENV_FILE" | tail -n 1 || true)"
  token="${token_line#MCP_AUTH_TOKEN=}"
  token="${token%\"}"
  token="${token#\"}"
  if [[ ${#token} -lt 16 ]]; then
    token="$(openssl rand -hex 32)"
    set_env MCP_AUTH_TOKEN "$token"
  fi
fi
grep -qx "MCP_AUTH_MODE=$MODE" "$ENV_FILE" || { echo "鉴权模式写入失败" >&2; exit 1; }
chmod 600 "$ENV_FILE"
unset token token_line
printf 'env_ready=%s\n' "$ENV_FILE"

cd "$DEPLOY_PATH"
umask 022
export UV_PYTHON_INSTALL_DIR="$DEPLOY_PATH/.python"
"$UV_BIN" python install 3.12
python_bin="$(UV_PYTHON_INSTALL_DIR="$DEPLOY_PATH/.python" "$UV_BIN" python find 3.12 --managed-python --no-project)"
[[ -n "$python_bin" ]] || { echo "未找到 uv 安装的 Python 3.12" >&2; exit 1; }
# uv.lock 锁定 pypi.org；显式指定索引，避免远端全局镜像配置导致 --locked 校验失败。
"$UV_BIN" sync --locked --python "$python_bin" --no-dev --default-index https://pypi.org/simple
chmod 755 "$DEPLOY_PATH" "$DEPLOY_PATH/.python" "$DEPLOY_PATH/.venv"
chmod -R a+rX "$DEPLOY_PATH/.python" "$DEPLOY_PATH/.venv"
test -x "$DEPLOY_PATH/.venv/bin/metaontic-mcp-http"

NGINX_TMP="$(mktemp)"
NGINX_BACKUP=""
if [[ -f "$NGINX_CONF" ]]; then
  NGINX_BACKUP="$(mktemp)"
  cp -a "$NGINX_CONF" "$NGINX_BACKUP"
fi
cleanup_tmp() {
  rm -f "$NGINX_TMP"
  if [[ -n "${NGINX_BACKUP:-}" ]]; then
    rm -f "$NGINX_BACKUP"
  fi
}
trap cleanup_tmp EXIT

apply_nginx_tmp() {
  cp "$NGINX_TMP" "$NGINX_CONF"
  chmod 644 "$NGINX_CONF"
  if ! nginx -t; then
    if [[ -n "$NGINX_BACKUP" ]]; then
      cp -a "$NGINX_BACKUP" "$NGINX_CONF"
    else
      rm -f "$NGINX_CONF"
    fi
    nginx -t >/dev/null 2>&1 || true
    return 1
  fi
  nginx -s reload
}

CERT_FILE="${SSL_DIR}/${DOMAIN}.fullchain.cer"
KEY_FILE="${SSL_DIR}/${DOMAIN}.key"
ACME_HOME="$(dirname "$ACME_SH")"
ACME_CACHE_DIR="${ACME_HOME}/${DOMAIN}_ecc"

if [[ ! -s "$CERT_FILE" || ! -s "$KEY_FILE" ]] || ! openssl x509 -in "$CERT_FILE" -noout -checkend 0 >/dev/null 2>&1; then
  echo "cert_missing_or_expired=1"
  mkdir -p "$SSL_DIR" "$WEBROOT/.well-known/acme-challenge"
  cat > "$NGINX_TMP" <<EOF
server {
    listen 80;
    server_name ${DOMAIN};

    location ^~ /.well-known/acme-challenge/ {
        root ${WEBROOT};
    }

    location / {
        return 404;
    }
}
EOF
  apply_nginx_tmp || { echo "临时 ACME nginx 配置校验失败" >&2; exit 1; }

  probe_name="deploy-probe-$$.txt"
  probe_file="${WEBROOT}/.well-known/acme-challenge/${probe_name}"
  printf 'ok\n' > "$probe_file"
  chmod 644 "$probe_file"
  code="$(curl -sS -o /dev/null -w '%{http_code}' -H "Host: ${DOMAIN}" "http://127.0.0.1/.well-known/acme-challenge/${probe_name}")"
  rm -f "$probe_file"
  if [[ "$code" != "200" ]]; then
    if [[ -n "$NGINX_BACKUP" ]]; then
      cp -a "$NGINX_BACKUP" "$NGINX_CONF"
    else
      rm -f "$NGINX_CONF"
    fi
    nginx -t >/dev/null 2>&1 && nginx -s reload >/dev/null 2>&1 || true
    echo "ACME challenge 自检失败: HTTP ${code}" >&2
    exit 1
  fi

  if [[ ! -s "${ACME_CACHE_DIR}/fullchain.cer" ]] || ! openssl x509 -in "${ACME_CACHE_DIR}/fullchain.cer" -noout -checkend 0 >/dev/null 2>&1; then
    "$ACME_SH" --issue -d "$DOMAIN" --webroot "$WEBROOT" --keylength ec-256 --server letsencrypt
  fi
  "$ACME_SH" --install-cert -d "$DOMAIN" --ecc \
    --fullchain-file "$CERT_FILE" \
    --key-file "$KEY_FILE" \
    --reloadcmd "nginx -s reload"
  chmod 644 "$CERT_FILE"
  chmod 600 "$KEY_FILE"
fi

cert_pub="$(openssl x509 -in "$CERT_FILE" -noout -pubkey | openssl md5)"
key_pub="$(openssl pkey -in "$KEY_FILE" -pubout | openssl md5)"
if [[ -z "$cert_pub" || "$cert_pub" != "$key_pub" ]]; then
  echo "证书与私钥不匹配" >&2
  exit 1
fi

cat > "$NGINX_TMP" <<EOF
server {
    listen 80;
    server_name ${DOMAIN};

    location ^~ /.well-known/acme-challenge/ {
        root ${WEBROOT};
    }

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl;
    server_name ${DOMAIN};

    ssl_certificate ${SSL_DIR}/${DOMAIN}.fullchain.cer;
    ssl_certificate_key ${SSL_DIR}/${DOMAIN}.key;
    ssl_protocols TLSv1.2 TLSv1.3;

    client_max_body_size 4m;

    access_log /var/log/nginx/${DOMAIN}.access.log main;
    error_log /var/log/nginx/${DOMAIN}.error.log;

    location = /healthz {
        proxy_pass http://127.0.0.1:${MCP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
    }

    location = /readyz {
        proxy_pass http://127.0.0.1:${MCP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
    }

    location = /guide {
        alias ${DEPLOY_PATH}/guide.html;
        default_type text/html;
        charset utf-8;
        add_header X-Content-Type-Options nosniff;
    }

    location ^~ /files/ {
        access_log off;
        proxy_pass http://127.0.0.1:${MCP_PORT};
        proxy_set_header Host \$host;
        proxy_set_header Authorization "";
        proxy_set_header Cookie "";
        proxy_cache off;
    }

    location = /mcp {
        proxy_pass http://127.0.0.1:${MCP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_read_timeout 900s;
        proxy_send_timeout 900s;
    }

    location / {
        return 404;
    }
}
EOF
apply_nginx_tmp || { echo "nginx 配置校验失败" >&2; exit 1; }

UNIT_FILE="/etc/systemd/system/${SERVICE_NAME}.service"
cat > "$UNIT_FILE" <<EOF
[Unit]
Description=MetaOntic Media HTTP MCP Server
After=network.target

[Service]
Type=simple
# FastMCP 内部的 pydantic-settings 会读取当前目录的 .env；使用独立状态目录，
# 避免 DynamicUser 读取部署目录下 600 权限的 .env 时触发 PermissionError。
WorkingDirectory=/var/lib/${SERVICE_NAME}
EnvironmentFile=${DEPLOY_PATH}/.env
Environment=PYTHONUNBUFFERED=1
ExecStart=${DEPLOY_PATH}/.venv/bin/metaontic-mcp-http
DynamicUser=yes
StateDirectory=${SERVICE_NAME}
StateDirectoryMode=0700
UMask=0077
Restart=on-failure
RestartSec=3
NoNewPrivileges=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable "$SERVICE_NAME" >/dev/null
systemctl restart "$SERVICE_NAME"

for _ in {1..30}; do
  if curl -fsS -H "Host: ${DOMAIN}" "http://127.0.0.1:${MCP_PORT}/healthz" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
if ! curl -fsS -H "Host: ${DOMAIN}" "http://127.0.0.1:${MCP_PORT}/healthz" >/dev/null; then
  systemctl status "$SERVICE_NAME" --no-pager -l >&2 || true
  journalctl -u "$SERVICE_NAME" -n 80 --no-pager >&2 || true
  echo "MCP 服务未通过本机健康检查" >&2
  exit 1
fi
ready_body="$(curl -fsS -H "Host: ${DOMAIN}" "http://127.0.0.1:${MCP_PORT}/readyz")"
printf '%s' "$ready_body" | grep -q '"status"[[:space:]]*:[[:space:]]*"ready"'

health_code="$(curl -fsS -o /dev/null -w '%{http_code}' --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/healthz")"
ready_body="$(curl -fsS --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/readyz")"
printf '%s' "$ready_body" | grep -q '"status"[[:space:]]*:[[:space:]]*"ready"'
unauth_code="$(curl -sS -o /dev/null -w '%{http_code}' --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/mcp")"
[[ "$unauth_code" == "401" ]] || { echo "未鉴权 /mcp 返回 ${unauth_code}，预期 401" >&2; exit 1; }

if [[ "$MODE" == model-key ]]; then
  printf '%s' "$ready_body" | grep -q '"auth_mode"[[:space:]]*:[[:space:]]*"model-key"'
  curl -fsS --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/guide" | grep -q 'metaontic-cloud'
  echo "市场模式基础检查完成，提审前另行执行 smoke_market.py 验证有效凭证"
  exit 0
fi
echo "警告：bearer 仅提供三个基础工具，不能用于 metaontic-cloud 市场包。" >&2
token="$(sed -n 's/^MCP_AUTH_TOKEN=//p' "$ENV_FILE" | tail -n 1 | tr -d '\r')"
token="${token%\"}"
token="${token#\"}"
init_body="$(mktemp)"
init_code="$(curl -sS -o "$init_body" -w '%{http_code}' --resolve "${DOMAIN}:443:127.0.0.1" \
  -H "Authorization: Bearer ${token}" \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -X POST \
  --data '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"deploy-check","version":"1.0"}}}' \
  "https://${DOMAIN}/mcp")"
init_ok=false
if [[ "$init_code" == "200" ]] && grep -q '"protocolVersion"' "$init_body"; then
  init_ok=true
fi
rm -f "$init_body"
unset token
[[ "$init_ok" == true ]] || { echo "鉴权 /mcp initialize 失败: HTTP ${init_code}" >&2; exit 1; }

printf 'https_health=%s https_ready=ready mcp_unauth=%s mcp_initialize=%s\n' \
  "$health_code" "$unauth_code" "$init_code"
REMOTE

if [[ "$MCP_AUTH_MODE" == model-key ]]; then
  public_ready="$(curl -fsS --max-time 15 "https://${DOMAIN}/readyz")" || die "服务已更新，公网就绪检查失败"
  printf '%s' "$public_ready" | grep -q '"auth_mode"[[:space:]]*:[[:space:]]*"model-key"' || die "公网鉴权模式仍不匹配，请检查反向代理和 DNS"
  printf '%s' "$public_ready" | grep -q '"status"[[:space:]]*:[[:space:]]*"ready"' || die "公网服务尚未就绪"
  info "公网市场模式已确认，仍需授权验收"
elif command -v curl >/dev/null 2>&1; then
  if curl -fsS --max-time 10 "https://${DOMAIN}/healthz" >/dev/null 2>&1; then
    info "公网 HTTPS 验证通过: https://${DOMAIN}/healthz"
  else
    warn "本机公网 HTTPS 验证未通过，请检查 DNS/网络；远端 nginx 验证已通过"
  fi
fi

info "部署完成: https://${DOMAIN}/mcp"
info "检查市场模式：uv run --locked python smoke_market.py --public"
