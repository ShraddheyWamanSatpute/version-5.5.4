import { createClient } from "npm:@supabase/supabase-js@2"
import { routeHospitalityConnector } from "../_shared/hospitalityConnectorRoutes.ts"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"

const supabaseAdmin = createClient(SERVER_KEYS.supabase.url, SERVER_KEYS.supabase.serviceRoleKey)

Deno.serve((req) => routeHospitalityConnector(req, supabaseAdmin, "deliverect"))
