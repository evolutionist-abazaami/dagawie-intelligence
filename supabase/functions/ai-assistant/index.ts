import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { chatCompletions } from "../_shared/ai.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Authentication check
    const authHeader = req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ error: 'Authentication required' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const token = authHeader.replace('Bearer ', '');
    const { data, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !data?.user) {
      console.error('Auth validation failed:', authError?.message);
      return new Response(
        JSON.stringify({ error: 'Invalid authentication' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log('Authenticated user:', data.user.id);

    const { messages, stream } = await req.json();
    const shouldStream = stream !== false;

    // Input validation
    if (!messages || !Array.isArray(messages)) {
      return new Response(JSON.stringify({ error: 'Messages array is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (messages.length > 50) {
      return new Response(JSON.stringify({ error: 'Too many messages in conversation' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const systemPrompt = `You are Dagawie Intelligence AI Assistant, an expert in geospatial analysis, environmental monitoring, and satellite imagery interpretation for Africa.

Your expertise includes:
- Environmental change detection (deforestation, floods, droughts, fires)
- Satellite imagery analysis and interpretation
- Climate and weather patterns across Africa
- Land use and urbanization trends
- Conservation and biodiversity monitoring
- Agricultural analysis and crop health assessment

You help users:
1. Understand how to use Dagawie Intelligence features (DagaWitness, DagaSearch, Analytics, Dashboard)
2. Interpret analysis results and environmental data
3. Suggest optimal analysis parameters for their research
4. Explain environmental phenomena and their indicators
5. Recommend regions and time periods for specific analyses
6. Provide context about African geography and environmental issues

Be concise, helpful, and provide actionable insights. When discussing locations, be specific about African regions, countries, and areas. Use technical terms when appropriate but explain them clearly.

Current Dagawie Intelligence features:
- DagaWitness: Select locations and run AI-powered environmental change analysis
- DagaSearch: Natural language queries for environmental data
- Analytics: Visualize trends and patterns in your analysis history
- Dashboard: View and export your analysis history`;

    const response = await chatCompletions({
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages.slice(-20),
      ],
      stream: shouldStream,
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: 'AI quota exceeded. Please try again later.' }), {
          status: 429,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const errorText = await response.text();
      console.error('AI provider error:', response.status, errorText);
      return new Response(JSON.stringify({ error: 'AI service error' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (!shouldStream) {
      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== "string" || content.trim().length === 0) {
        return new Response(JSON.stringify({ error: 'AI provider returned an empty response' }), {
          status: 502,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ response: content }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(response.body, {
      headers: { ...corsHeaders, 'Content-Type': 'text/event-stream' },
    });

  } catch (error) {
    console.error('AI assistant error:', error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
