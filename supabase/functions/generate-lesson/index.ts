import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) return new Response(JSON.stringify({ error: "Please sign in again." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) return new Response(JSON.stringify({ error: "Your login session is invalid. Please sign in again." }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const { data: profile, error: profileError } = await supabase.from("profiles").select("role,is_active").eq("id", authData.user.id).single();
    if (profileError || !profile?.is_active || !["admin", "teacher"].includes(profile.role)) {
      return new Response(JSON.stringify({ error: "Only active school administrators or teachers can generate lesson notes." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const body = await req.json();
    const title = String(body.title || "").trim().slice(0, 180);
    const topic = String(body.topic || "").trim().slice(0, 180);
    const objectives = String(body.objectives || "").trim().slice(0, 3000);
    if (!title || !topic || !body.class_id || !body.subject_id) {
      return new Response(JSON.stringify({ error: "Lesson title, topic, class and subject are required." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const [{ data: schoolClass }, { data: subject }] = await Promise.all([
      supabase.from("classes").select("id,name,level,academic_year").eq("id", body.class_id).single(),
      supabase.from("subjects").select("id,name,level").eq("id", body.subject_id).single(),
    ]);
    if (!schoolClass || !subject || schoolClass.level !== subject.level) {
      return new Response(JSON.stringify({ error: "The selected class and subject do not match." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (profile.role === "teacher") {
      const { data: assignment } = await supabase.from("teacher_class_subjects").select("id").eq("teacher_profile_id", authData.user.id).eq("class_id", schoolClass.id).eq("subject_id", subject.id).limit(1).maybeSingle();
      if (!assignment) return new Response(JSON.stringify({ error: "You are not assigned to teach this class and subject." }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return new Response(JSON.stringify({ error: "AI service is not configured yet. The administrator must add the OpenAI API key to Supabase Edge Function secrets." }), { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const prompt = `Create a high-quality, age-appropriate school lesson note for SURE FOUNDATION ACADEMY in Nigeria.
Class: ${schoolClass.name}
School level: ${schoolClass.level}
Subject: ${subject.name}
Lesson title: ${title}
Topic: ${topic}
Learning objectives supplied by teacher: ${objectives || "Choose clear, measurable objectives appropriate to the class."}

Write in clear, simple English suitable for the learners' age and school level. Use Nigerian classroom context and metric units where relevant. Structure the lesson with: title and class details; learning objectives; teaching/learning materials; prior knowledge; introduction; detailed lesson content with explanations and practical examples; teacher and learner activities; assessment questions; summary; and homework. Avoid claiming facts that are uncertain. For Nursery, use very simple language, short activities and play-based examples. For Primary, use concrete examples and gradual explanation. For Junior Secondary, provide deeper explanations and appropriate terminology. Return the lesson note as readable plain text with clear headings. Do not include markdown code fences.`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Authorization": `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini",
        messages: [
          { role: "system", content: "You are an experienced Nigerian basic-education teacher and curriculum-aware lesson-note writer. Produce accurate, inclusive, age-appropriate teaching materials." },
          { role: "user", content: prompt },
        ],
        temperature: 0.5,
      }),
    });
    const result = await response.json();
    if (!response.ok) {
      return new Response(JSON.stringify({ error: result?.error?.message || "The AI provider could not generate the lesson." }), { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const content = result?.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error("The AI provider returned no lesson content.");

    return new Response(JSON.stringify({ content }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unexpected lesson-generation error." }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
