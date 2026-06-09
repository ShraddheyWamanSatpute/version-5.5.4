import { createClient } from "npm:@supabase/supabase-js@2"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"
import { routeSquare } from "./router.ts"

const supabaseAdmin = createClient(SERVER_KEYS.supabase.url, SERVER_KEYS.supabase.serviceRoleKey)

Deno.serve((req) => routeSquare(req, supabaseAdmin))
