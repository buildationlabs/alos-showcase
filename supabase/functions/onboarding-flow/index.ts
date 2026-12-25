import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  getCorsHeaders,
  isAuthorizedServiceCall,
  jsonResponse,
} from "../_shared/security.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const CRON_SECRET = Deno.env.get("CRON_SECRET");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  let payload: { record?: { id?: string; firm_id?: string; client_name?: string; case_type?: string; primary_lawyer_id?: string } };
  try {
    payload = await req.json();
  } catch {
    return jsonResponse(req, { error: "Invalid JSON payload" }, 400);
  }
  const matter = payload.record;

  if (!matter || !matter.id) {
    return jsonResponse(req, { error: "No case data provided" }, 400);
  }

  const { isServiceCall, bearerToken: token } = isAuthorizedServiceCall(
    req,
    SUPABASE_SERVICE_ROLE_KEY,
    CRON_SECRET
  );

  // Verify the case record exists in the DB (prevents IDOR / cross-firm injection)
  const { data: caseRow } = await supabase
    .from("cases")
    .select("id, firm_id, client_name, case_type, primary_lawyer_id")
    .eq("id", matter.id)
    .single();

  if (!caseRow) {
    return jsonResponse(req, { error: "Case not found" }, 404);
  }

  if (!isServiceCall) {
    if (!token) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);
    if (userError || !user) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("firm_id")
      .eq("id", user.id)
      .single();

    if (!profile?.firm_id || profile.firm_id !== caseRow.firm_id) {
      return jsonResponse(req, { error: "Forbidden" }, 403);
    }
  }

  const firmId = caseRow.firm_id;
  const caseType = caseRow.case_type;
  const clientName = caseRow.client_name;
  const primaryLawyerId = caseRow.primary_lawyer_id;

  const defaultTasks = [
    "Initial client interview",
    "Conflict check verification",
    "Engagement letter signature",
    "Open physical file folder",
  ];

  for (const taskTitle of defaultTasks) {
    await supabase.from("tasks").insert({
      case_id: caseRow.id,
      firm_id: firmId,
      assigned_to_id: primaryLawyerId,
      title: taskTitle,
      status: "todo",
    });
  }

  let requiredDocs = ["Engagement Letter", "Retainer Agreement", "ID Proof"];
  if (caseType === "criminal") {
    requiredDocs = [...requiredDocs, "Police Report", "Bail Form"];
  } else if (caseType === "immigration") {
    requiredDocs = [...requiredDocs, "Passport Copy", "Visa Application"];
  }

  for (const docName of requiredDocs) {
    await supabase.from("documents").insert({
      case_id: caseRow.id,
      firm_id: firmId,
      file_name: docName,
      doc_type: "official",
      status: "pending",
      required: true,
    });
  }

  await supabase.from("notifications").insert({
    case_id: caseRow.id,
    firm_id: firmId,
    user_id: primaryLawyerId,
    title: `New Case Onboarded: ${clientName}`,
    message: `Initial checklist and document placeholders have been generated for ${clientName}.`,
    type: "system",
    confirmed_by_human: true,
  });

  await supabase.from("workflow_logs").insert({
    workflow_name: "onboarding-flow",
    case_id: caseRow.id,
    firm_id: firmId,
    action_taken: "Checklist Generated",
    decision_reason: `New ${caseType} case created.`,
  });

  return jsonResponse(req, { success: true, case_id: caseRow.id });
});
