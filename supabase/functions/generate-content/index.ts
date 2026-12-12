import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const jsonResponse = (status: number, message: string): Response =>
  new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return jsonResponse(405, 'Method not allowed.');
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
  const authorization = request.headers.get('Authorization');

  if (!supabaseUrl || !supabaseAnonKey || !geminiApiKey) {
    console.error('Required Edge Function secrets are not configured.');
    return jsonResponse(500, 'The AI service is not configured.');
  }

  if (!authorization?.startsWith('Bearer ')) {
    return jsonResponse(401, 'Please sign in to use the AI service.');
  }

  try {
    const accessToken = authorization.slice('Bearer '.length);
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: { user }, error: authError } = await supabase.auth.getUser(accessToken);

    if (authError || !user) {
      return jsonResponse(401, 'Your session is invalid or expired. Please sign in again.');
    }

    const body = await request.json();
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    const image = body.image as { type?: string; data?: string } | null;
    const audio = body.audio as { type?: string; data?: string } | null;
    const lowLatency = body.lowLatency === true;
    const adminOnly = body.adminOnly === true;

    if (!prompt.trim() || prompt.length > 100_000) {
      return jsonResponse(400, 'The prompt is empty or too long.');
    }

    for (const attachment of [image, audio]) {
      if (
        attachment &&
        (typeof attachment.type !== 'string' ||
          typeof attachment.data !== 'string' ||
          attachment.data.length > 15_000_000)
      ) {
        return jsonResponse(400, 'An uploaded attachment is invalid or too large.');
      }
    }

    if (adminOnly) {
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();

      if (profileError) {
        console.error('Failed to check the administrator profile:', profileError);
        return jsonResponse(500, 'Could not verify administrator access.');
      }

      if (profile?.role !== 'Admin') {
        return jsonResponse(403, 'Administrator access is required.');
      }
    }

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (image) {
      parts.push({
        inline_data: { mime_type: image.type, data: image.data },
      });
    }
    if (audio) {
      parts.push({
        inline_data: { mime_type: audio.type, data: audio.data },
      });
    }

    const upstream = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:streamGenerateContent?alt=sse',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiApiKey,
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          ...(lowLatency
            ? { generationConfig: { thinkingConfig: { thinkingLevel: 'minimal' } } }
            : {}),
        }),
      },
    );

    if (!upstream.ok) {
      const details = await upstream.text();
      console.error(`Gemini API returned ${upstream.status}:`, details);
      return jsonResponse(502, 'The AI service could not complete the request.');
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
      },
    });
  } catch (error) {
    console.error('AI Edge Function failed:', error);
    return jsonResponse(500, 'The AI request failed. Please try again.');
  }
});
