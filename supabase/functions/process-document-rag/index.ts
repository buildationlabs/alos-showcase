import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  getCorsHeaders,
  isAuthorizedServiceCall,
  jsonResponse,
} from "../_shared/security.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const CRON_SECRET = Deno.env.get("CRON_SECRET");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  let body: { document_id?: string; firm_id?: string; case_id?: string; storage_path?: string };
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, { error: "Invalid JSON payload" }, 400);
  }
  const { document_id, firm_id, storage_path } = body;

  if (!document_id || !storage_path) {
    return jsonResponse(req, { error: "Missing parameters" }, 400);
  }

  const { isServiceCall, bearerToken: token } = isAuthorizedServiceCall(
    req,
    SUPABASE_SERVICE_ROLE_KEY,
    CRON_SECRET
  );

  // Always load authoritative ownership metadata from DB
  const { data: docRow } = await supabase
    .from("documents")
    .select("id, firm_id, case_id, file_path")
    .eq("id", document_id)
    .single();

  if (!docRow || docRow.file_path !== storage_path) {
    return jsonResponse(req, { error: "Forbidden: document ownership mismatch" }, 403);
  }

  if (!isServiceCall) {
    if (!token) return jsonResponse(req, { error: "Unauthorized" }, 401);
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);
    if (userError || !user) return jsonResponse(req, { error: "Unauthorized" }, 401);

    const { data: profile } = await supabase
      .from("profiles")
      .select("firm_id")
      .eq("id", user.id)
      .single();

    if (
      !profile?.firm_id ||
      (firm_id && firm_id !== profile.firm_id) ||
      docRow.firm_id !== profile.firm_id
    ) {
      return jsonResponse(req, { error: "Forbidden: cross-firm document access denied" }, 403);
    }
  }

  const { data: fileData, error: downloadError } = await supabase.storage
    .from("case-documents")
    .download(docRow.file_path);

  if (downloadError || !fileData) {
    console.error("process-document-rag storage download failed:", downloadError);
    return jsonResponse(req, { error: "Failed to read document from storage" }, 500);
  }

  const text = await fileData.text();
  const chunks = text.match(/.{1,1000}/gs) || [];

  for (const chunk of chunks) {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:embedContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY,
        },
        body: JSON.stringify({
          model: "models/gemini-embedding-2",
          content: { parts: [{ text: chunk }] },
          outputDimensionality: 768,
        }),
      }
    );

    if (!res.ok) continue;
    const { embedding } = await res.json();

    if (embedding?.values) {
      await supabase.from("document_sections").insert({
        document_id: docRow.id,
        firm_id: docRow.firm_id,
        case_id: docRow.case_id,
        content: chunk,
        embedding: embedding.values,
      });
    }
  }

  return jsonResponse(req, { success: true, chunks: chunks.length });
});
