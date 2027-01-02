import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function makeTemporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}
function loginEmail(staffNumber: string) {
  const slug = staffNumber.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `sfa.staff.${slug}@login.surefoundationacademy.invalid`;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "");
    if (!token) return response({ error: "Sign in as the school administrator first." }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return response({ error: "Staff account service is not fully configured." }, 500);
    const userClient = createClient(url, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !authData.user) return response({ error: "Your session is invalid. Please sign in again." }, 401);
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: adminProfile, error: adminError } = await admin.from("profiles").select("role,is_active").eq("id", authData.user.id).maybeSingle();
    if (adminError || adminProfile?.role !== "admin" || !adminProfile.is_active) return response({ error: "Only an active school administrator can create staff accounts." }, 403);
    const body = await req.json();
    const staffId = String(body?.staff_id || "");
    if (!staffId) return response({ error: "A staff record is required." }, 400);
    const { data: staff, error: staffError } = await admin.from("staff").select("id,staff_number,full_name,email,profile_id").eq("id", staffId).maybeSingle();
    if (staffError || !staff) return response({ error: "Staff record not found." }, 404);
    if (staff.profile_id) return response({ error: "This staff member already has a linked login account." }, 409);
    if (!staff.staff_number || !staff.full_name) return response({ error: "The staff record needs a staff number and full name." }, 400);
    const temporaryPassword = makeTemporaryPassword();
    const email = loginEmail(staff.staff_number);
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email, password: temporaryPassword, email_confirm: true,
      user_metadata: { full_name: staff.full_name, role: "teacher", staff_number: staff.staff_number },
    });
    if (createError || !created.user) {
      console.error("Staff auth creation failed:", createError?.message);
      return response({ error: "Could not create this staff login. Check whether an account already exists for this staff number." }, 400);
    }
    const { error: profileUpdateError } = await admin.from("profiles").update({
      role: "teacher", full_name: staff.full_name, email: staff.email || email,
      phone: staff.phone || null, must_change_password: true, is_active: true,
    }).eq("id", created.user.id);
    if (profileUpdateError) {
      await admin.auth.admin.deleteUser(created.user.id);
      console.error("Staff profile update failed:", profileUpdateError.message);
      return response({ error: "Could not finish setting up the staff profile. No login was retained; please try again." }, 500);
    }
    const { error: linkError } = await admin.from("staff").update({ profile_id: created.user.id }).eq("id", staff.id).is("profile_id", null);
    if (linkError) {
      await admin.auth.admin.deleteUser(created.user.id);
      console.error("Staff link failed:", linkError.message);
      return response({ error: "The login could not be linked to the staff record. The incomplete login was rolled back; please try again." }, 500);
    }
    return response({
      success: true, staff_number: staff.staff_number, staff_name: staff.full_name,
      temporary_password: temporaryPassword,
      message: "Staff login created. Save the temporary password now; it will not be shown again.",
    });
  } catch (error) {
    console.error("Unexpected staff account error:", error);
    return response({ error: "Unexpected error while creating the staff login." }, 500);
  }
});
