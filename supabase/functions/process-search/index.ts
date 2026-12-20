import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { chatCompletions, readChatText } from "../_shared/ai.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Input validation helper
function validateQuery(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error('Query is required and must be a non-empty string');
  }
  if (value.length > 1000) {
    throw new Error('Query must be 1000 characters or less');
  }
  return value.trim();
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Check authentication first
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    
    if (!supabaseUrl || !supabaseKey) {
      throw new Error("Database configuration missing");
    }
    
    const supabase = createClient(supabaseUrl, supabaseKey);
    const authHeader = req.headers.get("authorization");
    
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Authentication required" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      return new Response(
        JSON.stringify({ error: "Invalid or expired authentication token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Parse and validate input
    const body = await req.json();
    const query = validateQuery(body.query);
    
    console.log(`Processing search query for user ${user.id}: ${query.substring(0, 100)}...`);

    // Prepare system prompt for natural language search
    const systemPrompt = `You are an AI assistant that helps users frame geospatial and environmental questions.
You do not have access to satellite imagery, live environmental databases, or a geocoder. Do not claim to have
observed environmental conditions, calculated measurements, verified locations, or consulted external data.
Do not invent coordinates, statistics, confidence scores, citations, or findings. Distinguish general context
from facts that require verification. Suggest authoritative data sources or validation steps when useful.

Return JSON with:
- interpretation: a concise restatement of the user's question and its scope
- findings: general context only, explicitly identified as unverified where applicable
- recommendations: practical next steps to obtain or validate evidence
- locations: always an empty array`;

    const selectedLocation = body.selectedLocation;
    const locationContext =
      selectedLocation &&
      typeof selectedLocation.name === "string" &&
      Number.isFinite(selectedLocation.lat) &&
      Number.isFinite(selectedLocation.lng)
        ? ` User-selected map location: ${selectedLocation.name} (${selectedLocation.lat}, ${selectedLocation.lng}).`
        : "";
    const userPrompt = `Help frame this environmental search question: "${query}".${locationContext}

Do not report current conditions or imply that satellite observations were analyzed.`;

    const aiResponse = await chatCompletions({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt }
      ],
      temperature: 0.6,
      max_tokens: 2000,
      response_format: { type: "json_object" },
    });
    let interpretation = await readChatText(aiResponse);

    // Strip markdown code blocks if present
    interpretation = interpretation.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();

    // Try to parse as JSON if structured, otherwise use as text
    let structuredResult;
    try {
      structuredResult = JSON.parse(interpretation);
    } catch (parseError) {
      console.error("Failed to parse AI response as JSON:", parseError);
      structuredResult = {
        interpretation: interpretation.split('\n\n')[0],
        findings: interpretation.split('\n').filter((line: string) => line.trim().startsWith('-') || line.trim().startsWith('•')),
        recommendations: [],
      };
    }

    const result = {
      query,
      interpretation: typeof structuredResult.interpretation === "string"
        ? structuredResult.interpretation
        : interpretation,
      findings: toTextList(structuredResult.findings),
      locations: [],
      recommendations: toTextList(structuredResult.recommendations),
      timestamp: new Date().toISOString(),
    };

    // Store in database with authenticated user
    const { error: saveError } = await supabase.from("search_queries").insert({
      user_id: user.id,
      query: query,
      ai_interpretation: result.interpretation,
      results: {
        findings: result.findings,
        recommendations: result.recommendations,
      },
      confidence_level: null,
    });
    if (saveError) throw saveError;

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Error in process-search:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    const status = errorMessage.includes("quota")
      ? 429
      : errorMessage.includes("required") || errorMessage.includes("must be")
        ? 400
        : 500;
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { 
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});

/** Normalise model output to a list of plain strings (models may return a paragraph or objects). */
function toTextList(value: unknown): string[] {
  const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(/\n+/) : [];
  return items
    .map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const record = item as Record<string, unknown>;
        const text = record.detail ?? record.description ?? record.text ?? record.finding ?? record.recommendation;
        return typeof text === "string" ? text : JSON.stringify(item);
      }
      return item == null ? "" : String(item);
    })
    .map((text) => text.replace(/^\s*[-•*\d.)]+\s*/, "").trim())
    .filter((text) => text.length > 0)
    .slice(0, 10);
}
