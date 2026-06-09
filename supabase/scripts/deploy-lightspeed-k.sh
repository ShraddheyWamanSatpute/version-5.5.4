#!/usr/bin/env bash
set -euo pipefail
# From supabase/scripts → repo root is two levels up
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
exec npx --yes supabase@latest functions deploy lightspeed-k --workdir supabase "$@"
