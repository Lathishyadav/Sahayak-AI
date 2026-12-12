import { getSupabaseClient, getSupabaseUrl } from './supabase.ts';

interface GeminiError extends Error {
  status?: number;
}

interface GeminiStreamResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
}

const readEventText = (event: string): string => {
  const data = event
    .split(/\r?\n/)
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice(5).trimStart())
    .join('\n');

  if (!data || data === '[DONE]') {
    return '';
  }

  let payload: GeminiStreamResponse;
  try {
    payload = JSON.parse(data) as GeminiStreamResponse;
  } catch {
    throw new Error('The AI service returned an invalid response.');
  }

  return payload.candidates
    ?.flatMap(candidate => candidate.content?.parts ?? [])
    .map(part => part.text ?? '')
    .join('') ?? '';
};

export async function* generateContentStream(
  prompt: string,
  image: { type: string; data: string } | null | undefined,
  audio: { type: string; data: string } | null | undefined,
  lowLatency?: boolean,
  onRetry?: () => void,
  adminOnly = false,
): AsyncGenerator<string> {
  const supabase = getSupabaseClient();
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();

  if (sessionError) {
    throw new Error(`Could not verify your session: ${sessionError.message}`);
  }
  if (!session) {
    throw new Error('Please sign in again to use the AI service.');
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(
        `${getSupabaseUrl()}/functions/v1/generate-content`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ prompt, image, audio, lowLatency, adminOnly }),
        },
      );

      if (!response.ok) {
        const details = await response.json().catch(() => null) as { error?: string } | null;
        const error = new Error(
          details?.error || `The AI service returned an error (${response.status}).`,
        ) as GeminiError;
        error.status = response.status;
        throw error;
      }

      if (!response.body) {
        throw new Error('The AI service did not return a response stream.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamComplete = false;

      while (!streamComplete) {
        const { value, done } = await reader.read();
        streamComplete = done;
        buffer += decoder.decode(value, { stream: !done });

        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() ?? '';
        for (const event of events) {
          const text = readEventText(event);
          if (text) yield text;
        }
      }

      if (buffer.trim()) {
        const text = readEventText(buffer);
        if (text) yield text;
      }
      return;
    } catch (error) {
      const status = error instanceof Error && 'status' in error
        ? error.status
        : undefined;
      const isRetryable = error instanceof TypeError ||
        (error instanceof Error &&
          (error.message.includes('Incomplete JSON segment at the end') ||
            (typeof status === 'number' && status >= 500)));

      if (!isRetryable || attempt === 2) {
        throw error instanceof Error
          ? error
          : new Error('An unknown error occurred while communicating with the AI.');
      }

      onRetry?.();
      const delay = 2000 * Math.pow(2, attempt);
      console.warn(`AI stream interrupted. Retrying in ${delay / 1000} seconds...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}
