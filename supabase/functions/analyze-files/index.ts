import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { chatCompletions, readChatText } from "../_shared/ai.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Input validation helpers
const MAX_FILES = 3;
const MAX_FILE_SIZE_MB = 10;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

interface FileInput {
  name: string;
  type: string;
  size: number;
  data: string;
}

function validateFiles(value: unknown): FileInput[] {
  if (!Array.isArray(value)) {
    throw new Error('Files must be an array');
  }
  if (value.length === 0) {
    throw new Error('At least one file is required');
  }
  if (value.length > MAX_FILES) {
    throw new Error(`Maximum ${MAX_FILES} files allowed`);
  }
  
  const validatedFiles: FileInput[] = [];
  
  for (let i = 0; i < value.length; i++) {
    const file = value[i];
    if (typeof file !== 'object' || file === null) {
      throw new Error(`File at index ${i} is invalid`);
    }
    
    const f = file as Record<string, unknown>;
    
    if (typeof f.name !== 'string' || f.name.trim().length === 0) {
      throw new Error(`File at index ${i} must have a valid name`);
    }
    if (f.name.length > 255) {
      throw new Error(`File name at index ${i} must be 255 characters or less`);
    }
    
    if (typeof f.type !== 'string') {
      throw new Error(`File at index ${i} must have a valid type`);
    }
    if (!ALLOWED_IMAGE_TYPES.has(f.type)) {
      throw new Error(`File "${f.name}" must be a JPG, PNG, or WebP image`);
    }
    
    if (typeof f.size !== 'number' || !Number.isFinite(f.size) || f.size <= 0) {
      throw new Error(`File at index ${i} must have a valid size`);
    }
    if (f.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      throw new Error(`File "${f.name}" exceeds maximum size of ${MAX_FILE_SIZE_MB}MB`);
    }
    
    if (typeof f.data !== 'string' || f.data.length === 0) {
      throw new Error(`File at index ${i} must have valid data`);
    }
    const dataPrefix = `data:${f.type};base64,`;
    const encodedData = f.data.startsWith(dataPrefix) ? f.data.slice(dataPrefix.length) : "";
    const maxEncodedSize = Math.ceil(f.size * 1.4) + 4;
    if (!encodedData || !/^[A-Za-z0-9+/]+={0,2}$/.test(encodedData) || encodedData.length > maxEncodedSize) {
      throw new Error(`File "${f.name}" data exceeds maximum allowed size`);
    }
    
    validatedFiles.push({
      name: f.name.trim(),
      type: f.type,
      size: f.size,
      data: f.data,
    });
  }
  
  return validatedFiles;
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
    const files = validateFiles(body.files);
    
    console.log(`Generating visual descriptions for ${files.length} images for user ${user.id}`);

    // Prepare file descriptions for AI
    const fileDescriptions = files.map((f) => ({
      name: f.name,
      type: f.type,
      size: `${(f.size / 1024).toFixed(1)} KB`,
    }));

    const systemPrompt = `You describe the visible contents of user-provided images in plain language.
Do not claim to perform satellite analysis, geospatial processing, environmental measurement, or scientific validation.
Do not infer coordinates, dates, locations, sensor sources, environmental indices, trends, or confidence scores.
Distinguish visible details from uncertain interpretation, and say when an image is unclear.
Return only JSON with this structure:
{
  "summary": "Brief description of visible contents",
  "findings": ["visible detail 1", "visible detail 2"],
  "detailedAnalysis": "Optional additional visual description"
}`;

    const imageContent: unknown[] = [
      {
        type: "text",
        text: `Describe only what is visibly present in the ${files.length} attached image(s). File names and metadata are not evidence of image contents.`,
      },
      ...files.map((file) => ({
        type: "image_url",
        image_url: { url: file.data },
      })),
    ];
    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: imageContent },
    ];

    const aiResponse = await chatCompletions({
      messages,
      max_tokens: 3000,
      response_format: { type: "json_object" },
    });
    const aiContent = await readChatText(aiResponse);
    const analysis = aiContent.replace(/```json\s*/g, "").replace(/```\s*/g, "").trim();
    let parsedAnalysis: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(analysis);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("AI response must be a JSON object");
      }
      parsedAnalysis = parsed as Record<string, unknown>;
    } catch (error) {
      console.error("Failed to parse AI image description:", error);
      throw new Error("AI provider returned an invalid image description");
    }

    const result = {
      summary: typeof parsedAnalysis.summary === "string" ? parsedAnalysis.summary : "",
      findings: Array.isArray(parsedAnalysis.findings)
        ? parsedAnalysis.findings.filter((finding): finding is string => typeof finding === "string").slice(0, 10)
        : [],
      detailedAnalysis: typeof parsedAnalysis.detailedAnalysis === "string" ? parsedAnalysis.detailedAnalysis : "",
      filesAnalyzed: fileDescriptions,
      analysisType: "qualitative_image_description",
      timestamp: new Date().toISOString(),
    };
    if (!result.summary) {
      throw new Error("AI provider did not return an image description");
    }

    // Store in database with authenticated user
    const { error: insertError } = await supabase.from("search_queries").insert({
      user_id: user.id,
      query: `AI image description: ${fileDescriptions.map((f) => f.name).join(", ")}`,
      ai_interpretation: result.summary,
      results: {
        findings: result.findings,
        filesAnalyzed: fileDescriptions,
      },
      confidence_level: null,
    });
    if (insertError) {
      throw new Error(`Failed to save image description: ${insertError.message}`);
    }

    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Error in analyze-files:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    const status = errorMessage.includes("quota")
      ? 429
      : ["required", "must be", "must have", "exceeds", "Maximum", "At least"].some((part) => errorMessage.includes(part))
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
