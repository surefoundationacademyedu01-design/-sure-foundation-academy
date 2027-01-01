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
  if (!serviceKey) return json({ error: "Quiz submission service is not configured." }, 500);

  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Please sign in again." }, 401);
  const auth = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data: authData, error: authError } = await auth.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Your session is invalid. Please sign in again." }, 401);

  let attemptId = "";
  let answers: Record<string, unknown> = {};
  try {
    const body = await req.json();
    attemptId = String(body?.attempt_id || "");
    answers = body?.answers && typeof body.answers === "object" && !Array.isArray(body.answers) ? body.answers : {};
  } catch {
    return json({ error: "Invalid submission." }, 400);
  }
  if (!attemptId) return json({ error: "Quiz attempt is missing." }, 400);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const userId = authData.user.id;
  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("id,role,is_active").eq("id", userId).maybeSingle();
  if (profileError || !profile || profile.role !== "student" || !profile.is_active) {
    return json({ error: "Only an active student can submit a quiz." }, 403);
  }

  const { data: student, error: studentError } = await admin.from("students")
    .select("id,class_id,status").eq("profile_id", userId).maybeSingle();
  if (studentError || !student || student.status !== "Active") {
    return json({ error: "Your active student record could not be verified." }, 403);
  }

  const { data: attempt, error: attemptError } = await admin.from("lms_quiz_attempts")
    .select("id,quiz_id,student_id,started_at,submitted_at").eq("id", attemptId).maybeSingle();
  if (attemptError || !attempt || attempt.student_id !== student.id) {
    return json({ error: "Quiz attempt not found for this student." }, 404);
  }
  if (attempt.submitted_at) return json({ error: "This quiz has already been submitted." }, 409);

  const { data: quiz, error: quizError } = await admin.from("lms_quizzes")
    .select("id,class_id,is_published,duration_minutes,available_from,available_until")
    .eq("id", attempt.quiz_id).maybeSingle();
  if (quizError || !quiz || !quiz.is_published || quiz.class_id !== student.class_id) {
    return json({ error: "This quiz is no longer available to your class." }, 403);
  }

  const now = Date.now();
  if (quiz.available_from && now < new Date(quiz.available_from).getTime()) return json({ error: "This quiz is not available yet." }, 403);
  if (quiz.available_until && now > new Date(quiz.available_until).getTime()) return json({ error: "The availability period for this quiz has ended." }, 403);
  const started = new Date(attempt.started_at).getTime();
  if (!Number.isFinite(started)) return json({ error: "Invalid quiz start time." }, 400);
  if (quiz.duration_minutes && now > started + Number(quiz.duration_minutes) * 60_000 + 90_000) {
    return json({ error: "The quiz time limit has expired. Please contact your teacher." }, 409);
  }

  const { data: questions, error: questionsError } = await admin.from("lms_quiz_questions")
    .select("id,marks").eq("quiz_id", quiz.id).order("sort_order");
  if (questionsError || !questions?.length) return json({ error: "Quiz questions could not be loaded." }, 500);

  const questionIds = questions.map((q) => q.id);
  const { data: keys, error: keysError } = await admin.from("lms_quiz_answer_keys")
    .select("question_id,correct_answer").in("question_id", questionIds);
  if (keysError) return json({ error: "Answer keys could not be checked." }, 500);
  const keyMap = new Map((keys || []).map((key) => [key.question_id, key.correct_answer]));

  let score = 0;
  let total = 0;
  const rows = questions.map((question) => {
    const marks = Number(question.marks || 0);
    const submitted = answers[question.id];
    const answer = typeof submitted === "string" ? submitted : "";
    const correct = keyMap.has(question.id) && answer === keyMap.get(question.id);
    total += marks;
    if (correct) score += marks;
    return {
      attempt_id: attempt.id,
      question_id: question.id,
      answer_text: answer || null,
      is_correct: correct,
      marks_awarded: correct ? marks : 0,
    };
  });

  const { error: answersError } = await admin.from("lms_quiz_answers").insert(rows);
  if (answersError) return json({ error: "Your answers could not be saved: " + answersError.message }, 500);

  const { error: updateError } = await admin.from("lms_quiz_attempts")
    .update({ submitted_at: new Date().toISOString(), score, total_marks: total })
    .eq("id", attempt.id).is("submitted_at", null);
  if (updateError) return json({ error: "Answers saved, but the final score could not be recorded. Contact your teacher." }, 500);

  return json({ success: true, score, total_marks: total });
});
