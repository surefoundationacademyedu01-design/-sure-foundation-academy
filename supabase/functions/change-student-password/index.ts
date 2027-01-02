import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("STUDENT_ACCOUNT_SERVICE_KEY");
  if (!serviceKey) return json({ error: "Student account service is not configured." }, 500);

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in again." }, 401);

  const authClient = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Your session is invalid. Please sign in again." }, 401);

  let password = "";
  try {
    const body = await req.json();
    password = String(body?.new_password || "");
  } catch {
    return json({ error: "Invalid request." }, 400);
  }
  if (password.length < 8) return json({ error: "Your new password must be at least 8 characters." }, 400);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const userId = authData.user.id;
  const { data: profile, error: profileError } = await admin
    .from("profiles").select("id, role, must_change_password, is_active").eq("id", userId).maybeSingle();
  if (profileError || !profile || !["student", "teacher"].includes(profile.role) || !profile.is_active || !profile.must_change_password) {
    return json({ error: "This account is not eligible for a first-time password change." }, 403);
  }

  const { error: passwordError } = await admin.auth.admin.updateUserById(userId, { password });
  if (passwordError) return json({ error: passwordError.message }, 400);

  const { error: updateError } = await admin.from("profiles")
    .update({ must_change_password: false }).eq("id", userId);
  if (updateError) return json({ error: "Password changed, but the account flag could not be updated. Contact the administrator." }, 500);

  return json({ success: true });
});
