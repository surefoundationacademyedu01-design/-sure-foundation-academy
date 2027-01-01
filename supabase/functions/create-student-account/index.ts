import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function makeTemporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function loginEmail(admissionNumber: string) {
  const slug = admissionNumber.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `sfa.student.${slug}@login.surefoundationacademy.invalid`;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed." }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return response({ error: "Sign in as the school administrator first." }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) {
      console.error("Missing required Supabase function environment variables.");
      return response({ error: "Student account service is not fully configured. Ask the developer to check its server secrets." }, 500);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(token);
    if (userError || !userData.user) return response({ error: "Your session is invalid. Please sign in again." }, 401);

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: adminProfile, error: profileError } = await adminClient
      .from("profiles").select("role,is_active").eq("id", userData.user.id).maybeSingle();
    if (profileError || adminProfile?.role !== "admin" || !adminProfile.is_active) {
      return response({ error: "Only an active school administrator can create student accounts." }, 403);
    }

    const body = await req.json();
    const studentId = String(body?.student_id || "");
    if (!studentId) return response({ error: "A student record is required." }, 400);

    const { data: student, error: studentError } = await adminClient
      .from("students")
      .select("id,admission_number,first_name,middle_name,last_name,profile_id,status")
      .eq("id", studentId).maybeSingle();
    if (studentError || !student) return response({ error: "Student record not found." }, 404);
    if (student.status !== "Active") return response({ error: "Only active students can receive portal accounts." }, 400);
    if (student.profile_id) return response({ error: "This student already has a linked login account. Use the account reset process instead." }, 409);

    const temporaryPassword = makeTemporaryPassword();
    const fullName = [student.first_name, student.middle_name, student.last_name].filter(Boolean).join(" ");
    const email = loginEmail(student.admission_number);
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: { full_name: fullName, role: "student", admission_number: student.admission_number },
    });
    if (createError || !created.user) {
      console.error("Auth user creation failed:", createError?.message);
      return response({ error: "Could not create this student login. Check whether an account with this admission number already exists." }, 400);
    }

    const { error: linkError } = await adminClient.from("students")
      .update({ profile_id: created.user.id, login_created_at: new Date().toISOString() })
      .eq("id", student.id).is("profile_id", null);
    if (linkError) {
      await adminClient.auth.admin.deleteUser(created.user.id);
      console.error("Student link failed:", linkError.message);
      return response({ error: "The login was created but could not be linked to the student. The incomplete login was rolled back; please try again." }, 500);
    }

    const { error: flagError } = await adminClient.from("profiles")
      .update({ role: "student", full_name: fullName, must_change_password: true, is_active: true })
      .eq("id", created.user.id);
    if (flagError) {
      console.error("Student profile update failed:", flagError.message);
      await adminClient.from("students").update({ profile_id: null, login_created_at: null }).eq("id", student.id);
      await adminClient.auth.admin.deleteUser(created.user.id);
      return response({ error: "Could not finish setting up the student profile. No login was retained; please try again." }, 500);
    }

    return response({
      success: true,
      admission_number: student.admission_number,
      student_name: fullName,
      temporary_password: temporaryPassword,
      message: "Student login created. Save or print these credentials now; the temporary password will not be shown again.",
    });
  } catch (error) {
    console.error("Unexpected student account error:", error);
    return response({ error: "Unexpected error while creating the student login." }, 500);
  }
});
