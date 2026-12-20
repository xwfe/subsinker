---
name: subsinker
description: Inspect proxy subscription health, remaining airport traffic and expiry, clean/rename nodes with @replace and @rename ($Flag $Country$DupIndex), and publish or rotate fixed multi-client shortlinks on a private or self-hosted SubSinker instance via API_TOKEN.
---

# SubSinker Subscription Hub Skill

Use this skill when the user asks an AI coding assistant (Claude Code, Codex, Gemini CLI) to inspect proxy subscriptions, check airport remaining traffic or expiration dates, filter/rename/chain nodes, convert proxy configs across Clash Meta / Clash Legacy / Sing-Box / Surge / Loon / Quantumult X / Surfboard / Base64 URI, or publish and rotate fixed shortlinks on their SubSinker deployment.

## Required Environment Variables

Read connection parameters from environment variables (never hardcode tokens or real subscription URLs into repository files):

- `SUBSINKER_URL`: Base URL of the deployed SubSinker service (for example, `https://sub.example.com`).
- `SUBSINKER_API_TOKEN`: Scoped programmatic token matching `API_TOKEN` configured in SubSinker's Worker secrets or `.dev.vars`.

> **Security Scope**: `SUBSINKER_API_TOKEN` authenticates via `Authorization: Bearer $SUBSINKER_API_TOKEN` (or `X-API-Key: $SUBSINKER_API_TOKEN`) without requiring browser SVG CAPTCHAs or SHA-256 PoW, and is strictly scoped to subscription inspection, conversion, base config storage, and shortlink APIs (it cannot modify administrator passwords or WebAuthn Passkeys).

## Core Workflows

### 1. Health Check, Node Inventory & Airport Traffic / Expiry (`POST /api/preview`)

Inspect one or more heterogeneous inputs (remote `https://` airport URLs, raw share URIs, YAML/JSON/Surge blocks, and inline `@` directives). By default (`includeNodePayloads: false`), server IPs, ports, UUIDs, and passwords are redacted from the response so it is safe for LLM context.

```bash
jq -n \
  --arg cfg "$SUBSCRIPTION_INPUT" \
  '{
    config: $cfg,
    mode: "custom",
    dedupe: true,
    filterInfoNodes: true,
    exclude: "倍率|维护|测试",
    replace: "\\[.*?官网.*?\\]=>;;专线=>IEPL",
    rename: "$Flag $Country$DupIndex · $Protocol",
    includeNodePayloads: false
  }' | curl -fsSL -X POST "$SUBSINKER_URL/api/preview" \
  -H "Authorization: Bearer $SUBSINKER_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d @-
```

Key fields returned in JSON:
- `nodeCount`, `dedupedCount`, `filteredInfoCount`, `excludedCount`
- `trafficSummary`: `{ used, total, remaining, usageRatio, expire, sourceCount }` (aggregated across all sources returning `subscription-userinfo`)
- `protocolCounts` & `regionCounts`
- `sources[]`: per-source `status` (`ok` | `failed` | `info_only` | `passthrough`), `nodeCount`, `reason`, `userinfo`, `isRedirect3xx`, `redirectHostHint`
- `nodes[]`: redacted node list (`name`, `protocol`, `region`, `transport`, `security`, `dialerProxy`, `unsupportedClients`)

### 2. Per-Source Directives (`# @key=value`)

Attach comment directives above or inline after any input source inside `config`:
- `@name="主力机场"` — Source alias (`$Source` in `@rename`).
- `@ua=clash.meta` or `@ua=auto-retry` — Per-source upstream `User-Agent` override (auto-rotates client UAs on HTTP `401`/`403`/`406`).
- `@replace="广告词=>;;VIP=>专线"` — Per-source regex cleaning (`;;` separates multiple rules).
- `@prefix="[主力] "` / `@suffix=" · BGP"` — Per-source prefix/suffix.
- `@rename="$Flag $Country$DupIndex | $Protocol"` — Variable naming template (`$Flag`, `$Country`, `$CountryEn`, `$CountryCode`, `$Protocol`, `$Source`, `$Name`, `$OrigName`, `$Index:2`, and smart duplicate-only `$DupIndex` / `$DupIndex:2`).
- `@include="香港|日本|新加坡"` / `@exclude="游戏|试用"` — Per-source regex filter.
- `@dialer="香港前置 01"` (+ optional `@dialer-copy`) — Cross-source chain proxy (`dialer-proxy` in Clash, `detour` in Sing-Box, `underlying-proxy` in Surge).
- `@redirect=follow` — Safely follow up to 3 public-HTTPS `3xx` redirects.
- `@expand-providers` — Authorize single-depth (`depth = 1`) expansion of cross-domain nested `type: http` `proxy-providers` (custom `@headers` are automatically stripped across different hostnames).
- `@passthrough=provider` — Emit native Mihomo `proxy-providers` for client-direct fetching when Cloudflare blocks Worker datacenter IPs.

### 3. Publish, Update In-Place, or Rotate Fixed Shortlinks (`POST /shorten-v2`)

Build the canonical `/clash?...` query URL first, then create or update a 24–128 char shortCode:

```bash
QUERY=$(python3 -c '
import urllib.parse, os, json
params = {
    "config": os.environ["SUBSCRIPTION_INPUT"],
    "clash_mode": "custom",          # Use "inline" for zero-rule clean node pool (smart.js / local override)
    "selectedRules": json.dumps(["Ad Block", "AI Services", "Google", "GitHub", "Telegram", "Streaming"]),
    "dedupe": "true",
    "filter_info_nodes": "true",
    "rename": "$Flag $Country$DupIndex",
    "update_interval": "24",         # Emits profile-update-interval: 24 & Surge interval=86400
    "client_only": "true"            # Disguises as 404 to browsers / IM link preview bots
}
print(urllib.parse.urlencode(params))
')

SHORT_CODE=$(jq -n \
  --arg url "$SUBSINKER_URL/clash?$QUERY" \
  '{ url: $url }' | curl -fsSL -X POST "$SUBSINKER_URL/shorten-v2" \
  -H "Authorization: Bearer $SUBSINKER_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d @-)
```

All client targets share the exact same `$SHORT_CODE` without login:
- Adaptive Universal (auto-detects client UA): `$SUBSINKER_URL/a/$SHORT_CODE`
- Clash Meta / Mihomo / FlClash / Clash Party: `$SUBSINKER_URL/c/$SHORT_CODE`
- Clash Legacy / Premium: `$SUBSINKER_URL/k/$SHORT_CODE`
- Sing-Box (`1.11` / `1.12` / `1.14` auto-tier by UA): `$SUBSINKER_URL/b/$SHORT_CODE`
- Surge 5: `$SUBSINKER_URL/s/$SHORT_CODE`
- Loon: `$SUBSINKER_URL/l/$SHORT_CODE`
- Quantumult X: `$SUBSINKER_URL/q/$SHORT_CODE`
- Surfboard: `$SUBSINKER_URL/f/$SHORT_CODE`
- Base64 Share URIs (v2rayNG / Shadowrocket / NekoBox): `$SUBSINKER_URL/x/$SHORT_CODE`

- **In-place update**: Pass `"shortCode": "$EXISTING_CODE"` in `POST /shorten-v2` so subscribed devices receive updated nodes without re-importing links.
- **Emergency rotation (revoke leaked link)**: Pass `"revokeCode": "$OLD_CODE", "forceRotate": true` in `POST /shorten-v2` to delete the old KV key and issue a fresh 32-char random code immediately.
- **Inspect existing shortlink**: `curl -fsSL "$SUBSINKER_URL/resolve?url=$SUBSINKER_URL/c/$SHORT_CODE" -H "Authorization: Bearer $SUBSINKER_API_TOKEN"`
